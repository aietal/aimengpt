import type { NextApiRequest, NextApiResponse } from 'next';

import {
  buildSemanticScholarSearchUrl,
  clampResultLimit,
  formatResearchPapers,
  normalizeSemanticScholarPaper,
} from '@/utils/server/scientific-rag';

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const query = typeof req.body.input === 'string' ? req.body.input.trim() : '';
  const limit = clampResultLimit(req.body.limit, 4, 6);

  if (!query) {
    return res.status(400).json({ error: 'Missing input query' });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);

  try {
    const response = await fetch(buildSemanticScholarSearchUrl(query, limit), {
      headers: {
        Accept: 'application/json',
        ...(process.env.SEMANTIC_SCHOLAR_API_KEY && {
          'x-api-key': process.env.SEMANTIC_SCHOLAR_API_KEY,
        }),
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return res.status(502).json({
        error: `Semantic Scholar returned ${response.status}`,
      });
    }

    const payload = await response.json();
    const papers = (payload.data ?? []).map(normalizeSemanticScholarPaper);

    return res.status(200).json({
      formatted: formatResearchPapers(papers),
      papers,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Unable to fetch research papers';

    return res.status(502).json({ error: message });
  } finally {
    clearTimeout(timeout);
  }
}
