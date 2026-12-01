import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Edge Defense Middleware against AI Penetration Agents, Automated Scanners,
 * CSRF Cross-Origin Forgery, SQLi/XSS URL Probes, and Cache Leaks.
 */

const MALICIOUS_BOT_UA_PATTERNS = [
  /sqlmap/i,
  /nikto/i,
  /nessus/i,
  /acunetix/i,
  /nuclei/i,
  /wpscan/i,
  /dirbuster/i,
  /gobuster/i,
  /feroxbuster/i,
  /masscan/i,
  /zgrab/i,
  /hydra/i,
  /havij/i,
  /netsparker/i,
  /burpsuite/i,
  /owasp[\s_-]*zap/i,
];

const MALICIOUS_PATH_OR_QUERY_PATTERNS = [
  /\.\.[/\\]/i,
  /%2e%2e/i,
  /\/etc\/passwd/i,
  /\/\.env/i,
  /\/\.git/i,
  /<\s*script/i,
  /%3c\s*script/i,
  /union\s+all\s+select/i,
  /union\s+select/i,
  /sleep\(\s*\d+\s*\)/i,
  /benchmark\(/i,
  /waitfor\s+delay/i,
];

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const userAgent = request.headers.get('user-agent') || '';
  const fullTarget = `${pathname}${search}`;

  // 1. Block automated vulnerability scanners and exploit probes
  if (
    MALICIOUS_BOT_UA_PATTERNS.some((rx) => rx.test(userAgent)) ||
    MALICIOUS_PATH_OR_QUERY_PATTERNS.some((rx) => rx.test(fullTarget))
  ) {
    return new NextResponse(
      JSON.stringify({
        success: false,
        error: 'Request blocked by Kanha Sarthi Security Shield.',
      }),
      {
        status: 403,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  // 2. Strict Same-Origin Check on state-changing API calls (CSRF Defense)
  if (
    pathname.startsWith('/api/') &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method.toUpperCase())
  ) {
    const origin = request.headers.get('origin');
    const host = request.headers.get('host');
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host) {
          return NextResponse.json(
            { success: false, error: 'Cross-Origin state mutation rejected (CSRF Shield).' },
            { status: 403 }
          );
        }
      } catch {
        return NextResponse.json(
          { success: false, error: 'Malformed request origin rejected.' },
          { status: 403 }
        );
      }
    }
  }

  // 3. Enforce no-store cache headers on API responses so sensitive JSON is never cached
  const response = NextResponse.next();
  if (pathname.startsWith('/api/')) {
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    response.headers.set('Pragma', 'no-cache');
    response.headers.set('Expires', '0');
    response.headers.set('X-Content-Type-Options', 'nosniff');
  }

  return response;
}

export const config = {
  matcher: ['/api/:path*', '/admin/:path*'],
};
