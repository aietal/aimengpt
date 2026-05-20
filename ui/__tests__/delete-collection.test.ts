import handler from '@/pages/api/delete-collection';

import { ChromaClient } from 'chromadb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('chromadb', () => ({
  ChromaClient: vi.fn(),
}));

const deleteCollection = vi.fn();
const ChromaClientMock = vi.mocked(ChromaClient);

function createResponse() {
  const response = {
    status: vi.fn(),
    json: vi.fn(),
    setHeader: vi.fn(),
  };

  response.status.mockReturnValue(response);
  response.json.mockReturnValue(response);

  return response;
}

describe('delete-collection API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.CHROMA_PATH;
    deleteCollection.mockResolvedValue(undefined);
    ChromaClientMock.mockImplementation(((config: { path: string }) => ({
      config,
      deleteCollection,
    })) as any);
  });

  it('rejects non-DELETE requests without deleting the collection', async () => {
    const req = { method: 'GET' };
    const res = createResponse();

    await handler(req as any, res as any);

    expect(res.setHeader).toHaveBeenCalledWith('Allow', ['DELETE']);
    expect(res.status).toHaveBeenCalledWith(405);
    expect(res.json).toHaveBeenCalledWith({
      error: 'Method not allowed',
    });
    expect(ChromaClientMock).not.toHaveBeenCalled();
    expect(deleteCollection).not.toHaveBeenCalled();
  });

  it('deletes the default collection using the configured Chroma path', async () => {
    process.env.CHROMA_PATH = 'http://chroma.example:8000';
    const req = { method: 'DELETE' };
    const res = createResponse();

    await handler(req as any, res as any);

    expect(ChromaClientMock).toHaveBeenCalledWith({
      path: 'http://chroma.example:8000',
    });
    expect(deleteCollection).toHaveBeenCalledWith({
      name: 'default-collection',
    });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      message: 'Deleted collection.',
    });
  });
});
