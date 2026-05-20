import {
  DEFAULT_CHROMA_PATH,
  buildInternalApiUrl,
  getChromaPath,
} from '@/utils/server/rag-documents';

import { afterEach, describe, expect, it } from 'vitest';

describe('rag document helpers', () => {
  afterEach(() => {
    delete process.env.CHROMA_PATH;
  });

  it('uses the Docker Chroma default when no override is configured', () => {
    expect(getChromaPath()).toBe(DEFAULT_CHROMA_PATH);
  });

  it('uses CHROMA_PATH when configured', () => {
    process.env.CHROMA_PATH = 'http://custom-chroma:8000';

    expect(getChromaPath()).toBe('http://custom-chroma:8000');
  });

  it('builds internal API URLs from the current request origin', () => {
    expect(
      buildInternalApiUrl(
        'https://example.com/api/rag-chat?conversation=abc',
        '/api/fetch-documents',
      ),
    ).toBe('https://example.com/api/fetch-documents');
  });
});
