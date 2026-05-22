type MetadataValue = string | number | boolean;

export type ScientificMetadata = Record<string, MetadataValue>;

export interface ScientificDocumentChunk {
  pageContent: string;
  metadata?: {
    source?: string;
    pdf?: {
      info?: {
        Title?: string;
      };
    };
    loc?: {
      pageNumber?: number;
    };
    title?: string;
    page?: number;
    chunk?: number;
    section?: string;
    semanticScholarId?: string;
    semanticScholarUrl?: string;
    doi?: string;
    url?: string;
  };
}

export type ScientificChunkMetadata = ScientificMetadata;

export interface ScientificRetrievedSource {
  citationKey: string;
  title: string;
  page: number;
  section: string;
  content: string;
  distance?: number;
  sourceType?: string;
  semanticScholarId?: string;
  semanticScholarUrl?: string;
  doi?: string;
  url?: string;
}

interface ChromaQueryResults {
  documents?: Array<Array<string | null> | null> | null;
  metadatas?: Array<Array<ScientificMetadata | null> | null> | null;
  distances?: Array<Array<number | null> | null> | null;
}

const SCIENTIFIC_SECTION_PATTERNS: Array<[string, RegExp]> = [
  ['abstract', /^\s*(abstract|summary)\b[:.\-\s]*/i],
  ['introduction', /^\s*(introduction|background)\b[:.\-\s]*/i],
  ['methods', /^\s*(methods?|materials and methods|methodology|experimental setup)\b[:.\-\s]*/i],
  ['results', /^\s*(results?|findings)\b[:.\-\s]*/i],
  ['discussion', /^\s*(discussion|analysis)\b[:.\-\s]*/i],
  ['conclusion', /^\s*(conclusions?|future work)\b[:.\-\s]*/i],
  ['references', /^\s*(references|bibliography|works cited)\b[:.\-\s]*/i],
];

export const SCIENTIFIC_TEXT_SEPARATORS = [
  '\nAbstract',
  '\nABSTRACT',
  '\nIntroduction',
  '\nINTRODUCTION',
  '\nMethods',
  '\nMaterials and Methods',
  '\nMethodology',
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

function metadataValueToString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  return undefined;
}

export function slugifyCitationPart(value: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return slug.length > 0 ? slug.slice(0, 80) : 'source';
}

export function normalizeTitle(document: ScientificDocumentChunk): string {
  const metadataTitle = document.metadata?.title;
  const pdfTitle = document.metadata?.pdf?.info?.Title;
  const source = document.metadata?.source;

  return (
    metadataValueToString(metadataTitle) ??
    metadataValueToString(pdfTitle) ??
    metadataValueToString(source)?.split(/[\\/]/).pop() ??
    'Untitled scientific source'
  );
}

export function detectScientificSection(text: string, fallback = 'body'): string {
  const firstLine = text.split('\n').find((line) => line.trim().length > 0) ?? '';

  for (const [section, pattern] of SCIENTIFIC_SECTION_PATTERNS) {
    if (pattern.test(firstLine)) {
      return section;
    }
  }

  return fallback;
}

export function createCitationKey(title: string, page: number, chunk: number): string {
  return `${slugifyCitationPart(title)}:p${Math.max(page, 1)}:c${Math.max(chunk, 1)}`;
}

export function buildScientificChunkMetadata(
  document: ScientificDocumentChunk,
  chunkIndex: number,
): ScientificChunkMetadata {
  const metadata = document.metadata ?? {};
  const title = normalizeTitle(document);
  const page = Number(metadata.page ?? metadata.loc?.pageNumber ?? 1);
  const chunk = Number(metadata.chunk ?? chunkIndex + 1);
  const semanticScholarId = metadataValueToString(metadata.semanticScholarId);
  const semanticScholarUrl = metadataValueToString(metadata.semanticScholarUrl);
  const doi = metadataValueToString(metadata.doi);
  const url = metadataValueToString(metadata.url);
  const source = metadataValueToString(metadata.source) ?? semanticScholarUrl ?? url ?? title;
  const sourceType = semanticScholarId || semanticScholarUrl ? 'semantic_scholar' : 'upload';
  const section =
    metadataValueToString(metadata.section) ?? detectScientificSection(document.pageContent);

  return {
    title,
    page: Number.isFinite(page) && page > 0 ? page : 1,
    source,
    sourceType,
    section,
    chunk: Number.isFinite(chunk) && chunk > 0 ? chunk : chunkIndex + 1,
    citationKey: createCitationKey(title, page, chunk),
    ...(semanticScholarId ? { semanticScholarId } : {}),
    ...(semanticScholarUrl ? { semanticScholarUrl } : {}),
    ...(doi ? { doi } : {}),
    ...(url ? { url } : {}),
  };
}

export function formatRetrievedScientificSources(results: ChromaQueryResults): ScientificRetrievedSource[] {
  const documents = results.documents?.[0] ?? [];
  const metadatas = results.metadatas?.[0] ?? [];
  const distances = results.distances?.[0] ?? [];

  return documents.flatMap((content, index) => {
    if (!content) {
      return [];
    }

    const metadata = metadatas[index] ?? {};
    const title = metadataValueToString(metadata.title) ?? 'Untitled scientific source';
    const page = Number(metadata.page ?? 1);
    const chunk = Number(metadata.chunk ?? index + 1);
    const citationKey =
      metadataValueToString(metadata.citationKey) ??
      createCitationKey(title, Number.isFinite(page) ? page : 1, Number.isFinite(chunk) ? chunk : index + 1);
    const distance = distances[index];

    return [
      {
        citationKey,
        title,
        page: Number.isFinite(page) && page > 0 ? page : 1,
        section: metadataValueToString(metadata.section) ?? 'body',
        content,
        ...(typeof distance === 'number' ? { distance } : {}),
        ...(metadataValueToString(metadata.sourceType)
          ? { sourceType: metadataValueToString(metadata.sourceType) }
          : {}),
        ...(metadataValueToString(metadata.semanticScholarId)
          ? { semanticScholarId: metadataValueToString(metadata.semanticScholarId) }
          : {}),
        ...(metadataValueToString(metadata.semanticScholarUrl)
          ? { semanticScholarUrl: metadataValueToString(metadata.semanticScholarUrl) }
          : {}),
        ...(metadataValueToString(metadata.doi) ? { doi: metadataValueToString(metadata.doi) } : {}),
        ...(metadataValueToString(metadata.url) ? { url: metadataValueToString(metadata.url) } : {}),
      },
    ];
  });
}

export function formatSourcesForPrompt(sources: ScientificRetrievedSource[]): string {
  if (sources.length === 0) {
    return 'No matching sources were retrieved.';
  }

  return sources
    .map((source, index) => {
      const distance =
        typeof source.distance === 'number' ? `, distance: ${source.distance.toFixed(4)}` : '';
      const external =
        source.doi || source.semanticScholarId || source.semanticScholarUrl || source.url
          ? `, external: ${source.doi ?? source.semanticScholarId ?? source.semanticScholarUrl ?? source.url}`
          : '';

      return [
        `Source ${index + 1} [${source.citationKey}]`,
        `Title: ${source.title}`,
        `Page: ${source.page}`,
        `Section: ${source.section}${distance}${external}`,
        `Content: ${source.content}`,
      ].join('\n');
    })
    .join('\n\n');
}
