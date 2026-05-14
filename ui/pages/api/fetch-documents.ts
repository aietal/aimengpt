import type { NextApiRequest, NextApiResponse } from "next";

import { queryRelevantDocuments } from '@/utils/server/rag-documents';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  try {
    const query = req.body.input;
    const results = await queryRelevantDocuments(query);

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
