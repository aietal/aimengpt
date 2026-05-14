import { ChromaClient, TransformersEmbeddingFunction } from 'chromadb';

const DEFAULT_COLLECTION = 'default-collection';
const DEFAULT_CHROMA_PATH = 'http://chroma-server:8000';
const DEFAULT_RESULT_COUNT = 4;

export function getChromaPath() {
  return process.env.CHROMA_PATH || DEFAULT_CHROMA_PATH;
}

export async function queryRelevantDocuments(
  input: string,
  nResults = DEFAULT_RESULT_COUNT,
) {
  const client = new ChromaClient({
    path: getChromaPath(),
  });
  const embedder = new TransformersEmbeddingFunction();
  const collection = await client.getOrCreateCollection({
    name: DEFAULT_COLLECTION,
    embeddingFunction: embedder,
  });

  return collection.query({
    nResults,
    queryTexts: [input],
  });
}
