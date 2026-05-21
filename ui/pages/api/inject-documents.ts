import type { NextApiRequest, NextApiResponse } from 'next';

import { ChromaClient, TransformersEmbeddingFunction } from 'chromadb';
import { IncomingForm } from 'formidable';
import { PDFLoader } from 'langchain/document_loaders/fs/pdf';
import { RecursiveCharacterTextSplitter } from "langchain/text_splitter";
import { detectSection, generateCitationKey, SCIENTIFIC_SEPARATORS } from '@/utils/server/scientific-rag';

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

      const splitter = new RecursiveCharacterTextSplitter({
        chunkSize: 600,
        chunkOverlap: 120,
        separators: SCIENTIFIC_SEPARATORS,
      });      

      const docs = await splitter.splitDocuments(originalDocs);
 
      // Process the documents and perform other logic
      const { ids, metadatas, documentContents } = processDocuments(docs);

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

function processDocuments(docs: any) {
  const ids = [];
  const metadatas = [];
  const documentContents = [];
  let currentSection = 'INTRODUCTION';

  for (let i = 0; i < docs.length; i++) {
    const document = docs[i];
    const id = uuidv4();
    ids.push(id);

    const fallbackTitle = path.basename(document.metadata.source);
    const titleFromMetadata = document.metadata.pdf?.info?.Title;

    const title = titleFromMetadata && titleFromMetadata.length > 0 ? titleFromMetadata : fallbackTitle;

    currentSection = detectSection(document.pageContent, currentSection);
  
    const metadata = {
      title: title,
      page: document.metadata.loc?.pageNumber || 0,
      source: document.metadata.source,
      section: currentSection,
      citationKey: '',
    };

    metadata.citationKey = generateCitationKey(metadata, i);

    metadatas.push(metadata);
    documentContents.push(document.pageContent);
  }

  return { ids, metadatas, documentContents };
}
