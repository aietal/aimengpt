import { describe, expect, it } from 'vitest';

import {
  buildCitationKey,
  buildRagMetadata,
  detectScientificSection,
  formatRetrievedDocuments,
  parseSemanticScholarReferences,
  semanticScholarReferenceToText,
} from '@/utils/server/scientific-rag';

describe('scientific RAG helpers', () => {
  it('detects compound scientific sections before generic methods', () => {
    expect(detectScientificSection('Materials and Methods\nWe collected samples')).toBe(
      'materials-and-methods',
    );
    expect(detectScientificSection('Abstract\nThis paper studies retrieval')).toBe('abstract');
  });

  it('builds stable citation keys for uploaded documents', () => {
    expect(
      buildCitationKey({ title: 'My Paper.pdf', page: 3, chunkIndex: 2 }),
    ).toBe('doc:my-paper-pdf:p3:c2');
  });

  it('builds stable citation keys for Semantic Scholar references', () => {
    expect(
      buildCitationKey({
        sourceType: 'semantic-scholar',
        paperId: 'abc123',
        title: 'Ignored when paper id exists',
        chunkIndex: 1,
      }),
    ).toBe('scholar:abc123:ref:c1');
  });

  it('converts Semantic Scholar references into indexable text', () => {
    const text = semanticScholarReferenceToText({
      paperId: 'paper-1',
      title: 'Retrieval for Science',
      abstract: 'A study of citation-grounded retrieval.',
      authors: [{ name: 'Ada Lovelace' }, 'Grace Hopper'],
      year: 2026,
      venue: 'ISAAC',
    });

    expect(text).toContain('Title: Retrieval for Science');
    expect(text).toContain('Authors: Ada Lovelace, Grace Hopper');
    expect(text).toContain('Semantic Scholar Paper ID: paper-1');
  });

  it('parses saved Semantic Scholar references from form fields', () => {
    const refs = parseSemanticScholarReferences([
      JSON.stringify([{ paperId: 'paper-1', title: 'A' }]),
    ]);

    expect(refs).toEqual([{ paperId: 'paper-1', title: 'A' }]);
  });

  it('formats retrieval results with citation keys and distances', () => {
    const formatted = formatRetrievedDocuments({
      documents: [['Chunk text']],
      metadatas: [[buildRagMetadata({ title: 'Paper', page: 1, chunkIndex: 0 })]],
      distances: [[0.123456]],
    });

    expect(formatted).toContain('[doc:paper:p1:c0]');
    expect(formatted).toContain('Distance: 0.1235');
    expect(formatted).toContain('Chunk text');
  });

  it('handles empty retrieval results defensively', () => {
    expect(formatRetrievedDocuments({ documents: [[]], metadatas: [[]] })).toBe(
      'No relevant documents were retrieved.',
    );
  });
});
