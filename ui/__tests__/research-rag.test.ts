import {
  buildEvidencePayload,
  buildResearchMetadata,
  buildResearchQueries,
  detectScientificSection,
  fuseChromaResults,
  parseBoundedInteger,
} from '@/utils/server/research-rag';

import { describe, expect, it } from 'vitest';

describe('research RAG helpers', () => {
  it('builds deterministic research query variants', () => {
    expect(
      buildResearchQueries(
        'What does "retrieval augmented generation" improve in scientific workflows?',
      ),
    ).toEqual([
      'What does "retrieval augmented generation" improve in scientific workflows',
      'retrieval augmented generation',
      'retrieval augmented generation improve scientific workflows',
    ]);
  });

  it('detects scientific sections near chunk starts', () => {
    expect(detectScientificSection('Abstract\nThis paper studies RAG.')).toBe(
      'abstract',
    );
    expect(
      detectScientificSection('Materials and Methods\nWe used a benchmark.'),
    ).toBe('materials and methods');
    expect(detectScientificSection('A general paragraph.')).toBe('body');
  });

  it('builds citation metadata without leaking temporary upload paths', () => {
    const metadata = buildResearchMetadata(
      {
        pageContent: 'Results\nThe method improves grounded answers.',
        metadata: {
          loc: { pageNumber: 7 },
          pdf: { info: { Title: 'Grounded Scientific RAG' } },
          source: '/tmp/uploads/private/source-paper.pdf',
        },
      },
      'source-paper.pdf',
      3,
      1,
    );

    expect(metadata).toMatchObject({
      citationKey: 'grounded-scientific-rag:p7:c2',
      page: 7,
      section: 'results',
      source: 'source-paper.pdf',
      title: 'Grounded Scientific RAG',
    });
    expect(metadata.source).not.toContain('/tmp/uploads');
  });

  it('bounds integer request parameters', () => {
    expect(parseBoundedInteger('20', 8, 16)).toBe(16);
    expect(parseBoundedInteger(0, 8, 16)).toBe(8);
    expect(parseBoundedInteger('bad', 8, 16)).toBe(8);
  });

  it('fuses duplicate chunks across query variants', () => {
    const fused = fuseChromaResults(
      {
        documents: [
          ['The answer is grounded in chunk one.', 'A second chunk.'],
          ['The answer is grounded in chunk one.'],
        ],
        metadatas: [
          [
            {
              citationKey: 'paper:p1:c1',
              page: 1,
              source: 'paper.pdf',
              title: 'Paper',
            },
            {
              citationKey: 'paper:p2:c1',
              page: 2,
              source: 'paper.pdf',
              title: 'Paper',
            },
          ],
          [
            {
              citationKey: 'paper:p1:c1',
              page: 1,
              source: 'paper.pdf',
              title: 'Paper',
            },
          ],
        ],
        distances: [[0.05, 0.4], [0.06]],
        ids: [['a', 'b'], ['a']],
      },
      4,
    );

    expect(fused).toHaveLength(2);
    expect(fused[0].citationKey).toBe('paper:p1:c1');
    expect(fused[0].rankScore).toBeGreaterThan(fused[1].rankScore);
  });

  it('formats bounded evidence and source manifests', () => {
    const payload = buildEvidencePayload(
      {
        documents: [['Chunk about scientific retrieval.'.repeat(20)]],
        metadatas: [
          [
            {
              citationKey: 'paper:p1:c1',
              page: 1,
              section: 'abstract',
              source: 'paper.pdf',
              title: 'Paper',
            },
          ],
        ],
        distances: [[0.1]],
      },
      { maxChunkChars: 40, maxEvidenceChars: 200, maxResults: 2 },
    );

    expect(payload.citations).toHaveLength(1);
    expect(payload.citations[0].content.length).toBeLessThanOrEqual(40);
    expect(payload.evidenceContext).toContain('[paper:p1:c1]');
    expect(payload.sourceManifest[0]).toMatchObject({
      citationKeys: ['paper:p1:c1'],
      source: 'paper.pdf',
      title: 'Paper',
    });
  });
});
