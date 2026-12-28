import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { refuseNullCharacters } from './common/null-characters.js';
import { requestContextMiddleware } from './common/request-context.js';
import { ENV, type Env } from './config/env.js';
import { countRequests } from './system/metrics.js';

/** Create the application with `{ bodyParser: false }`: only JSON is accepted. */
export function setupApp(app: NestExpressApplication) {
  const env = app.get<Env>(ENV);
  app.useLogger(app.get(Logger));
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.setGlobalPrefix('api/v1');
  app.use(countRequests);
  app.use(helmet());
  app.enableCors({ origin: [env.WORKSPACE_URL, env.ADMIN_URL], credentials: true, maxAge: 600 });
  // What a repository sends is signed as it stands, so it must not be read as JSON first.
  app.useBodyParser('raw', { type: (req) => req.url?.startsWith('/api/v1/integrations/code/') ?? false, limit: '5mb', inflate: false });
  app.useBodyParser('json', { limit: '256kb' });
  app.use(cookieParser());
  app.use(requestContextMiddleware);
  app.use(refuseNullCharacters);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
  return app;
}

export function buildOpenApi(app: NestExpressApplication) {
  return SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('SpotWork API')
      .setDescription(
        'Every route needs a bearer access token unless it is under /auth or /health. ' +
          'Errors share one shape: statusCode, code, message, details, requestId.',
      )
      .setVersion('1')
      .addBearerAuth()
      .addSecurityRequirements('bearer')
      .build(),
    { operationIdFactory: (controller, method) => `${controller.replace(/Controller$/, '')}_${method}` },
  );
}
