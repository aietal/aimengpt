type RetrievedDocumentSet = {
  documents?: Array<Array<string | null | undefined>>;
  metadatas?: Array<
    Array<
      | {
          title?: string | null;
          page?: string | number | null;
          source?: string | null;
        }
      | null
      | undefined
    >
  >;
  distances?: Array<Array<number | null | undefined>>;
};

type RagSource = {
  citationId: string;
  title: string;
  page?: string;
  source?: string;
  distance?: number;
  content: string;
};

const MAX_CONTENT_LENGTH = 1600;

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, ' ').trim();
}

function toStringValue(value: unknown) {
  if (value == null) {
    return undefined;
  }

  const text = normalizeWhitespace(String(value));
  return text.length > 0 ? text : undefined;
}

function trimContent(content: string) {
  const normalized = normalizeWhitespace(content);
  if (normalized.length <= MAX_CONTENT_LENGTH) {
    return normalized;
  }

  return `${normalized.slice(0, MAX_CONTENT_LENGTH - 1).trimEnd()}…`;
}

function sourceKey(source: Pick<RagSource, 'title' | 'page' | 'source' | 'content'>) {
  return [
    source.title.toLowerCase(),
    source.page ?? '',
    source.source ?? '',
    source.content.slice(0, 240).toLowerCase(),
  ].join('|');
}

export function normalizeRetrievedSources(data: RetrievedDocumentSet): RagSource[] {
  const documents = data.documents?.[0] ?? [];
  const metadatas = data.metadatas?.[0] ?? [];
  const distances = data.distances?.[0] ?? [];
  const seen = new Set<string>();
  const sources: RagSource[] = [];

  documents.forEach((document, index) => {
    const content = typeof document === 'string' ? trimContent(document) : '';
    if (!content) {
      return;
    }

    const metadata = metadatas[index] ?? {};
    const title = toStringValue(metadata?.title) ?? 'Untitled document';
    const page = toStringValue(metadata?.page);
    const source = toStringValue(metadata?.source);
    const rawDistance = distances[index];
    const distance = typeof rawDistance === 'number' ? rawDistance : undefined;
    const candidate = {
      citationId: '',
      title,
      page,
      source,
      distance,
      content,
    };
    const key = sourceKey(candidate);

    if (seen.has(key)) {
      return;
    }

    seen.add(key);
    sources.push({
      ...candidate,
      citationId: `S${sources.length + 1}`,
    });
  });

  return sources;
}

export function formatRagSources(data: RetrievedDocumentSet) {
  const sources = normalizeRetrievedSources(data);

  if (sources.length === 0) {
    return 'No relevant sources were retrieved.';
  }

  return sources
    .map((source) => {
      const parts = [
        `[${source.citationId}]`,
        `Title: ${source.title}`,
        source.page ? `Page: ${source.page}` : undefined,
        source.source ? `Source: ${source.source}` : undefined,
        typeof source.distance === 'number'
          ? `Retrieval distance: ${source.distance.toFixed(4)}`
          : undefined,
        `Excerpt: ${source.content}`,
      ].filter(Boolean);

      return parts.join('\n');
    })
    .join('\n\n');
}
