import {
  buildScientificMetadata,
  buildSemanticScholarSearchUrl,
  clampResultLimit,
  createCitationKey,
  detectScientificSection,
  formatChromaResults,
  formatResearchPapers,
  normalizeSemanticScholarPaper,
} from '@/utils/server/scientific-rag';

import { describe, expect, it } from 'vitest';

describe('scientific RAG helpers', () => {
  it('detects common scientific sections from chunk text', () => {
    expect(
      detectScientificSection('Abstract\nWe test a retrieval method.'),
    ).toBe('abstract');
    expect(detectScientificSection('The Methods section explains setup.')).toBe(
      'methods',
    );
    expect(detectScientificSection('Plain paragraph without a heading.')).toBe(
      'body',
    );
  });

  it('builds stable local citation metadata', () => {
    const metadata = buildScientificMetadata(
      {
        metadata: {
          loc: { pageNumber: 3 },
          pdf: { info: { Title: 'Attention Is All You Need' } },
          source: '/tmp/paper.pdf',
        },
        pageContent: 'Results show improved BLEU.',
      },
      1,
      'paper.pdf',
    );

    expect(metadata).toMatchObject({
      chunk: 1,
      page: 3,
      section: 'results',
      title: 'Attention Is All You Need',
    });
    expect(metadata.citationKey).toBe('attention-is-all-you-need:p3:c2');
  });

  it('formats Chroma results with citation keys and distances', () => {
    const formatted = formatChromaResults({
      distances: [[0.123456]],
      documents: [['This paper introduces a scientific benchmark.']],
      metadatas: [
        [
          {
            citationKey: 'benchmark:p2:c1',
            page: 2,
            section: 'abstract',
            title: 'Benchmark Paper',
          },
        ],
      ],
    });

    expect(formatted).toContain('Local Source 1 [benchmark:p2:c1]');
    expect(formatted).toContain('Distance: 0.1235');
    expect(formatted).toContain(
      'This paper introduces a scientific benchmark.',
    );
  });

  it('normalizes and formats Semantic Scholar papers', () => {
    const paper = normalizeSemanticScholarPaper(
      {
        abstract: 'A retrieval pipeline for scientific papers.',
        authors: [{ name: 'Ada Lovelace' }, { name: 'Grace Hopper' }],
        citationCount: 42,
        externalIds: { DOI: '10.1234/example.paper' },
        isOpenAccess: true,
        title: 'Scientific RAG',
        url: 'https://example.test/paper',
        venue: 'Journal of Tests',
        year: 2026,
      },
      0,
    );

    expect(paper.citationKey).toBe('paper:10-1234-example-paper');

    const formatted = formatResearchPapers([paper]);
    expect(formatted).toContain(
      'Research Source 1 [paper:10-1234-example-paper]',
    );
    expect(formatted).toContain('Authors: Ada Lovelace, Grace Hopper');
    expect(formatted).toContain('Open Access: yes');
  });

  it('builds bounded Semantic Scholar search URLs', () => {
    expect(clampResultLimit('99', 4, 6)).toBe(6);
    expect(clampResultLimit('0', 4, 6)).toBe(1);

    const url = buildSemanticScholarSearchUrl('graph neural networks', 99);

    expect(url.searchParams.get('query')).toBe('graph neural networks');
    expect(url.searchParams.get('limit')).toBe('8');
    expect(url.searchParams.get('fields')).toContain('abstract');
  });

  it('falls back to generated citation keys when metadata is incomplete', () => {
    expect(createCitationKey({}, 2)).toBe('source-3:p-unknown:c3');
  });
});
