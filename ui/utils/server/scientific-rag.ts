export type ScientificSourceType = 'upload' | 'semantic-scholar';

export interface ScientificReference {
  paperId?: string;
  title?: string;
  abstract?: string;
  authors?: Array<string | { name?: string }>;
  year?: number | string;
  venue?: string;
  url?: string;
}

export interface RagMetadataInput {
  title?: string;
  page?: number | string;
  source?: string;
  sourceType?: ScientificSourceType;
  section?: string;
  chunkIndex?: number;
  paperId?: string;
  url?: string;
  year?: number | string;
}

export interface RetrievedDocuments {
  documents?: string[][];
  metadatas?: Array<Array<Record<string, unknown>>>;
  distances?: number[][];
}

const SECTION_PATTERNS: Array<[string, RegExp]> = [
  ['materials-and-methods', /\bmaterials?\s+(and|&)\s+methods?\b/i],
  ['abstract', /\babstract\b/i],
  ['introduction', /\bintroduction\b/i],
  ['background', /\bbackground\b/i],
  ['methods', /\b(methods?|methodology)\b/i],
  ['results', /\bresults?\b/i],
  ['discussion', /\bdiscussion\b/i],
  ['conclusion', /\bconclusions?\b/i],
  ['limitations', /\blimitations?\b/i],
  ['references', /\breferences?\b/i],
];

export const SCIENTIFIC_TEXT_SEPARATORS = [
  '\nAbstract',
  '\nIntroduction',
  '\nBackground',
  '\nMaterials and Methods',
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

export function detectScientificSection(text = ''): string {
  const firstLines = text.split('\n').slice(0, 6).join(' ');
  const sample = firstLines || text.slice(0, 400);

  for (const [section, pattern] of SECTION_PATTERNS) {
    if (pattern.test(sample)) {
      return section;
    }
  }

  return 'body';
}

export function normalizeCitationPart(value: unknown, fallback = 'source'): string {
  const normalized = String(value || fallback)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);

  return normalized || fallback;
}

export function buildCitationKey(input: RagMetadataInput): string {
  const source = input.sourceType === 'semantic-scholar' ? 'scholar' : 'doc';
  const title = normalizeCitationPart(input.paperId || input.title || input.source, 'source');
  const page = input.page == null || input.page === '' ? 'ref' : `p${input.page}`;
  const chunk = Number.isInteger(input.chunkIndex) ? `c${input.chunkIndex}` : 'c0';

  return `${source}:${title}:${page}:${chunk}`;
}

export function buildRagMetadata(input: RagMetadataInput): Record<string, string | number> {
  const metadata: Record<string, string | number> = {
    title: String(input.title || 'Untitled source'),
    page: input.page == null || input.page === '' ? 'ref' : input.page,
    source: String(input.source || input.paperId || input.url || 'unknown'),
    sourceType: input.sourceType || 'upload',
    section: input.section || 'body',
    chunk: input.chunkIndex || 0,
  };

  const citationKey = buildCitationKey({ ...input, ...metadata });
  metadata.citationKey = citationKey;

  if (input.paperId) metadata.paperId = input.paperId;
  if (input.url) metadata.url = input.url;
  if (input.year) metadata.year = input.year;

  return metadata;
}

function formatAuthors(authors: ScientificReference['authors']): string {
  if (!Array.isArray(authors)) return '';

  return authors
    .map((author) => (typeof author === 'string' ? author : author?.name))
    .filter(Boolean)
    .join(', ');
}

export function semanticScholarReferenceToText(reference: ScientificReference): string {
  const title = reference.title || 'Untitled Semantic Scholar reference';
  const authors = formatAuthors(reference.authors);
  const parts = [
    `Title: ${title}`,
    authors ? `Authors: ${authors}` : '',
    reference.year ? `Year: ${reference.year}` : '',
    reference.venue ? `Venue: ${reference.venue}` : '',
    reference.abstract ? `Abstract: ${reference.abstract}` : '',
    reference.url ? `URL: ${reference.url}` : '',
    reference.paperId ? `Semantic Scholar Paper ID: ${reference.paperId}` : '',
  ].filter(Boolean);

  return parts.join('\n');
}

export function parseSemanticScholarReferences(value: unknown): ScientificReference[] {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || typeof raw !== 'string') return [];

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed.filter((item) => item && typeof item === 'object');
  } catch {
    return [];
  }
}

export function formatRetrievedDocuments(data: RetrievedDocuments): string {
  const documents = data.documents?.[0] || [];
  const metadatas = data.metadatas?.[0] || [];
  const distances = data.distances?.[0] || [];

  if (!documents.length) {
    return 'No relevant documents were retrieved.';
  }

  return documents
    .map((content, index) => {
      const metadata = metadatas[index] || {};
      const citationKey = metadata.citationKey || `source-${index + 1}`;
      const title = metadata.title || 'Untitled source';
      const page = metadata.page || 'ref';
      const section = metadata.section || 'body';
      const distance = typeof distances[index] === 'number' ? `, Distance: ${distances[index].toFixed(4)}` : '';

      return `Source ${index + 1} [${citationKey}] Title: ${title}, Page: ${page}, Section: ${section}${distance}\n${content}\n`;
    })
    .join('\n');
}
