import type { NextApiRequest, NextApiResponse } from 'next';
import { applyCors, getAuthenticatedUser } from '@/lib/authHelper';
import { confirmAvatarUpload } from '@/lib/db';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (applyCors(req, res)) return;

  if (req.method !== 'PATCH' && req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  const currentUser = await getAuthenticatedUser(req, res);
  if (!currentUser) {
    return res.status(401).json({ message: 'Unauthorized' });
  }

  const { avatarUrl } = req.body || {};
  if (!avatarUrl) {
    return res.status(400).json({ message: 'avatarUrl is required' });
  }

  try {
    const updatedUser = await confirmAvatarUpload(avatarUrl, currentUser);
    return res.status(200).json(updatedUser);
  } catch (error: any) {
    return res.status(error.status || 500).json({
      message: error.message || 'Failed to confirm avatar upload',
    });
  }
}
