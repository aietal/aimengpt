import type { NextApiRequest, NextApiResponse } from 'next';

import { afterEach, describe, expect, it, vi } from 'vitest';

const deleteCollection = vi.fn();
const chromaClient = vi.fn(() => ({ deleteCollection }));

const loadHandler = async () => {
  vi.resetModules();
  vi.doMock('chromadb', () => ({
    ChromaClient: chromaClient,
  }));

  return (await import('@/pages/api/delete-collection')).default;
};

const createResponse = () => {
  const res = {
    setHeader: vi.fn(),
    status: vi.fn(),
    json: vi.fn(),
  };

  res.status.mockReturnValue(res);

  return res as unknown as NextApiResponse & typeof res;
};

describe('/api/delete-collection', () => {
  afterEach(() => {
    vi.clearAllMocks();
    delete process.env.CHROMA_PATH;
  });

  it('rejects non-DELETE requests', async () => {
    const handler = await loadHandler();
    const req = { method: 'GET' } as NextApiRequest;
    const res = createResponse();

    await handler(req, res);

    expect(res.setHeader).toHaveBeenCalledWith('Allow', 'DELETE');
    expect(res.status).toHaveBeenCalledWith(405);
    expect(res.json).toHaveBeenCalledWith({ error: 'Method not allowed' });
    expect(chromaClient).not.toHaveBeenCalled();
  });

  it('deletes the default document collection via configured Chroma path', async () => {
    const handler = await loadHandler();
    process.env.CHROMA_PATH = 'http://custom-chroma:8000';
    deleteCollection.mockResolvedValue(undefined);

    const req = { method: 'DELETE' } as NextApiRequest;
    const res = createResponse();

    await handler(req, res);

    expect(chromaClient).toHaveBeenCalledWith({
      path: 'http://custom-chroma:8000',
    });
    expect(deleteCollection).toHaveBeenCalledWith({
      name: 'default-collection',
    });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      message: 'Uploaded document collection deleted.',
      collection: 'default-collection',
    });
  });

  it('uses the Docker Chroma default when no path is configured', async () => {
    const handler = await loadHandler();
    deleteCollection.mockResolvedValue(undefined);

    const req = { method: 'DELETE' } as NextApiRequest;
    const res = createResponse();

    await handler(req, res);

    expect(chromaClient).toHaveBeenCalledWith({
      path: 'http://chroma-server:8000',
    });
  });
});
