import type { NextApiRequest, NextApiResponse } from 'next';
import { applyCors } from '@/lib/authHelper';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (applyCors(req, res)) return;

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  try {
    const hasBrevoKey = Boolean(process.env.BREVO_API_KEY);
    const activeEmailProvider = hasBrevoKey
      ? 'Brevo REST API v3 (HTTPS Port 443)'
      : 'Not Configured (Fallback logging enabled)';

    const rawBackendUrl =
      process.env.BACKEND_URL ||
      process.env.NEXT_PUBLIC_BACKEND_URL ||
      process.env.NEXT_PUBLIC_API_URL;

    let backendStatus: Record<string, any> | null = null;
    let backendReachable = false;

    if (rawBackendUrl) {
      const cleanUrl = rawBackendUrl
        .trim()
        .replace(/\/+$/, '')
        .replace(/\/task_management\/api\/v1$/, '')
        .replace(/\/api$/, '');
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      try {
        const backendRes = await fetch(`${cleanUrl}/task_management/api/v1/health`, {
          signal: controller.signal,
        });
        if (backendRes.ok) {
          backendStatus = await backendRes.json().catch(() => null);
          backendReachable = true;
        }
      } catch {
        backendReachable = false;
      } finally {
        clearTimeout(timeoutId);
      }
    }

    const dbStatus =
      backendStatus?.dependencies?.database || (backendReachable ? 'unknown' : 'disconnected');
    const redisStatus =
      backendStatus?.dependencies?.redis || (backendReachable ? 'unknown' : 'disconnected');
    const isHealthy = backendReachable && dbStatus === 'connected' && redisStatus === 'connected';

    const healthData = {
      appName: 'TaskFlow',
      apiHealth: isHealthy ? 'operational' : 'degraded',
      status: isHealthy ? 'healthy' : 'degraded',
      version: '0.1.1',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      dependencies: {
        backend: backendReachable ? 'connected' : 'disconnected',
        database: dbStatus,
        redis: redisStatus,
      },
      environment: {
        nodeEnv: process.env.NODE_ENV,
        nextAuthUrlConfigured: Boolean(process.env.NEXTAUTH_URL),
        nextAuthSecretConfigured: Boolean(process.env.NEXTAUTH_SECRET),
        emailServiceReady: hasBrevoKey,
        emailProvider: activeEmailProvider,
        senderVerifiedEmailConfigured: Boolean(process.env.BREVO_USER || process.env.BREVO_FROM),
      },
    };

    return res.status(isHealthy ? 200 : 503).json(healthData);
  } catch (error: any) {
    return res.status(503).json({
      appName: 'TaskFlow',
      apiHealth: 'degraded',
      status: 'unhealthy',
      version: '0.1.1',
      error: error.message || 'Service Unavailable',
      timestamp: new Date().toISOString(),
    });
  }
}
