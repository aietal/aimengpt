import { describe, expect, it } from 'vitest';

import { formatRagSources, normalizeRetrievedSources } from '@/utils/server/rag';

describe('RAG source formatting', () => {
  it('creates stable scientific citation ids with source metadata', () => {
    const sources = normalizeRetrievedSources({
      documents: [[' The first finding. ', 'The second finding.']],
      metadatas: [
        [
          { title: 'Paper A', page: 3, source: '/uploads/paper-a.pdf' },
          { title: 'Paper B', page: 9, source: '/uploads/paper-b.pdf' },
        ],
      ],
      distances: [[0.123456, 0.987654]],
    });

    expect(sources).toEqual([
      {
        citationId: 'S1',
        title: 'Paper A',
        page: '3',
        source: '/uploads/paper-a.pdf',
        distance: 0.123456,
        content: 'The first finding.',
      },
      {
        citationId: 'S2',
        title: 'Paper B',
        page: '9',
        source: '/uploads/paper-b.pdf',
        distance: 0.987654,
        content: 'The second finding.',
      },
    ]);
  });

  it('deduplicates repeated chunks and drops empty hits', () => {
    const sources = normalizeRetrievedSources({
      documents: [['Repeated result', 'Repeated result', '', null]],
      metadatas: [
        [
          { title: 'Paper A', page: 1, source: 'a.pdf' },
          { title: 'Paper A', page: 1, source: 'a.pdf' },
          { title: 'Paper B', page: 2, source: 'b.pdf' },
          { title: 'Paper C', page: 3, source: 'c.pdf' },
        ],
      ],
    });

    expect(sources).toHaveLength(1);
    expect(sources[0].citationId).toBe('S1');
  });

  it('formats a prompt-ready context block', () => {
    const formatted = formatRagSources({
      documents: [['A result that should be cited.']],
      metadatas: [[{ title: 'Scientific Note', page: 12, source: 'note.pdf' }]],
      distances: [[0.42]],
    });

    expect(formatted).toContain('[S1]');
    expect(formatted).toContain('Title: Scientific Note');
    expect(formatted).toContain('Page: 12');
    expect(formatted).toContain('Source: note.pdf');
    expect(formatted).toContain('Retrieval distance: 0.4200');
    expect(formatted).toContain('Excerpt: A result that should be cited.');
  });

  it('handles empty retrieval responses explicitly', () => {
    expect(formatRagSources({ documents: [[]], metadatas: [[]] })).toBe(
      'No relevant sources were retrieved.',
    );
  });
});

