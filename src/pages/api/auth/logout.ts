import type { NextApiRequest, NextApiResponse } from 'next';
import { getToken } from 'next-auth/jwt';
import { applyCors } from '@/lib/authHelper';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (applyCors(req, res)) return;

  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  const rawBackendUrl =
    process.env.BACKEND_URL ||
    process.env.NEXT_PUBLIC_BACKEND_URL ||
    process.env.NEXT_PUBLIC_API_URL;
  if (!rawBackendUrl) {
    return res
      .status(500)
      .json({ message: 'BACKEND_URL or NEXT_PUBLIC_API_URL is not configured' });
  }
  const cleanUrl = rawBackendUrl
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/task_management\/api\/v1$/, '')
    .replace(/\/api$/, '');

  const secret = process.env.NEXTAUTH_SECRET || process.env.JWT_SECRET;
  const jwtToken = secret ? await getToken({ req, secret }).catch(() => null) : null;
  const accessToken = (jwtToken?.accessToken as string | undefined) || undefined;
  const refreshToken =
    req.body?.refreshToken || (jwtToken?.refreshToken as string | undefined) || undefined;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const authHeader = req.headers.authorization;
  if (authHeader) {
    headers.Authorization = authHeader;
  } else if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  try {
    const backendRes = await fetch(`${cleanUrl}/task_management/api/v1/auth/logout`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ refreshToken }),
    });

    const data = await backendRes.json().catch(() => ({ message: 'Logged out successfully' }));
    return res.status(backendRes.status).json(data);
  } catch (_error: any) {
    // Graceful fallback: return success even if backend is offline so client logout completes
    return res.status(200).json({ message: 'Logged out successfully' });
  }
}
