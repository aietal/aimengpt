export type ScientificDocument = {
  pageContent: string;
  metadata: {
    loc?: {
      pageNumber?: number;
    };
    pdf?: {
      info?: {
        Title?: string;
      };
    };
    source?: string;
    [key: string]: unknown;
  };
};

export type ScientificChunkMetadata = {
  title: string;
  page: number | string;
  source: string;
  section: string;
  chunkIndex: number;
  pageChunkIndex: number;
  citationKey: string;
};

export type RetrievedScientificDocument = {
  content: string;
  metadata: Partial<ScientificChunkMetadata>;
  distance?: number;
  index: number;
};

const SECTION_PATTERNS: Array<[string, RegExp]> = [
  ['abstract', /^\s*(?:abstract|summary)\b/im],
  ['introduction', /^\s*(?:\d+\.?\s*)?introduction\b/im],
  ['background', /^\s*(?:\d+\.?\s*)?background\b/im],
  ['methods', /^\s*(?:\d+\.?\s*)?(?:methods|methodology|materials and methods|experimental setup)\b/im],
  ['results', /^\s*(?:\d+\.?\s*)?(?:results|evaluation|experiments?)\b/im],
  ['discussion', /^\s*(?:\d+\.?\s*)?discussion\b/im],
  ['limitations', /^\s*(?:\d+\.?\s*)?limitations?\b/im],
  ['conclusion', /^\s*(?:\d+\.?\s*)?(?:conclusion|conclusions|future work)\b/im],
  ['references', /^\s*(?:references|bibliography)\b/im],
];

export const SCIENTIFIC_TEXT_SEPARATORS = [
  '\nAbstract',
  '\nABSTRACT',
  '\nIntroduction',
  '\nINTRODUCTION',
  '\nBackground',
  '\nMethods',
  '\nMETHODS',
  '\nMaterials and Methods',
  '\nResults',
  '\nRESULTS',
  '\nDiscussion',
  '\nDISCUSSION',
  '\nConclusion',
  '\nCONCLUSION',
  '\nReferences',
  '\n\n',
  '\n',
  '. ',
  ' ',
  '',
];

export function detectScientificSection(content: string): string {
  for (const [section, pattern] of SECTION_PATTERNS) {
    if (pattern.test(content)) {
      return section;
    }
  }

  return 'body';
}

export function normalizeTitle(title: string): string {
  return title
    .trim()
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 140);
}

export function citationSlug(title: string): string {
  const slug = normalizeTitle(title)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  return slug || 'document';
}

export function buildCitationKey(
  title: string,
  page: number | string,
  pageChunkIndex: number,
): string {
  return `${citationSlug(title)}:p${page}:c${pageChunkIndex + 1}`;
}

export function buildScientificMetadata(
  document: ScientificDocument,
  fallbackTitle: string,
  chunkIndex: number,
  pageChunkIndex: number,
): ScientificChunkMetadata {
  const titleFromMetadata = document.metadata.pdf?.info?.Title;
  const title = normalizeTitle(
    titleFromMetadata && titleFromMetadata.trim().length > 0
      ? titleFromMetadata
      : fallbackTitle,
  );
  const page = document.metadata.loc?.pageNumber ?? 'unknown';

  return {
    title,
    page,
    source: document.metadata.source ?? fallbackTitle,
    section: detectScientificSection(document.pageContent),
    chunkIndex,
    pageChunkIndex,
    citationKey: buildCitationKey(title, page, pageChunkIndex),
  };
}

export function clampRetrievedDocumentCount(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 6;
  }

  return Math.min(12, Math.max(1, Math.trunc(value)));
}

export function formatRetrievedDocument({
  content,
  metadata,
  distance,
  index,
}: RetrievedScientificDocument): string {
  const citationKey =
    metadata.citationKey ??
    buildCitationKey(metadata.title ?? `source-${index + 1}`, metadata.page ?? 'unknown', index);
  const title = metadata.title ?? `Source ${index + 1}`;
  const page = metadata.page ?? 'unknown';
  const section = metadata.section ?? 'body';
  const distanceText = typeof distance === 'number' ? `, distance ${distance.toFixed(4)}` : '';

  return [
    `[${citationKey}] ${title}, page ${page}, section ${section}${distanceText}`,
    content.trim(),
  ].join('\n');
}
