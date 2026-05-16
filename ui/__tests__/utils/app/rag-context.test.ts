import { describe, expect, it } from 'vitest';
import {
  parseBoundedInt,
  formatSource,
  prepareRagContext,
  defaultNResults,
  type RagSource,
} from '@/utils/app/rag-context';

describe('parseBoundedInt', () => {
  it('should return the default when value is undefined', () => {
    expect(parseBoundedInt(undefined, 8)).toBe(8);
  });

  it('should return the default when value is null', () => {
    expect(parseBoundedInt(null, 8)).toBe(8);
  });

  it('should return the default for NaN', () => {
    expect(parseBoundedInt('not-a-number', 8)).toBe(8);
  });

  it('should clamp values below the minimum', () => {
    expect(parseBoundedInt(-5, 8, 1, 20)).toBe(1);
    expect(parseBoundedInt(0, 8, 1, 20)).toBe(1);
  });

  it('should clamp values above the maximum', () => {
    expect(parseBoundedInt(999, 8, 1, 20)).toBe(20);
  });

  it('should parse string numbers', () => {
    expect(parseBoundedInt('12', 8, 1, 20)).toBe(12);
  });

  it('should round floats', () => {
    expect(parseBoundedInt(4.7, 8, 1, 20)).toBe(5);
    expect(parseBoundedInt(4.2, 8, 1, 20)).toBe(4);
  });

  it('should return a valid number when value is a number inside a string', () => {
    expect(parseBoundedInt('7', 8)).toBe(7);
  });
});

describe('formatSource', () => {
  it('should format a source with a page number', () => {
    const source: RagSource = { title: 'Doc A', page: 3, content: 'Hello world', source: 'file.pdf' };
    const result = formatSource(source, 0);
    expect(result).toBe('Source 1) Title: Doc A, Page: 3, Content: Hello world\n');
  });

  it('should format a source without a page number', () => {
    const source: RagSource = { title: 'Doc B', page: null, content: 'No page', source: 'notes.txt' };
    const result = formatSource(source, 5);
    expect(result).toBe('Source 6) Title: Doc B, Content: No page\n');
  });

  it('should handle empty content', () => {
    const source: RagSource = { title: 'Empty', page: null, content: '', source: '' };
    const result = formatSource(source, 2);
    expect(result).toBe('Source 3) Title: Empty, Content: \n');
  });
});

describe('prepareRagContext', () => {
  const sampleMetadatas = [
    { title: 'Paper A', page: 1, source: 'paper-a.pdf' },
    { title: 'Paper A', page: 2, source: 'paper-a.pdf' },
    { title: 'Paper B', page: 1, source: 'paper-b.pdf' },
    { title: 'Paper A', page: 1, source: 'paper-a.pdf' }, // duplicate content below
  ];

  const sampleDocuments = [
    'The quick brown fox jumps over the lazy dog.',
    'This is a second paragraph about the same topic.',
    'Paper B discusses alternative approaches entirely.',
    'The quick brown fox jumps over the lazy dog.', // identical to doc[0]
  ];

  it('should produce a formatted context string', () => {
    const result = prepareRagContext(sampleMetadatas, sampleDocuments, 50_000);
    expect(result.sourceCount).toBeGreaterThan(0);
    expect(result.charCount).toBeGreaterThan(0);
    expect(result.context).toContain('Source 1)');
    expect(result.context).toContain('Title: Paper A');
  });

  it('should deduplicate identical chunks', () => {
    const result = prepareRagContext(sampleMetadatas, sampleDocuments, 50_000);
    // The 4th document ("The quick brown fox...") is a duplicate of doc[0]
    // so the dedup should drop it, giving us 3 unique sources.
    expect(result.sourceCount).toBe(3);
    // The duplicate source (Paper A page 1) should only appear once
    const matches = result.context.match(/Source \d+\) Title: Paper A, Page: 1/g);
    expect(matches).toHaveLength(1);
  });

  it('should truncate when context exceeds budget', () => {
    const veryTightBudget = 50;
    const result = prepareRagContext(sampleMetadatas, sampleDocuments, veryTightBudget);
    expect(result.charCount).toBeLessThanOrEqual(veryTightBudget);
    expect(result.truncated).toBe(true);
  });

  it('should not truncate when budget is large enough', () => {
    const generousBudget = 50_000;
    const result = prepareRagContext(sampleMetadatas, sampleDocuments, generousBudget);
    expect(result.truncated).toBe(false);
  });

  it('should handle empty retrieval gracefully', () => {
    const result = prepareRagContext([], [], 50_000);
    expect(result.context).toBe('');
    expect(result.sourceCount).toBe(0);
    expect(result.charCount).toBe(0);
    expect(result.truncated).toBe(false);
  });

  it('should handle null documents gracefully', () => {
    const result = prepareRagContext([{ title: 'Solo', page: 1, source: 'x.pdf' }], null, 50_000);
    expect(result.context).toBe('');
    expect(result.sourceCount).toBe(0);
  });

  it('should handle null/undefined metadatas gracefully', () => {
    const result = prepareRagContext([null, undefined, { title: 'Valid', page: 1, source: 'y.pdf' }], ['a', 'b', 'c'], 50_000);
    // Null/undefined metadatas are filled with defaults; all 3 docs are included.
    expect(result.sourceCount).toBe(3);
    expect(result.context).toContain('Untitled');
    expect(result.context).toContain('Valid');
  });

  it('should skip blank document entries', () => {
    const result = prepareRagContext(
      [{ title: 'A', page: 1, source: 'a.pdf' }, { title: 'B', page: 2, source: 'b.pdf' }],
      ['   ', 'Some real content'],
      50_000,
    );
    // The first doc is blank/whitespace, so it should be skipped.
    expect(result.sourceCount).toBe(1);
    expect(result.context).toContain('B');
    expect(result.context).not.toContain('A');
  });

  it('should respect the budgetEnv environment variable override', () => {
    const result = prepareRagContext(
      [{ title: 'Long', page: 1, source: 'long.pdf' }],
      ['A'.repeat(10_000)],
      5_000,
      '500', // env override: only 500 chars
    );
    expect(result.charCount).toBeLessThanOrEqual(500);
    expect(result.truncated).toBe(true);
  });
});

describe('defaultNResults', () => {
  it('should return the default when nothing is passed', () => {
    expect(defaultNResults()).toBe(8);
  });

  it('should return the requested value when it is within bounds', () => {
    expect(defaultNResults(5)).toBe(5);
    expect(defaultNResults(20)).toBe(20);
  });

  it('should clamp values above the maximum', () => {
    expect(defaultNResults(100)).toBe(20);
  });

  it('should clamp values below the minimum', () => {
    expect(defaultNResults(-1)).toBe(1);
  });

  it('should return the default for invalid values', () => {
    expect(defaultNResults(undefined)).toBe(8);
  });
});
