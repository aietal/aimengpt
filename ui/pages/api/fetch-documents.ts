import type { NextApiRequest, NextApiResponse } from 'next';

import {
  clampResultLimit,
  formatChromaResults,
} from '@/utils/server/scientific-rag';

import { ChromaClient, TransformersEmbeddingFunction } from 'chromadb';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  try {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed' });
    }

    const client = new ChromaClient({
      path: process.env.CHROMA_PATH || 'http://chroma-server:8000',
    });

    const query =
      typeof req.body.input === 'string' ? req.body.input.trim() : '';
    const nResults = clampResultLimit(req.body.nResults, 6, 10);

    if (!query) {
      return res.status(400).json({ error: 'Missing input query' });
    }

    const embedder = new TransformersEmbeddingFunction();

    const collection = await client.getOrCreateCollection({
      name: 'default-collection',
      embeddingFunction: embedder,
    });

    // query the collection
    const results = await collection.query({
      nResults,
      queryTexts: [query],
    });

    res.status(200).json({
      ...results,
      formatted: formatChromaResults(results),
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
