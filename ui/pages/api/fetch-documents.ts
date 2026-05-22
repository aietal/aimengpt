import type { NextApiRequest, NextApiResponse } from "next";

import {
  formatRetrievedScientificSources,
  formatSourcesForPrompt,
} from '@/utils/server/scientific-rag';
import { ChromaClient, TransformersEmbeddingFunction } from "chromadb";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    if (req.method !== 'POST') {
      return res.status(405).end();
    }

    const client = new ChromaClient({
      path: process.env.CHROMA_PATH || 'http://chroma-server:8000',
    });

    const query = String(req.body.input ?? '').trim();

    if (!query) {
      return res.status(400).json({ error: 'A retrieval query is required' });
    }

    const embedder = new TransformersEmbeddingFunction();

    const collection = await client.getOrCreateCollection({ name: "default-collection", embeddingFunction: embedder });

  // query the collection
  const results = await collection.query({
      nResults: Math.min(Number(req.body.nResults ?? 6), 10),
      queryTexts: [query]
  }) 

    const sources = formatRetrievedScientificSources(results);

    res.status(200).json({
      ...results,
      sources,
      promptContext: formatSourcesForPrompt(sources),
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
