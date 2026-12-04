import type { NextApiRequest, NextApiResponse } from 'next';
import { applyCors, getAuthenticatedUser } from '@/lib/authHelper';
import { getAvatarUploadUrl } from '@/lib/db';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (applyCors(req, res)) return;

  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  const currentUser = await getAuthenticatedUser(req, res);
  if (!currentUser) {
    return res.status(401).json({ message: 'Unauthorized' });
  }

  const { fileType, fileSize } = req.body || {};
  if (!fileType || !fileSize) {
    return res.status(400).json({ message: 'fileType and fileSize are required' });
  }

  try {
    const result = await getAvatarUploadUrl(fileType, Number(fileSize), currentUser);
    return res.status(200).json(result);
  } catch (error: any) {
    return res.status(error.status || 500).json({
      message: error.message || 'Failed to generate avatar upload URL',
    });
  }
}
