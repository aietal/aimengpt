import type { NextApiRequest, NextApiResponse } from 'next';

import {
  formatRetrievedScientificSources,
  parseBoundedInteger,
} from '@/utils/server/scientific-sources';

import { ChromaClient, TransformersEmbeddingFunction } from 'chromadb';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  try {
    if (req.method !== 'POST') {
      return res.status(405).end();
    }

    const client = new ChromaClient({
      path: process.env.CHROMA_PATH || 'http://chroma-server:8000',
    });

    const query =
      typeof req.body.input === 'string' ? req.body.input.trim() : '';

    if (!query) {
      return res.status(400).json({ error: 'Missing query input' });
    }

    const nResults = parseBoundedInteger(req.body.nResults, 8, 1, 20);

    const embedder = new TransformersEmbeddingFunction();

    const collection = await client.getOrCreateCollection({
      name: 'default-collection',
      embeddingFunction: embedder,
    });

    const results = await collection.query({
      nResults,
      queryTexts: [query],
    });
    const formatted = formatRetrievedScientificSources(results);

    res.status(200).json({
      ...results,
      ...formatted,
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
