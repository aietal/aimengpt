import type { NextApiRequest, NextApiResponse } from 'next';

import { ChromaClient } from 'chromadb';

const DEFAULT_CHROMA_PATH = 'http://chroma-server:8000';
const DEFAULT_COLLECTION_NAME = 'default-collection';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  try {
    if (req.method !== 'DELETE') {
      res.setHeader('Allow', 'DELETE');
      return res.status(405).json({ error: 'Method not allowed' });
    }

    const client = new ChromaClient({
      path: process.env.CHROMA_PATH || DEFAULT_CHROMA_PATH,
    });

    await client.deleteCollection({ name: DEFAULT_COLLECTION_NAME });

    return res.status(200).json({
      message: 'Uploaded document collection deleted.',
      collection: DEFAULT_COLLECTION_NAME,
    });
  } catch (error) {
    if (error instanceof Error) {
      console.error('Error message:', error.message);
      console.error('Stack trace:', error.stack);
    } else {
      console.error('Unknown error:', error);
    }
    res.status(500).json({ error: 'An unexpected error occurred :(' });
  }
}
