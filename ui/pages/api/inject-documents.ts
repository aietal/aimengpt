import type { NextApiRequest, NextApiResponse } from 'next';

import {
  SCIENTIFIC_TEXT_SEPARATORS,
  buildSemanticScholarEntries,
  buildUploadedDocumentEntry,
  parseSemanticScholarReferences,
} from '@/utils/server/scientific-sources';

import { ChromaClient, TransformersEmbeddingFunction } from 'chromadb';
import { IncomingForm } from 'formidable';
import { PDFLoader } from 'langchain/document_loaders/fs/pdf';
import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter';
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

      const splitter = new RecursiveCharacterTextSplitter({
        chunkSize: 900,
        chunkOverlap: 140,
        separators: SCIENTIFIC_TEXT_SEPARATORS,
      });

      const pdfFiles = Array.isArray(files.pdf)
        ? files.pdf
        : files.pdf
        ? [files.pdf]
        : [];
      const references = parseSemanticScholarReferences(
        fields.references ??
          fields.semanticScholarReferences ??
          fields.savedReferences,
      );
      const uploadedDocumentEntries = [];

      for (const file of pdfFiles) {
        const loader = new PDFLoader(file.filepath);
        const originalDocs = await loader.load();
        const docs = await splitter.splitDocuments(originalDocs);

        uploadedDocumentEntries.push(
          ...docs.map((document, index) =>
            buildUploadedDocumentEntry(document, index, uuidv4()),
          ),
        );
      }

      const semanticScholarEntries = buildSemanticScholarEntries(
        references,
        uuidv4,
      );
      const entries = [...uploadedDocumentEntries, ...semanticScholarEntries];

      if (entries.length === 0) {
        return res.status(400).json({
          error:
            'Upload at least one PDF or provide Semantic Scholar references.',
        });
      }

      const embedder = new TransformersEmbeddingFunction();
      const collection = await client.getOrCreateCollection({
        name: 'default-collection',
        embeddingFunction: embedder,
      });

      await collection.add({
        ids: entries.map((entry) => entry.id),
        metadatas: entries.map((entry) => entry.metadata),
        documents: entries.map((entry) => entry.document),
      });

      res.status(200).json({
        message: 'Documents processed successfully',
        documentCount: uploadedDocumentEntries.length,
        referenceCount: semanticScholarEntries.length,
        sourceCount: entries.length,
      });
    });
  } catch (error) {
    console.error(error);
    res
      .status(500)
      .json({ message: 'An error occurred while processing the documents' });
  }
}
