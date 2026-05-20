export const DEFAULT_CHROMA_PATH = 'http://chroma-server:8000';

export const getChromaPath = () =>
  process.env.CHROMA_PATH || DEFAULT_CHROMA_PATH;

export const buildInternalApiUrl = (requestUrl: string, pathname: string) =>
  new URL(pathname, requestUrl).toString();
