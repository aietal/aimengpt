import {
  buildScientificChunkMetadata,
  createCitationKey,
  detectScientificSection,
  formatRetrievedScientificSources,
  formatSourcesForPrompt,
  slugifyCitationPart,
} from '@/utils/server/scientific-rag';

import { describe, expect, it } from 'vitest';

describe('scientific RAG helpers', () => {
  it('detects common scientific sections from chunk text', () => {
    expect(detectScientificSection('Abstract\nWe study retrieval.')).toBe('abstract');
    expect(detectScientificSection('Materials and Methods: cohort details')).toBe('methods');
    expect(detectScientificSection('Results\nAccuracy improved.')).toBe('results');
    expect(detectScientificSection('Unlabeled paragraph')).toBe('body');
  });

  it('creates compact stable citation keys', () => {
    expect(slugifyCitationPart('A Study: Retrieval & Citations!')).toBe(
      'a-study-retrieval-citations',
    );
    expect(createCitationKey('A Study: Retrieval & Citations!', 3, 2)).toBe(
      'a-study-retrieval-citations:p3:c2',
    );
  });

  it('preserves upload and Semantic Scholar metadata for indexed chunks', () => {
    const uploaded = buildScientificChunkMetadata(
      {
        pageContent: 'Discussion\nScientific context.',
        metadata: {
          source: '/tmp/paper.pdf',
          pdf: { info: { Title: 'Paper Title' } },
          loc: { pageNumber: 8 },
        },
      },
      0,
    );

    expect(uploaded).toMatchObject({
      title: 'Paper Title',
      page: 8,
      section: 'discussion',
      sourceType: 'upload',
      citationKey: 'paper-title:p8:c1',
    });

    const reference = buildScientificChunkMetadata(
      {
        pageContent: 'Abstract\nReference content.',
        metadata: {
          title: 'Scholar Paper',
          semanticScholarId: 'S2-123',
          semanticScholarUrl: 'https://semanticscholar.org/paper/S2-123',
          doi: '10.1000/example',
          page: 2,
        },
      },
      3,
    );

    expect(reference).toMatchObject({
      title: 'Scholar Paper',
      sourceType: 'semantic_scholar',
      semanticScholarId: 'S2-123',
      doi: '10.1000/example',
      citationKey: 'scholar-paper:p2:c4',
    });
  });

  it('formats Chroma results into citation-first prompt context', () => {
    const sources = formatRetrievedScientificSources({
      documents: [['Claim one', 'Claim two']],
      metadatas: [
        [
          {
            title: 'Paper A',
            page: 1,
            chunk: 1,
            section: 'methods',
            citationKey: 'paper-a:p1:c1',
            doi: '10.1000/a',
          },
          {
            title: 'Paper B',
            page: 4,
            chunk: 2,
            section: 'results',
          },
        ],
      ],
      distances: [[0.12, 0.34]],
    });

    expect(sources).toHaveLength(2);
    expect(sources[0]).toMatchObject({
      citationKey: 'paper-a:p1:c1',
      distance: 0.12,
      doi: '10.1000/a',
    });
    expect(sources[1].citationKey).toBe('paper-b:p4:c2');

    const promptContext = formatSourcesForPrompt(sources);

    expect(promptContext).toContain('Source 1 [paper-a:p1:c1]');
    expect(promptContext).toContain('distance: 0.1200');
    expect(promptContext).toContain('Section: results');
  });
});
