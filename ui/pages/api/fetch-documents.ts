import type { NextApiRequest, NextApiResponse } from "next";
import { ChromaClient, TransformersEmbeddingFunction } from "chromadb";
import { defaultNResults, prepareRagContext } from "@/utils/app/rag-context";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const client = new ChromaClient({
      path: process.env.CHROMA_PATH || "http://chroma-server:8000",
    });

    const query = req.body.input;
    const nResults = defaultNResults(req.body.nResults);

    const embedder = new TransformersEmbeddingFunction();

    const collection = await client.getOrCreateCollection({
      name: "default-collection",
      embeddingFunction: embedder,
    });

    // query the collection
    const results = await collection.query({
      nResults,
      queryTexts: [query],
    });

    // Return both the prepared context string AND the raw results so
    // callers that need the lowest-level data can still consume them.
    const prepared = prepareRagContext(
      results.metadatas?.[0] ?? [],
      results.documents?.[0] ?? [],
    );

    res.status(200).json({
      ...results,
      _prepared: prepared,
    });
  } catch (error) {
    if (error instanceof Error) {
      console.error("Error message:", error.message);
      console.error("Stack trace:", error.stack);
    } else {
      console.error("Unknown error:", error);
    }
    res.status(500).json({ error: "An unexpected error occurred :(" });
  }
}
