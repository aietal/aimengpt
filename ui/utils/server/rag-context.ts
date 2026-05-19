type RagMetadata = {
  title?: string;
  page?: number | string;
  source?: string;
};

type ChromaQueryResult = {
  documents?: Array<Array<string | null | undefined>>;
  metadatas?: Array<Array<RagMetadata | null | undefined>>;
  distances?: Array<Array<number | null | undefined>> | null;
};

export type PreparedRagContext = {
  context: string;
  sourceCount: number;
  omittedSourceCount: number;
};

export const DEFAULT_RAG_RETRIEVAL_RESULTS = 8;
export const DEFAULT_RAG_CONTEXT_CHAR_LIMIT = 12000;
export const MAX_RAG_CONTEXT_CHAR_LIMIT = 50000;

const normalizeWhitespace = (value: string) =>
  value.replace(/\s+/g, ' ').trim();

const normalizeForDedupe = (value: string) =>
  normalizeWhitespace(value).toLowerCase();

const truncateAtWordBoundary = (value: string, maxLength: number) => {
  if (value.length <= maxLength) {
    return value;
  }

  const suffix = '...';
  const sliced = value.slice(0, Math.max(0, maxLength - suffix.length));
  const lastSpace = sliced.lastIndexOf(' ');

  if (lastSpace < 80) {
    return `${sliced.trim()}${suffix}`;
  }

  return `${sliced.slice(0, lastSpace).trim()}${suffix}`;
};

export const parsePositiveInteger = (
  value: unknown,
  fallback: number,
  max: number,
) => {
  const parsed = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(parsed) || parsed < 1) {
    return fallback;
  }

  return Math.min(Math.floor(parsed), max);
};

export const parseRagContextCharLimit = (value: unknown) =>
  parsePositiveInteger(
    value,
    DEFAULT_RAG_CONTEXT_CHAR_LIMIT,
    MAX_RAG_CONTEXT_CHAR_LIMIT,
  );

export const formatRagSource = (
  document: string,
  metadata: RagMetadata | null | undefined,
  index: number,
  distance?: number | null,
) => {
  const title = normalizeWhitespace(
    metadata?.title || metadata?.source || 'Untitled source',
  );
  const page = metadata?.page == null ? 'unknown' : String(metadata.page);
  const content = normalizeWhitespace(document);
  const distanceLabel =
    typeof distance === 'number' && Number.isFinite(distance)
      ? `, Distance: ${distance.toFixed(4)}`
      : '';

  return `Source ${index}) Title: ${title}, Page: ${page}${distanceLabel}, Content: ${content}\n`;
};

export const prepareRagContext = (
  result: ChromaQueryResult,
  maxCharacters = DEFAULT_RAG_CONTEXT_CHAR_LIMIT,
): PreparedRagContext => {
  const documents = result.documents?.[0] ?? [];
  const metadatas = result.metadatas?.[0] ?? [];
  const distances = result.distances?.[0] ?? [];
  const seen = new Set<string>();
  const sources: string[] = [];
  let usedCharacters = 0;
  let omittedSourceCount = 0;

  documents.forEach((document, resultIndex) => {
    if (!document) {
      return;
    }

    const normalizedDocument = normalizeForDedupe(document);

    if (!normalizedDocument || seen.has(normalizedDocument)) {
      omittedSourceCount += 1;
      return;
    }

    seen.add(normalizedDocument);

    const remainingCharacters = maxCharacters - usedCharacters;

    if (remainingCharacters <= 0) {
      omittedSourceCount += 1;
      return;
    }

    const formatted = formatRagSource(
      document,
      metadatas[resultIndex],
      sources.length + 1,
      distances[resultIndex],
    );

    if (formatted.length > remainingCharacters) {
      const metadata = metadatas[resultIndex];
      const title = normalizeWhitespace(
        metadata?.title || metadata?.source || 'Untitled source',
      );
      const page = metadata?.page == null ? 'unknown' : String(metadata.page);
      const prefix = `Source ${
        sources.length + 1
      }) Title: ${title}, Page: ${page}, Content: `;
      const contentBudget = remainingCharacters - prefix.length - 1;

      if (contentBudget > 120) {
        const truncated = `${prefix}${truncateAtWordBoundary(
          normalizeWhitespace(document),
          contentBudget,
        )}\n`;
        sources.push(truncated);
        usedCharacters += truncated.length;
      } else {
        omittedSourceCount += 1;
      }

      return;
    }

    sources.push(formatted);
    usedCharacters += formatted.length;
  });

  if (sources.length === 0) {
    return {
      context:
        'No matching uploaded-document context was found for this question.',
      sourceCount: 0,
      omittedSourceCount,
    };
  }

  return {
    context: sources.join(''),
    sourceCount: sources.length,
    omittedSourceCount,
  };
};
