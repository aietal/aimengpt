type ChromaQueryResults = {
  documents?: (string | null)[][];
  metadatas?: (Record<string, unknown> | null)[][];
  distances?: (number | null)[][];
};

export type ScientificDocumentMetadata = {
  title: string;
  page?: number | string;
  source?: string;
  sourceType: 'uploaded_pdf' | 'semantic_scholar' | 'unknown';
  citationKey: string;
  chunkIndex: number;
  doi?: string;
  authors?: string;
  year?: string;
  semanticScholarId?: string;
};

const DOI_PATTERN = /\b10\.\d{4,9}\/[-._;()/:A-Z0-9]+\b/i;
const YEAR_PATTERN = /\b(19|20)\d{2}\b/;

export const normalizeWhitespace = (value: string) =>
  value.replace(/\s+/g, ' ').trim();

export const extractScientificMetadata = (
  content: string,
  rawMetadata: Record<string, any>,
  fallbackTitle: string,
  chunkIndex: number,
): ScientificDocumentMetadata => {
  const pdfInfo = rawMetadata?.pdf?.info ?? {};
  const title =
    normalizeWhitespace(String(pdfInfo.Title || rawMetadata.title || fallbackTitle)) ||
    'Untitled document';
  const doi = normalizeWhitespace(String(pdfInfo.DOI || content.match(DOI_PATTERN)?.[0] || ''));
  const year = normalizeWhitespace(String(pdfInfo.CreationDate || content.match(YEAR_PATTERN)?.[0] || ''));
  const authors = normalizeWhitespace(String(pdfInfo.Author || rawMetadata.authors || ''));
  const source = String(rawMetadata.source || '');
  const sourceType = rawMetadata.semanticScholarId ? 'semantic_scholar' : source ? 'uploaded_pdf' : 'unknown';
  const page = rawMetadata?.loc?.pageNumber;

  return {
    title,
    page,
    source,
    sourceType,
    citationKey: `S${chunkIndex + 1}`,
    chunkIndex,
    ...(doi ? { doi } : {}),
    ...(authors ? { authors } : {}),
    ...(year ? { year } : {}),
    ...(rawMetadata.semanticScholarId
      ? { semanticScholarId: String(rawMetadata.semanticScholarId) }
      : {}),
  };
};

export const formatRetrievedDocuments = (results: ChromaQueryResults): string => {
  const documents = results.documents?.[0] ?? [];
  const metadatas = results.metadatas?.[0] ?? [];
  const distances = results.distances?.[0] ?? [];

  return documents
    .map((content, index) => {
      if (!content) {
        return '';
      }

      const metadata = metadatas[index] ?? {};
      const citationKey = String(metadata.citationKey || `S${index + 1}`);
      const title = String(metadata.title || 'Untitled document');
      const page = metadata.page ? `, page ${metadata.page}` : '';
      const doi = metadata.doi ? `, DOI ${metadata.doi}` : '';
      const year = metadata.year ? `, ${metadata.year}` : '';
      const distance =
        typeof distances[index] === 'number'
          ? `, retrieval distance ${distances[index]?.toFixed(4)}`
          : '';

      return `[${citationKey}] ${title}${year}${page}${doi}${distance}\n${normalizeWhitespace(
        content,
      )}\n`;
    })
    .filter(Boolean)
    .join('\n');
};
