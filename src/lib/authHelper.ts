import crypto from 'node:crypto';
import type { NextApiRequest, NextApiResponse } from 'next';
import { getToken } from 'next-auth/jwt';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/pages/api/auth/[...nextauth]';
import type { User } from '@/types';

export interface AuthenticatedUser extends User {
  accessToken?: string;
}

function getAllowedOrigins(): string[] {
  const raw = [
    process.env.CORS_ORIGINS || '',
    process.env.FRONTEND_URL || '',
    process.env.NEXTAUTH_URL || '',
    process.env.NEXT_PUBLIC_APP_URL || '',
  ]
    .join(',')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, '').toLowerCase())
    .filter(Boolean);

  if (raw.length === 0) {
    return ['http://localhost:3000', 'http://127.0.0.1:3000'];
  }
  return Array.from(new Set(raw));
}

export function applyCors(req: NextApiRequest, res: NextApiResponse): boolean {
  const origin = req.headers.origin;
  const allowedOrigins = getAllowedOrigins();

  if (origin && allowedOrigins.includes(origin.trim().replace(/\/+$/, '').toLowerCase())) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,DELETE,PATCH,POST,PUT,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization, Cookie',
  );

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return true;
  }
  return false;
}

export function isAdmin(
  user?: Partial<User> | { email?: string; role?: string; id?: string } | null,
): boolean {
  if (!user) return false;
  return String(user.role || '').toUpperCase() === 'ADMIN';
}

function verifyBearerJwt(token: string, secret: string): Record<string, any> | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [encodedHeader, encodedPayload, encodedSig] = parts;
    if (!encodedHeader || !encodedPayload || !encodedSig) return null;

    const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
    if (header?.alg !== 'HS256') return null;

    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(`${encodedHeader}.${encodedPayload}`)
      .digest();
    const actualSig = Buffer.from(encodedSig, 'base64url');
    if (expectedSig.length !== actualSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;

    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === 'number' && payload.exp <= now) return null;
    if (typeof payload.nbf === 'number' && payload.nbf > now + 30) return null;
    if (payload.type && payload.type !== 'access') return null;

    return payload;
  } catch {
    return null;
  }
}

export async function getAuthenticatedUser(
  req: NextApiRequest,
  res: NextApiResponse,
): Promise<AuthenticatedUser | null> {
  const secret =
    (authOptions.secret as string) || process.env.NEXTAUTH_SECRET || process.env.JWT_SECRET;

  if (!secret) {
    throw new Error('[authHelper] NEXTAUTH_SECRET or JWT_SECRET is required.');
  }

  // Strategy 0: Direct Authorization Header (Bearer <token>) with HMAC-SHA256 verification
  const authHeader = req.headers.authorization;
  if (
    authHeader &&
    typeof authHeader === 'string' &&
    authHeader.toLowerCase().startsWith('bearer ')
  ) {
    const rawToken = authHeader.substring(7).trim();
    if (rawToken) {
      const jwtSecret = process.env.JWT_SECRET || secret;
      const payload = verifyBearerJwt(rawToken, jwtSecret);
      if (payload) {
        const userId = (payload.sub || payload.id) as string | undefined;
        const userEmail = (payload.email || '') as string;
        const userRole = (payload.role || 'MEMBER') as string;
        const userName = (payload.name || '') as string;
        const designation = payload.designation as string | undefined;

        if (userId) {
          const isUserAdmin = String(userRole).toUpperCase() === 'ADMIN';
          return {
            id: userId,
            name: userName || (isUserAdmin ? 'Admin User' : 'Team Member'),
            email: userEmail,
            role: isUserAdmin ? 'ADMIN' : 'MEMBER',
            designation,
            accessToken: rawToken,
            createdAt: new Date().toISOString(),
          };
        }
      }
    }
  }

  // Strategy 1: Standard NextAuth getServerSession
  let sessionUser: AuthenticatedUser | null = null;
  try {
    const session = await getServerSession(req, res, authOptions);
    if (session?.user) {
      const isUserAdmin = isAdmin(session.user);
      sessionUser = {
        id: session.user.id || (isUserAdmin ? 'user-admin-1' : ''),
        name: session.user.name || '',
        email: session.user.email || '',
        role: isUserAdmin
          ? 'ADMIN'
          : String(session.user.role || '').toUpperCase() === 'ADMIN'
            ? 'ADMIN'
            : 'MEMBER',
        designation: (session.user as any).designation,
        accessToken: (session as any).accessToken,
        createdAt: new Date().toISOString(),
      };
      if (sessionUser.id || sessionUser.email) {
        return sessionUser;
      }
    }
  } catch {
    // Session retrieval might throw on header variations
  }

  // Strategy 2: Direct JWT Token verification from session cookie
  try {
    const token = await getToken({
      req,
      secret,
    });
    if (token) {
      const userId = (token.id || token.sub) as string | undefined;
      const email = token.email as string | undefined;
      if (userId || email) {
        const isUserAdmin = isAdmin({ id: userId, email, role: token.role as any });
        return {
          id: userId || (isUserAdmin ? 'user-admin-1' : ''),
          name: (token.name as string) || (sessionUser?.name ?? ''),
          email: email || sessionUser?.email || '',
          role: isUserAdmin
            ? 'ADMIN'
            : String(token.role || '').toUpperCase() === 'ADMIN'
              ? 'ADMIN'
              : 'MEMBER',
          designation: (token.designation as string) || sessionUser?.designation,
          accessToken: (token.accessToken as string) || sessionUser?.accessToken,
          createdAt: new Date().toISOString(),
        };
      }
    }
  } catch {
    // JWT token parsing failed
  }

  if (sessionUser) {
    if (isAdmin(sessionUser)) {
      sessionUser.role = 'ADMIN';
    }
    return sessionUser;
  }

  return null;
}

/**
 * Resolves the accurate public base URL for links (invitations, password resets),
 * dynamically prioritizing reverse proxies, request headers, client origins,
 * and environment configurations.
 */
export function resolveBaseUrl(req: NextApiRequest, clientUrl?: string): string {
  const allowedOrigins = getAllowedOrigins();
  const isTrusted = (candidate: string): boolean => {
    const clean = candidate.trim().replace(/\/+$/, '').toLowerCase();
    return allowedOrigins.includes(clean);
  };

  // 1. Explicit client origin passed from window.location.origin (must be in allowlist)
  if (clientUrl && typeof clientUrl === 'string' && clientUrl.trim()) {
    const trimmed = clientUrl.trim().replace(/\/+$/, '');
    if ((trimmed.startsWith('http://') || trimmed.startsWith('https://')) && isTrusted(trimmed)) {
      return trimmed;
    }
  }

  // 2. Incoming Origin header (must be in allowlist)
  if (req.headers.origin && typeof req.headers.origin === 'string') {
    const origin = req.headers.origin.replace(/\/+$/, '');
    if (isTrusted(origin)) return origin;
  }

  // 3. Incoming Referer header (must be in allowlist)
  if (req.headers.referer && typeof req.headers.referer === 'string') {
    try {
      const refUrl = new URL(req.headers.referer);
      const refOrigin = `${refUrl.protocol}//${refUrl.host}`;
      if (isTrusted(refOrigin)) return refOrigin;
    } catch {}
  }

  // 4. Configured environment variables (FRONTEND_URL, NEXT_PUBLIC_APP_URL, APP_URL, NEXTAUTH_URL)
  const envUrl = (
    process.env.FRONTEND_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    process.env.NEXTAUTH_URL
  )?.trim();

  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }

  throw new Error('[authHelper] FRONTEND_URL or NEXTAUTH_URL environment variable is required.');
}
