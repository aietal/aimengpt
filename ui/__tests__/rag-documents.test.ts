import { afterEach, describe, expect, it } from 'vitest';

import {
  buildInternalApiUrl,
  flattenQueryResult,
  formatRetrievedDocuments,
} from '@/utils/server/rag-format';
import { getChromaPath } from '@/utils/server/rag-documents';

describe('rag document helpers', () => {
  const originalChromaPath = process.env.CHROMA_PATH;

  afterEach(() => {
    process.env.CHROMA_PATH = originalChromaPath;
  });

  it('uses CHROMA_PATH when provided', () => {
    process.env.CHROMA_PATH = 'http://localhost:8123';

    expect(getChromaPath()).toBe('http://localhost:8123');
  });

  it('falls back to the docker Chroma service name', () => {
    delete process.env.CHROMA_PATH;

    expect(getChromaPath()).toBe('http://chroma-server:8000');
  });

  it('builds the fetch-documents URL from the current request origin', () => {
    expect(
      buildInternalApiUrl('https://example.com/api/rag-chat', '/api/fetch-documents'),
    ).toBe('https://example.com/api/fetch-documents');
  });

  it('flattens Chroma query results into document metadata pairs', () => {
    const documents = flattenQueryResult({
      documents: [['first chunk', 'third chunk']],
      metadatas: [[{ title: 'Paper', page: 2 }, null]],
    });

    expect(documents).toEqual([
      {
        content: 'first chunk',
        metadata: { title: 'Paper', page: 2 },
      },
      {
        content: 'third chunk',
        metadata: {},
      },
    ]);
  });

  it('formats retrieved documents with stable source numbers', () => {
    const formatted = formatRetrievedDocuments({
      documents: [['Methods text', 'Results text']],
      metadatas: [[{ title: 'Study', page: 3 }, { title: 'Study', page: 7 }]],
    });

    expect(formatted).toContain('Source 1) Title: Study, Page: 3, Content: Methods text');
    expect(formatted).toContain('Source 2) Title: Study, Page: 7, Content: Results text');
  });

  it('returns an explicit empty-retrieval message', () => {
    expect(formatRetrievedDocuments({ documents: [[]], metadatas: [[]] })).toBe(
      'No relevant documents were found.\n',
    );
  });
});
