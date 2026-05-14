import type { NextApiRequest, NextApiResponse } from 'next';
import { ChromaClient, TransformersEmbeddingFunction } from 'chromadb';
import { pipeline } from '@xenova/transformers';

// Singleton for reranker to avoid reloading model on every request
class RerankerPipeline {
  static instance: any = null;
  static async getInstance() {
    if (!this.instance) {
      // Use a fast and efficient cross-encoder model for reranking
      this.instance = pipeline('text-classification', 'Xenova/ms-marco-MiniLM-L-6-v2');
    }
    return this.instance;
  }
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const client = new ChromaClient({
      path: process.env.CHROMA_PATH || 'http://chroma-server:8000',
    });

    const query = req.body.input;
    const finalNResults = Math.min(Number(req.body.nResults ?? 6), 10);
    // Fetch more results initially to have a good pool for reranking
    const fetchNResults = finalNResults * 3; 

    // Metadata filtering support
    const where = req.body.where || undefined;

    const embedder = new TransformersEmbeddingFunction();

    const collection = await client.getOrCreateCollection({
      name: 'default-collection',
      embeddingFunction: embedder,
    });

    // 1. Retrieval Stage
    const results = await collection.query({
      nResults: fetchNResults,
      queryTexts: [query],
      where,
      include: ['documents', 'metadatas', 'distances'] as any,
    });

    const documents = results.documents[0] || [];
    const metadatas = results.metadatas[0] || [];
    const distances = results.distances?.[0] || [];

    if (documents.length === 0) {
      return res.status(200).json(results);
    }

    // 2. Reranking Stage
    const reranker = await RerankerPipeline.getInstance();
    
    // Format pairs for the cross encoder: [query, document]
    const pairs = documents.map((doc) => [query, doc]);
    
    // Score the pairs
    const scores = await reranker(pairs);

    // Combine all data to sort
    const scoredResults = documents.map((doc, i) => ({
      document: doc,
      metadata: metadatas[i],
      distance: distances[i],
      // For text-classification pipelines, the output is usually [{label: "LABEL_0", score: 0.99}, ...]
      // Note: for some models we might need to extract the score for the positive class.
      // ms-marco models output a single score or positive/negative. We use the raw score.
      rerankScore: scores[i]?.score ?? 0, 
    }));

    // Sort by rerank score descending
    scoredResults.sort((a, b) => b.rerankScore - a.rerankScore);

    // Take top K
    const topResults = scoredResults.slice(0, finalNResults);

    // Format back to ChromaDB query result format
    const finalResult = {
      documents: [topResults.map((r) => r.document)],
      metadatas: [topResults.map((r) => r.metadata)],
      distances: [topResults.map((r) => r.distance)],
      rerankScores: [topResults.map((r) => r.rerankScore)],
    };

    res.status(200).json(finalResult);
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