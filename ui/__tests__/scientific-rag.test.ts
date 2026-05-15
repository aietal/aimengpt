import { describe, expect, it } from 'vitest';

import {
  buildScientificMetadata,
  citationSlug,
  clampRetrievedDocumentCount,
  detectScientificSection,
  formatRetrievedDocument,
} from '@/utils/server/scientific-rag';

describe('scientific RAG helpers', () => {
  it('detects scientific sections from chunk headings', () => {
    expect(detectScientificSection('Abstract\nWe study retrieval quality.')).toBe('abstract');
    expect(detectScientificSection('2. Methods\nWe collected samples.')).toBe('methods');
    expect(detectScientificSection('RESULTS\nAccuracy improved.')).toBe('results');
    expect(detectScientificSection('A paragraph without a heading.')).toBe('body');
  });

  it('builds stable readable citation metadata', () => {
    const metadata = buildScientificMetadata(
      {
        pageContent: 'Introduction\nThis paper evaluates citation stability.',
        metadata: {
          loc: { pageNumber: 3 },
          pdf: { info: { Title: 'Scientific RAG: Stable Citations.pdf' } },
          source: '/uploads/scientific-rag.pdf',
        },
      },
      'fallback.pdf',
      7,
      1,
    );

    expect(metadata).toMatchObject({
      title: 'Scientific RAG: Stable Citations',
      page: 3,
      source: '/uploads/scientific-rag.pdf',
      section: 'introduction',
      chunkIndex: 7,
      pageChunkIndex: 1,
      citationKey: 'scientific-rag-stable-citations:p3:c2',
    });
  });

  it('keeps citation slugs deterministic and bounded', () => {
    expect(citationSlug('  A Very_Long Scientific Paper!!!  ')).toBe(
      'a-very-long-scientific-paper',
    );
    expect(citationSlug('')).toBe('document');
  });

  it('clamps retrieval result counts to a useful range', () => {
    expect(clampRetrievedDocumentCount(undefined)).toBe(6);
    expect(clampRetrievedDocumentCount(0)).toBe(1);
    expect(clampRetrievedDocumentCount(99)).toBe(12);
    expect(clampRetrievedDocumentCount(4.9)).toBe(4);
  });

  it('formats retrieved chunks with citation and distance context', () => {
    expect(
      formatRetrievedDocument({
        content: 'The model retrieved a grounded answer.',
        metadata: {
          title: 'Grounded RAG',
          page: 4,
          section: 'results',
          citationKey: 'grounded-rag:p4:c1',
        },
        distance: 0.012345,
        index: 0,
      }),
    ).toContain('[grounded-rag:p4:c1] Grounded RAG, page 4, section results, distance 0.0123');
  });
});
