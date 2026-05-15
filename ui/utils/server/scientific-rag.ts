export type ChromaMetadata = {
  citationKey?: string;
  chunk?: number;
  page?: number;
  section?: string;
  source?: string;
  title?: string;
};

export type ChromaQueryResults = {
  documents?: Array<Array<string | null>> | null;
  distances?: Array<Array<number | null>> | null;
  metadatas?: Array<Array<ChromaMetadata | null>> | null;
};

export type SemanticScholarAuthor = {
  name?: string;
};

export type SemanticScholarPaper = {
  abstract?: string | null;
  authors?: SemanticScholarAuthor[];
  citationCount?: number | null;
  externalIds?: Record<string, string | undefined> | null;
  isOpenAccess?: boolean;
  openAccessPdf?: { url?: string | null } | null;
  paperId?: string;
  title?: string | null;
  url?: string | null;
  venue?: string | null;
  year?: number | null;
};

export type NormalizedResearchPaper = {
  abstract: string;
  authors: string;
  citationCount?: number;
  citationKey: string;
  identifier?: string;
  isOpenAccess: boolean;
  title: string;
  url?: string;
  venue?: string;
  year?: number;
};

export const SCIENTIFIC_TEXT_SEPARATORS = [
  '\nAbstract',
  '\nIntroduction',
  '\nBackground',
  '\nMethods',
  '\nMethodology',
  '\nMaterials and Methods',
  '\nResults',
  '\nDiscussion',
  '\nConclusion',
  '\nReferences',
  '\n\n',
  '\n',
  '. ',
  ' ',
  '',
];

const SCIENTIFIC_SECTIONS = [
  'abstract',
  'introduction',
  'background',
  'methods',
  'methodology',
  'materials and methods',
  'results',
  'discussion',
  'conclusion',
  'references',
];

export function clampResultLimit(value: unknown, fallback = 4, max = 8) {
  const parsed = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(Math.max(Math.floor(parsed), 1), max);
}

export function detectScientificSection(text: string) {
  const normalized = text.toLowerCase();
  const section = SCIENTIFIC_SECTIONS.find((name) => normalized.includes(name));

  return section ?? 'body';
}

export function sanitizeCitationPart(value: unknown, fallback: string) {
  const raw =
    typeof value === 'string' && value.trim().length > 0 ? value : fallback;

  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || fallback
  );
}

export function createCitationKey(metadata: ChromaMetadata, index: number) {
  if (metadata.citationKey) {
    return metadata.citationKey;
  }

  const title = sanitizeCitationPart(
    metadata.title ?? metadata.source,
    `source-${index + 1}`,
  );
  const page = metadata.page ? `p${metadata.page}` : 'p-unknown';
  const chunk =
    typeof metadata.chunk === 'number'
      ? `c${metadata.chunk + 1}`
      : `c${index + 1}`;

  return `${title}:${page}:${chunk}`;
}

export function buildScientificMetadata(
  document: {
    metadata?: {
      loc?: { pageNumber?: number };
      pdf?: { info?: { Title?: string } };
      source?: string;
    };
    pageContent: string;
  },
  index: number,
  fallbackTitle: string,
): ChromaMetadata {
  const titleFromMetadata = document.metadata?.pdf?.info?.Title;
  const title =
    titleFromMetadata && titleFromMetadata.trim().length > 0
      ? titleFromMetadata
      : fallbackTitle;
  const metadata = {
    chunk: index,
    page: document.metadata?.loc?.pageNumber,
    section: detectScientificSection(document.pageContent),
    source: document.metadata?.source,
    title,
  };

  return {
    ...metadata,
    citationKey: createCitationKey(metadata, index),
  };
}

export function formatChromaResults(results: ChromaQueryResults) {
  const documents = results.documents?.[0] ?? [];
  const metadatas = results.metadatas?.[0] ?? [];
  const distances = results.distances?.[0] ?? [];

  return documents
    .map((content, index) => {
      if (!content || content.trim().length === 0) {
        return '';
      }

      const metadata = metadatas[index] ?? {};
      const citationKey = createCitationKey(metadata, index);
      const distance = distances[index];
      const score =
        typeof distance === 'number'
          ? `, Distance: ${distance.toFixed(4)}`
          : '';

      return [
        `Local Source ${index + 1} [${citationKey}]`,
        `Title: ${metadata.title ?? 'Unknown'}`,
        `Page: ${metadata.page ?? 'Unknown'}`,
        `Section: ${metadata.section ?? 'body'}${score}`,
        `Content: ${content}`,
      ].join('\n');
    })
    .filter(Boolean)
    .join('\n\n');
}

export function buildSemanticScholarSearchUrl(query: string, limit: number) {
  const url = new URL('https://api.semanticscholar.org/graph/v1/paper/search');

  url.searchParams.set('query', query);
  url.searchParams.set('limit', String(clampResultLimit(limit)));
  url.searchParams.set(
    'fields',
    [
      'title',
      'abstract',
      'year',
      'authors',
      'url',
      'venue',
      'citationCount',
      'externalIds',
      'isOpenAccess',
      'openAccessPdf',
    ].join(','),
  );

  return url;
}

export function normalizeSemanticScholarPaper(
  paper: SemanticScholarPaper,
  index: number,
): NormalizedResearchPaper {
  const title = paper.title?.trim() || `Untitled paper ${index + 1}`;
  const externalIds = paper.externalIds ?? {};
  const identifier =
    externalIds.DOI ?? externalIds.ArXiv ?? externalIds.PubMed ?? paper.paperId;
  const citationKey = `paper:${sanitizeCitationPart(
    identifier ?? title,
    `paper-${index + 1}`,
  )}`;
  const authors =
    paper.authors
      ?.map((author) => author.name)
      .filter((name): name is string => Boolean(name))
      .slice(0, 4)
      .join(', ') || 'Unknown authors';

  return {
    abstract: paper.abstract?.trim() || 'No abstract available.',
    authors,
    citationCount: paper.citationCount ?? undefined,
    citationKey,
    identifier,
    isOpenAccess: Boolean(paper.isOpenAccess || paper.openAccessPdf?.url),
    title,
    url: paper.openAccessPdf?.url ?? paper.url ?? undefined,
    venue: paper.venue ?? undefined,
    year: paper.year ?? undefined,
  };
}

export function formatResearchPapers(papers: NormalizedResearchPaper[]) {
  return papers
    .map((paper, index) =>
      [
        `Research Source ${index + 1} [${paper.citationKey}]`,
        `Title: ${paper.title}`,
        `Authors: ${paper.authors}`,
        `Year: ${paper.year ?? 'Unknown'}`,
        `Venue: ${paper.venue ?? 'Unknown'}`,
        `Citations: ${paper.citationCount ?? 'Unknown'}`,
        `Open Access: ${paper.isOpenAccess ? 'yes' : 'unknown/no'}`,
        paper.url ? `URL: ${paper.url}` : undefined,
        `Abstract: ${paper.abstract}`,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n\n');
}
