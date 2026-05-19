import {
  DEFAULT_RAG_CONTEXT_CHAR_LIMIT,
  formatRagSource,
  parsePositiveInteger,
  parseRagContextCharLimit,
  prepareRagContext,
} from '@/utils/server/rag-context';

import { describe, expect, it } from 'vitest';

describe('RAG context preparation', () => {
  it('formats retrieved sources with metadata and distance', () => {
    expect(
      formatRagSource(
        '  The method uses a controlled cohort.  ',
        { title: 'Paper A', page: 4 },
        2,
        0.12891,
      ),
    ).toBe(
      'Source 2) Title: Paper A, Page: 4, Distance: 0.1289, Content: The method uses a controlled cohort.\n',
    );
  });

  it('deduplicates repeated chunks before building the prompt context', () => {
    const result = prepareRagContext({
      documents: [
        ['Same abstract text', 'Same   abstract text', 'Different result'],
      ],
      metadatas: [
        [
          { title: 'Paper', page: 1 },
          { title: 'Paper', page: 1 },
          { title: 'Paper', page: 2 },
        ],
      ],
      distances: [[0.1, 0.2, 0.3]],
    });

    expect(result.sourceCount).toBe(2);
    expect(result.omittedSourceCount).toBe(1);
    expect(result.context).toContain('Source 1) Title: Paper, Page: 1');
    expect(result.context).toContain('Source 2) Title: Paper, Page: 2');
  });

  it('keeps the generated context under the configured character budget', () => {
    const result = prepareRagContext(
      {
        documents: [
          [
            'A'.repeat(DEFAULT_RAG_CONTEXT_CHAR_LIMIT),
            'This second source should be omitted after the context is full.',
          ],
        ],
        metadatas: [
          [
            { title: 'Long Paper', page: 10 },
            { title: 'Other Paper', page: 11 },
          ],
        ],
      },
      260,
    );

    expect(result.context.length).toBeLessThanOrEqual(260);
    expect(result.sourceCount).toBe(1);
    expect(result.omittedSourceCount).toBe(1);
    expect(result.context).toContain('...');
  });

  it('returns an explicit empty-context message when no documents match', () => {
    const result = prepareRagContext({ documents: [[]], metadatas: [[]] });

    expect(result.sourceCount).toBe(0);
    expect(result.context).toContain('No matching uploaded-document context');
  });

  it('parses bounded positive integer configuration values', () => {
    expect(parsePositiveInteger('12', 8, 20)).toBe(12);
    expect(parsePositiveInteger(100, 8, 20)).toBe(20);
    expect(parsePositiveInteger('bad', 8, 20)).toBe(8);
    expect(parsePositiveInteger(0, 8, 20)).toBe(8);
  });

  it('parses the configurable RAG context character budget', () => {
    expect(parseRagContextCharLimit('16000')).toBe(16000);
    expect(parseRagContextCharLimit('bad')).toBe(
      DEFAULT_RAG_CONTEXT_CHAR_LIMIT,
    );
    expect(parseRagContextCharLimit(100000)).toBe(50000);
  });
});
