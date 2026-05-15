import type { NextApiRequest, NextApiResponse } from "next";
import { ChromaClient, TransformersEmbeddingFunction } from "chromadb";

import { clampRetrievedDocumentCount } from '@/utils/server/scientific-rag';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    if (req.method !== 'POST') {
      return res.status(405).end();
    }

    const client = new ChromaClient({
      path: process.env.CHROMA_PATH || "http://chroma-server:8000",
    });

    const query = req.body.input;
    if (typeof query !== 'string' || query.trim().length === 0) {
      return res.status(400).json({ error: 'Missing document query' });
    }

    const embedder = new TransformersEmbeddingFunction();

    const collection = await client.getOrCreateCollection({ name: "default-collection", embeddingFunction: embedder });

    const results = await collection.query({
      nResults: clampRetrievedDocumentCount(req.body.nResults),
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
