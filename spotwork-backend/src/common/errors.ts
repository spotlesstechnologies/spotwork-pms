import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '../generated/prisma/client.js';

/** An expected failure with a stable machine-readable code. */
export class AppError extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: string,
    message: string,
  ) {
    super(message, status);
  }
}

export const notFound = (what: string) => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', `${what} was not found.`);
export const forbidden = (message = 'You do not have permission to do this.', code = 'FORBIDDEN') =>
  new AppError(HttpStatus.FORBIDDEN, code, message);
export const conflict = (code: string, message: string) => new AppError(HttpStatus.CONFLICT, code, message);
export const badRequest = (code: string, message: string) => new AppError(HttpStatus.BAD_REQUEST, code, message);
export const unauthorised = (code: string, message: string) => new AppError(HttpStatus.UNAUTHORIZED, code, message);

interface Problem {
  status: number;
  code: string;
  message: string;
  details?: string[];
}

/** Every error leaves the API in one shape; unexpected ones reveal nothing. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const { status, code, message, details } = this.describe(error);
    if (status >= 500) this.logger.error(error);
    http
      .getResponse<Response>()
      .status(status)
      .json({
        statusCode: status,
        code,
        message,
        ...(details ? { details } : {}),
        requestId: http.getRequest<Request & { id?: string }>().id,
      });
  }

  private describe(error: unknown): Problem {
    if (error instanceof AppError) return { status: error.getStatus(), code: error.code, message: error.message };
    if (error instanceof HttpException) {
      const status = error.getStatus();
      const body = error.getResponse();
      const raw = typeof body === 'object' ? (body as { message?: unknown }).message : body;
      if (Array.isArray(raw)) {
        return { status, code: 'VALIDATION_FAILED', message: 'Some fields are not valid.', details: raw.map(String) };
      }
      if (status === 429) {
        return { status, code: 'RATE_LIMITED', message: 'Too many requests. Wait a minute and try again.' };
      }
      return { status, code: HttpStatus[status] ?? 'ERROR', message: error.message };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') return { status: 409, code: 'ALREADY_EXISTS', message: 'That already exists.' };
      if (error.code === 'P2025') return { status: 404, code: 'NOT_FOUND', message: 'That was not found.' };
      if (error.code === 'P2003') {
        return { status: 409, code: 'IN_USE', message: 'That is still referenced by other records.' };
      }
    }
    // body-parser failures (malformed JSON, oversized body) carry a 4xx status.
    const status = (error as { status?: unknown } | null)?.status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return { status, code: 'BAD_REQUEST', message: 'The request could not be read.' };
    }
    return { status: 500, code: 'INTERNAL_ERROR', message: 'Something went wrong on our side.' };
  }
}
