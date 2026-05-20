import type { NextApiRequest, NextApiResponse } from 'next';

import { getChromaPath } from '@/utils/server/rag-documents';

import { ChromaClient, TransformersEmbeddingFunction } from 'chromadb';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  try {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ error: 'Method not allowed' });
    }

    const client = new ChromaClient({
      path: getChromaPath(),
    });

    const query = req.body.input;

    if (typeof query !== 'string' || query.length === 0) {
      return res.status(400).json({ error: 'Missing query input' });
    }

    const embedder = new TransformersEmbeddingFunction();

    const collection = await client.getOrCreateCollection({
      name: 'default-collection',
      embeddingFunction: embedder,
    });

    // query the collection
    const results = await collection.query({
      nResults: 4,
      queryTexts: [query],
    });

    res.status(200).json(results);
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
