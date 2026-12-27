import type { NextRequest } from 'next/server';
import { withSecurityHeaders } from '@/shared/lib/security-headers';

export const proxy = (request: NextRequest) => withSecurityHeaders(request);

export const config = { matcher: ['/((?!_next/static|_next/image|icon.svg|healthz).*)'] };
