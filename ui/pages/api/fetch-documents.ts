import type { NextApiRequest, NextApiResponse } from 'next';

import {
  DEFAULT_RAG_RETRIEVAL_RESULTS,
  parsePositiveInteger,
  parseRagContextCharLimit,
  prepareRagContext,
} from '@/utils/server/rag-context';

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

    const query = req.body.input;

    if (typeof query !== 'string' || query.trim().length === 0) {
      return res
        .status(400)
        .json({ error: 'A non-empty input query is required' });
    }

    const nResults = parsePositiveInteger(
      req.body.nResults,
      DEFAULT_RAG_RETRIEVAL_RESULTS,
      20,
    );
    const contextCharLimit = parseRagContextCharLimit(
      req.body.contextCharLimit ?? process.env.RAG_CONTEXT_CHAR_LIMIT,
    );

    const embedder = new TransformersEmbeddingFunction();

    const collection = await client.getOrCreateCollection({
      name: 'default-collection',
      embeddingFunction: embedder,
    });

    // query the collection
    const results = await collection.query({
      nResults,
      queryTexts: [query.trim()],
    });

    const preparedContext = prepareRagContext(results, contextCharLimit);

    res.status(200).json({
      ...results,
      _prepared: preparedContext,
      ...preparedContext,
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
