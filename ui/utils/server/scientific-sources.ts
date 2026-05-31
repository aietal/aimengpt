export type ScientificSourceType =
  | 'uploaded_document'
  | 'semantic_scholar_reference';

export type ScientificSourceMetadata = {
  sourceType: ScientificSourceType;
  citationKey: string;
  title: string;
  section?: string;
  page?: number;
  chunkIndex?: number;
  source?: string;
  paperId?: string;
  authors?: string;
  year?: number;
  venue?: string;
  doi?: string;
  url?: string;
};

export type SemanticScholarReference = {
  paperId?: unknown;
  title?: unknown;
  abstract?: unknown;
  tldr?: unknown;
  authors?: unknown;
  year?: unknown;
  venue?: unknown;
  doi?: unknown;
  url?: unknown;
  externalIds?: unknown;
};

export type ScientificSourceEntry = {
  id: string;
  metadata: ScientificSourceMetadata;
  document: string;
};

export type RetrievedScientificSource = ScientificSourceMetadata & {
  distance?: number;
  excerpt: string;
};

export const SCIENTIFIC_TEXT_SEPARATORS = [
  '\nAbstract',
  '\nIntroduction',
  '\nBackground',
  '\nMethods',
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

const SECTION_PATTERNS: Array<[string, RegExp]> = [
  ['abstract', /\babstract\b/i],
  ['introduction', /\bintroduction\b/i],
  ['methods', /\b(methods?|methodology|materials and methods)\b/i],
  ['results', /\bresults?\b/i],
  ['discussion', /\bdiscussion\b/i],
  ['conclusion', /\bconclusions?\b/i],
  ['references', /\breferences?\b/i],
];

export function detectScientificSection(text: string): string {
  const headingWindow = normaliseWhitespace(text).slice(0, 240);
  const match = SECTION_PATTERNS.find(([, pattern]) =>
    pattern.test(headingWindow),
  );

  return match?.[0] ?? 'body';
}

export function parseBoundedInteger(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
      ? Number.parseInt(value, 10)
      : NaN;

  if (!Number.isFinite(parsed)) return fallback;

  return Math.min(max, Math.max(min, Math.trunc(parsed)));
}

export function parseSemanticScholarReferences(
  raw: unknown,
): SemanticScholarReference[] {
  if (raw == null) return [];

  const flattened = Array.isArray(raw) ? raw : [raw];

  return flattened.flatMap((value) => {
    const parsed = parseReferenceValue(value);

    if (Array.isArray(parsed)) return parsed;
    if (isRecord(parsed) && Array.isArray(parsed.references)) {
      return parsed.references;
    }
    if (isRecord(parsed) && Array.isArray(parsed.savedReferences)) {
      return parsed.savedReferences;
    }
    if (isRecord(parsed) && Array.isArray(parsed.papers)) {
      return parsed.papers;
    }
    if (isRecord(parsed)) return [parsed];

    return [];
  });
}

export function buildSemanticScholarEntries(
  references: SemanticScholarReference[],
  makeId: () => string,
): ScientificSourceEntry[] {
  return references
    .map((reference) => buildSemanticScholarEntry(reference, makeId()))
    .filter((entry): entry is ScientificSourceEntry => entry !== null);
}

export function buildUploadedDocumentEntry(
  document: {
    metadata?: Record<string, any>;
    pageContent?: string;
  },
  chunkIndex: number,
  id: string,
): ScientificSourceEntry {
  const source = stringValue(document.metadata?.source);
  const fallbackTitle = source ? basename(source) : 'Uploaded document';
  const titleFromMetadata = stringValue(document.metadata?.pdf?.info?.Title);
  const title = titleFromMetadata || fallbackTitle;
  const page = numberValue(document.metadata?.loc?.pageNumber) ?? 1;
  const section = detectScientificSection(document.pageContent ?? '');
  const citationKey = buildUploadedDocumentCitationKey(title, page, chunkIndex);

  return {
    id,
    document: document.pageContent ?? '',
    metadata: {
      sourceType: 'uploaded_document',
      citationKey,
      title,
      page,
      chunkIndex,
      source,
      section,
    },
  };
}

export function formatRetrievedScientificSources(results: any): {
  context: string;
  sources: RetrievedScientificSource[];
} {
  const documents = firstResultRow<string>(results?.documents);
  const metadatas = firstResultRow<ScientificSourceMetadata>(
    results?.metadatas,
  );
  const distances = firstResultRow<number>(results?.distances);
  const seen = new Set<string>();
  const sources: RetrievedScientificSource[] = [];

  for (let index = 0; index < documents.length; index += 1) {
    const document = normaliseWhitespace(documents[index] ?? '');
    if (!document) continue;

    const metadata = normaliseMetadata(metadatas[index]);
    const key = metadata.citationKey || `source-${index + 1}`;
    const dedupeKey = `${key}:${document.slice(0, 120)}`;

    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    sources.push({
      ...metadata,
      citationKey: key,
      distance: numberValue(distances[index]),
      excerpt: document.slice(0, 1200),
    });
  }

  return {
    sources,
    context: sources.map(formatSourceForPrompt).join('\n\n'),
  };
}

function buildSemanticScholarEntry(
  reference: SemanticScholarReference,
  id: string,
): ScientificSourceEntry | null {
  const title = stringValue(reference.title);
  const abstract = stringValue(reference.abstract);
  const tldr = extractTldr(reference.tldr);
  const paperId = stringValue(reference.paperId);

  if (!title && !abstract && !tldr) return null;

  const authors = formatAuthors(reference.authors);
  const year = numberValue(reference.year);
  const venue = stringValue(reference.venue);
  const doi = extractDoi(reference);
  const url = stringValue(reference.url);
  const citationKey = buildReferenceCitationKey(paperId || title, year);
  const document = [
    title ? `Title: ${title}` : '',
    authors ? `Authors: ${authors}` : '',
    year ? `Year: ${year}` : '',
    venue ? `Venue: ${venue}` : '',
    doi ? `DOI: ${doi}` : '',
    url ? `URL: ${url}` : '',
    tldr ? `TLDR: ${tldr}` : '',
    abstract ? `Abstract: ${abstract}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    id,
    document,
    metadata: {
      sourceType: 'semantic_scholar_reference',
      citationKey,
      title: title || paperId || 'Semantic Scholar reference',
      paperId,
      authors,
      year,
      venue,
      doi,
      url,
      section: 'reference',
    },
  };
}

function formatSourceForPrompt(source: RetrievedScientificSource): string {
  const details = [
    `Citation: [${source.citationKey}]`,
    `Type: ${
      source.sourceType === 'semantic_scholar_reference'
        ? 'Semantic Scholar reference'
        : 'Uploaded document'
    }`,
    `Title: ${source.title}`,
    source.authors ? `Authors: ${source.authors}` : '',
    source.year ? `Year: ${source.year}` : '',
    source.venue ? `Venue: ${source.venue}` : '',
    source.doi ? `DOI: ${source.doi}` : '',
    source.url ? `URL: ${source.url}` : '',
    source.page ? `Page: ${source.page}` : '',
    source.section ? `Section: ${source.section}` : '',
    typeof source.distance === 'number'
      ? `Retrieval distance: ${source.distance.toFixed(4)}`
      : '',
    `Excerpt: ${source.excerpt}`,
  ].filter(Boolean);

  return details.join('\n');
}

function parseReferenceValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function buildUploadedDocumentCitationKey(
  title: string,
  page: number,
  chunkIndex: number,
): string {
  return `doc:${slugify(title)}:p${page}:c${chunkIndex + 1}`;
}

function buildReferenceCitationKey(seed: string, year?: number): string {
  const suffix = year ? `:${year}` : '';

  return `scholar:${slugify(seed || 'reference')}${suffix}`;
}

function normaliseMetadata(metadata: any): ScientificSourceMetadata {
  return {
    sourceType:
      metadata?.sourceType === 'semantic_scholar_reference'
        ? 'semantic_scholar_reference'
        : 'uploaded_document',
    citationKey: stringValue(metadata?.citationKey),
    title: stringValue(metadata?.title) || 'Untitled source',
    section: stringValue(metadata?.section),
    page: numberValue(metadata?.page),
    chunkIndex: numberValue(metadata?.chunkIndex),
    source: stringValue(metadata?.source),
    paperId: stringValue(metadata?.paperId),
    authors: stringValue(metadata?.authors),
    year: numberValue(metadata?.year),
    venue: stringValue(metadata?.venue),
    doi: stringValue(metadata?.doi),
    url: stringValue(metadata?.url),
  };
}

function firstResultRow<T>(value: unknown): T[] {
  if (!Array.isArray(value)) return [];
  if (Array.isArray(value[0])) return value[0] as T[];

  return value as T[];
}

function extractTldr(raw: unknown): string {
  if (typeof raw === 'string') return raw;
  if (isRecord(raw)) return stringValue(raw.text);

  return '';
}

function extractDoi(reference: SemanticScholarReference): string {
  const doi = stringValue(reference.doi);
  if (doi) return doi;

  if (isRecord(reference.externalIds)) {
    return stringValue(reference.externalIds.DOI);
  }

  return '';
}

function formatAuthors(raw: unknown): string {
  if (!Array.isArray(raw)) return '';

  return raw
    .map((author) =>
      typeof author === 'string'
        ? author
        : isRecord(author)
        ? stringValue(author.name)
        : '',
    )
    .filter(Boolean)
    .slice(0, 12)
    .join(', ');
}

function basename(value: string): string {
  return value.split(/[\\/]/).pop() || value;
}

function slugify(value: string): string {
  const slug = normaliseWhitespace(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

  return slug || 'source';
}

function normaliseWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function numberValue(value: unknown): number | undefined {
  const parsed =
    typeof value === 'number' ? value : Number.parseInt(String(value), 10);

  return Number.isFinite(parsed) ? parsed : undefined;
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null;
}
