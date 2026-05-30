import type { NextApiRequest, NextApiResponse } from 'next';

import {
  type LoadedDocument,
  type PrimitiveMetadata,
  SCIENTIFIC_SEPARATORS,
  buildChunkMetadata,
} from '@/utils/server/scientific-rag';

import { ChromaClient, TransformersEmbeddingFunction } from 'chromadb';
import { IncomingForm } from 'formidable';
import { PDFLoader } from 'langchain/document_loaders/fs/pdf';
import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter';

import path from 'path';
import { v4 as uuidv4 } from 'uuid';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  try {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return res.status(405).json({ error: 'Method not allowed' });
    }

    const form = new IncomingForm();
    form.parse(req, async (err, _fields, files) => {
      if (err) {
        return res.status(400).json({ error: 'Failed to upload file' });
      }

      const pdfFile = Array.isArray(files.pdf) ? files.pdf[0] : files.pdf;

      if (!pdfFile?.filepath) {
        return res.status(400).json({ error: 'Missing PDF upload' });
      }

      const fallbackSource =
        pdfFile.originalFilename ?? path.basename(pdfFile.filepath);

      const client = new ChromaClient({
        path: process.env.CHROMA_PATH || 'http://chroma-server:8000',
      });

      const loader = new PDFLoader(pdfFile.filepath);
      const originalDocs = await loader.load();

      // Section-aware splitter: tries scientific headings before falling back
      // to paragraph and sentence breaks.
      const splitter = new RecursiveCharacterTextSplitter({
        chunkSize: 900,
        chunkOverlap: 180,
        separators: SCIENTIFIC_SEPARATORS,
      });

      const docs = await splitter.splitDocuments(originalDocs);

      const { ids, metadatas, documentContents } = processDocuments(
        docs,
        fallbackSource,
      );

      const embedder = new TransformersEmbeddingFunction();
      const collection = await client.getOrCreateCollection({
        name: 'default-collection',
        embeddingFunction: embedder,
      });

      await collection.add({
        ids,
        metadatas,
        documents: documentContents,
      });

      res.status(200).json({
        message: 'Documents processed successfully',
        documentCount: ids.length,
      });
    });
  } catch (error) {
    console.error(error);
    res
      .status(500)
      .json({ message: 'An error occurred while processing the documents' });
  }
}

function processDocuments(docs: LoadedDocument[], fallbackSource: string) {
  const ids: string[] = [];
  const metadatas: PrimitiveMetadata[] = [];
  const documentContents: string[] = [];

  // Track how many chunks have been produced for each (source, page) pair so
  // that citation keys are unique within a page.
  const pageChunkCounts = new Map<string, number>();

  for (let index = 0; index < docs.length; index++) {
    const document = docs[index];
    const id = uuidv4();
    ids.push(id);

    const source =
      typeof document.metadata === 'object' &&
      document.metadata !== null &&
      'source' in document.metadata &&
      typeof (document.metadata as Record<string, unknown>).source === 'string'
        ? (document.metadata as Record<string, unknown>).source as string
        : fallbackSource;

    const page =
      typeof document.metadata === 'object' &&
      document.metadata !== null &&
      'loc' in document.metadata &&
      typeof (document.metadata as Record<string, unknown>).loc === 'object' &&
      (document.metadata as Record<string, unknown>).loc !== null &&
      'pageNumber' in ((document.metadata as Record<string, unknown>).loc as Record<string, unknown>)
        ? ((document.metadata as Record<string, unknown>).loc as Record<string, unknown>).pageNumber
        : 'unknown';

    const pageKey = `${source}:${page}`;
    const pageChunkIndex = pageChunkCounts.get(pageKey) ?? 0;
    pageChunkCounts.set(pageKey, pageChunkIndex + 1);

    metadatas.push(
      buildChunkMetadata(document, fallbackSource, index, pageChunkIndex),
    );

    documentContents.push(document.pageContent);
  }

  return { ids, metadatas, documentContents };
}
