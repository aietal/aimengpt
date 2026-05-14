import type { NextApiRequest, NextApiResponse } from 'next';

import { ChromaClient, TransformersEmbeddingFunction } from 'chromadb';
import { IncomingForm } from 'formidable';
import { PDFLoader } from 'langchain/document_loaders/fs/pdf';
import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter';

import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import {
  buildScientificMetadata,
  SCIENTIFIC_TEXT_SEPARATORS,
} from '@/utils/server/scientific-rag';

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
      return res.status(405).end();
    }

    const form = new IncomingForm();
    form.parse(req, async (err, fields, files) => {
      if (err) {
        return res.status(400).json({ error: 'Failed to upload file' });
      }

      const client = new ChromaClient({
        path: process.env.CHROMA_PATH || 'http://chroma-server:8000',
      });

      const loader = new PDFLoader(files.pdf[0].filepath);

      const originalDocs = await loader.load();

      console.log('Original docs loaded:', originalDocs.length);

      const splitter = new RecursiveCharacterTextSplitter({
        chunkSize: 500,
        chunkOverlap: 100,
        separators: SCIENTIFIC_TEXT_SEPARATORS,
      });

      const docs = await splitter.splitDocuments(originalDocs);

      // Extract filename for fallback title
      const originalFileName = Array.isArray(files.pdf) ? files.pdf[0].originalFilename : (files.pdf as any).originalFilename;
      const fallbackTitle = originalFileName || path.basename(files.pdf[0].filepath);

      // Process the documents and perform other logic
      const { ids, metadatas, documentContents } = processDocuments(docs, fallbackTitle);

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

function processDocuments(docs: any[], fallbackTitle: string) {
  const ids = [];
  const metadatas = [];
  const documentContents = [];

  for (let i = 0; i < docs.length; i++) {
    const document = docs[i];
    
    // Generate an ID for each document, or use some existing unique identifier
    const id = uuidv4();
    ids.push(id);

    // Build rich scientific metadata
    const metadata = buildScientificMetadata(document, fallbackTitle, i);
    
    // Ensure ChromaDB only receives supported metadata types (string, boolean, number)
    // We convert everything to strings/numbers
    const safeMetadata: any = {};
    for (const [key, value] of Object.entries(metadata)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        safeMetadata[key] = value;
      } else if (value !== undefined && value !== null) {
        safeMetadata[key] = String(value);
      }
    }

    metadatas.push(safeMetadata);

    // Add the page content to the documents array
    documentContents.push(document.pageContent);
  }

  return { ids, metadatas, documentContents };
}
