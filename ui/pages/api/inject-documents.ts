import type { NextApiRequest, NextApiResponse } from 'next';

import { ChromaClient, TransformersEmbeddingFunction } from 'chromadb';
import { IncomingForm } from 'formidable';
import { PDFLoader } from 'langchain/document_loaders/fs/pdf';
import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter';
import path from 'path';

import {
  buildRagMetadata,
  detectScientificSection,
  parseSemanticScholarReferences,
  SCIENTIFIC_TEXT_SEPARATORS,
  semanticScholarReferenceToText,
  type ScientificReference,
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

      const pdfFile = Array.isArray(files.pdf) ? files.pdf[0] : files.pdf;
      const references = parseSemanticScholarReferences(fields.references);

      if (!pdfFile?.filepath && references.length === 0) {
        return res.status(400).json({
          error: 'Upload a PDF or provide Semantic Scholar references',
        });
      }

      const client = new ChromaClient({
        path: process.env.CHROMA_PATH || 'http://chroma-server:8000',
      });

      const originalDocs = [];

      if (pdfFile?.filepath) {
        const loader = new PDFLoader(pdfFile.filepath);
        originalDocs.push(...(await loader.load()));
      }

      originalDocs.push(...semanticScholarReferencesToDocuments(references));

      const splitter = new RecursiveCharacterTextSplitter({
        chunkSize: 700,
        chunkOverlap: 120,
        separators: SCIENTIFIC_TEXT_SEPARATORS,
      });

      const docs = await splitter.splitDocuments(originalDocs);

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
        semanticScholarReferenceCount: references.length,
      });
    });
  } catch (error) {
    console.error(error);
    res
      .status(500)
      .json({ message: 'An error occurred while processing the documents' });
  }
}

function semanticScholarReferencesToDocuments(references: ScientificReference[]) {
  return references.map((reference) => ({
    pageContent: semanticScholarReferenceToText(reference),
    metadata: {
      sourceType: 'semantic-scholar',
      source: reference.url || reference.paperId || reference.title,
      title: reference.title,
      paperId: reference.paperId,
      url: reference.url,
      year: reference.year,
      loc: { pageNumber: 'ref' },
    },
  }));
}

function processDocuments(docs: any[]) {
  const ids = [];
  const metadatas = [];
  const documentContents = [];
  const pageChunkCounts = new Map<string, number>();

  for (const document of docs) {
    const sourceType = document.metadata.sourceType || 'upload';
    const fallbackTitle = document.metadata.source
      ? path.basename(document.metadata.source)
      : 'Semantic Scholar reference';
    const titleFromMetadata = document.metadata.pdf?.info?.Title;
    const title = titleFromMetadata || document.metadata.title || fallbackTitle;
    const page = document.metadata.loc?.pageNumber || document.metadata.page || 'ref';
    const pageChunkKey = `${sourceType}:${title}:${page}`;
    const chunkIndex = pageChunkCounts.get(pageChunkKey) || 0;
    pageChunkCounts.set(pageChunkKey, chunkIndex + 1);

    const metadata = buildRagMetadata({
      title,
      page,
      source: document.metadata.source,
      sourceType,
      section: detectScientificSection(document.pageContent),
      chunkIndex,
      paperId: document.metadata.paperId,
      url: document.metadata.url,
      year: document.metadata.year,
    });

    ids.push(String(metadata.citationKey));
    metadatas.push(metadata);
    documentContents.push(document.pageContent);
  }

  return { ids, metadatas, documentContents };
}
