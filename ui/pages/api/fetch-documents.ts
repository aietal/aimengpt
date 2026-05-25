import type { NextApiRequest, NextApiResponse } from 'next';

import {
  buildEvidencePayload,
  buildResearchQueries,
  parseBoundedInteger,
} from '@/utils/server/research-rag';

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
      path: process.env.CHROMA_PATH || 'http://chroma-server:8000',
    });

    const query =
      typeof req.body.input === 'string' ? req.body.input.trim() : '';

    if (!query) {
      return res.status(400).json({ error: 'Missing retrieval query' });
    }

    const nResults = parseBoundedInteger(req.body.nResults, 8, 16);
    const maxEvidenceChars = parseBoundedInteger(
      req.body.maxEvidenceChars,
      12000,
      30000,
    );
    const queryTexts = buildResearchQueries(query);

    const embedder = new TransformersEmbeddingFunction();

    const collection = await client.getOrCreateCollection({
      name: 'default-collection',
      embeddingFunction: embedder,
    });

    // Query deterministic research-focused variants, then fuse the result sets.
    const results = await collection.query({
      nResults,
      queryTexts,
      include: ['documents', 'metadatas', 'distances'] as any,
    });

    const evidence = buildEvidencePayload(results, {
      maxEvidenceChars,
      maxResults: nResults,
    });

    res.status(200).json({
      ...results,
      queryTexts,
      ...evidence,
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
