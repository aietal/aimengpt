type ChromaQueryResult = {
  documents?: (string[] | null)[];
  metadatas?: ((Record<string, unknown> | null)[] | null)[];
};

export type RetrievedDocument = {
  content: string;
  metadata: Record<string, unknown>;
};

export function buildInternalApiUrl(requestUrl: string, pathname: string) {
  return new URL(pathname, requestUrl).toString();
}

export function flattenQueryResult(result: ChromaQueryResult): RetrievedDocument[] {
  const documents = result.documents?.[0] ?? [];
  const metadatas = result.metadatas?.[0] ?? [];

  return documents
    .map((content, index) => {
      if (!content) return null;

      return {
        content,
        metadata: metadatas[index] ?? {},
      };
    })
    .filter((document): document is RetrievedDocument => document !== null);
}

export function formatRetrievedDocuments(result: ChromaQueryResult) {
  const documents = flattenQueryResult(result);

  if (documents.length === 0) {
    return 'No relevant documents were found.\n';
  }

  return documents
    .map(({ content, metadata }, index) => {
      const title = typeof metadata.title === 'string' ? metadata.title : 'Untitled';
      const page =
        typeof metadata.page === 'number' || typeof metadata.page === 'string'
          ? metadata.page
          : 'unknown';

      return `Source ${index + 1}) Title: ${title}, Page: ${page}, Content: ${content}\n`;
    })
    .join('');
}
