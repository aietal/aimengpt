type Primitive = string | number | boolean;

type UnknownRecord = Record<string, unknown>;

export type PrimitiveMetadata = Record<string, Primitive>;

export type LoadedDocument = {
  pageContent: string;
  metadata?: unknown;
};

export type ResearchChunkMetadata = PrimitiveMetadata & {
  citationKey: string;
  chunkIndex: number;
  page: number | string;
  section: string;
  source: string;
  sourceId: string;
  title: string;
};

export type ChromaQueryResults = {
  documents?: unknown;
  distances?: unknown;
  ids?: unknown;
  metadatas?: unknown;
};

export type FusedResearchResult = {
  citationKey: string;
  content: string;
  distance?: number;
  id?: string;
  metadata: Partial<ResearchChunkMetadata> & PrimitiveMetadata;
  rank: number;
  rankScore: number;
  sourceQueryIndex: number;
};

export type ResearchCitation = {
  key: string;
  title: string;
  source: string;
  page: number | string;
  section: string;
  distance?: number;
  rankScore: number;
  content: string;
};

export type SourceManifestEntry = {
  sourceId: string;
  title: string;
  source: string;
  citationKeys: string[];
};

export type EvidencePayload = {
  citations: ResearchCitation[];
  evidenceContext: string;
  results: FusedResearchResult[];
  sourceManifest: SourceManifestEntry[];
};

const SCIENTIFIC_SECTIONS = [
  'abstract',
  'introduction',
  'background',
  'related work',
  'materials and methods',
  'methodology',
  'methods',
  'experiment',
  'experiments',
  'evaluation',
  'results',
  'discussion',
  'limitations',
  'conclusion',
  'references',
];

const STOP_WORDS = new Set([
  'about',
  'after',
  'again',
  'also',
  'answer',
  'based',
  'before',
  'between',
  'could',
  'describe',
  'does',
  'explain',
  'from',
  'have',
  'how',
  'into',
  'paper',
  'papers',
  'please',
  'research',
  'should',
  'show',
  'that',
  'their',
  'there',
  'these',
  'this',
  'using',
  'what',
  'when',
  'where',
  'which',
  'with',
]);

export const RESEARCH_TEXT_SEPARATORS = [
  '\nAbstract',
  '\nABSTRACT',
  '\nIntroduction',
  '\nINTRODUCTION',
  '\nBackground',
  '\nBACKGROUND',
  '\nRelated Work',
  '\nRELATED WORK',
  '\nMethods',
  '\nMETHODS',
  '\nMaterials and Methods',
  '\nMATERIALS AND METHODS',
  '\nMethodology',
  '\nMETHODOLOGY',
  '\nExperiments',
  '\nEXPERIMENTS',
  '\nResults',
  '\nRESULTS',
  '\nEvaluation',
  '\nEVALUATION',
  '\nDiscussion',
  '\nDISCUSSION',
  '\nLimitations',
  '\nLIMITATIONS',
  '\nConclusion',
  '\nCONCLUSION',
  '\nReferences',
  '\nREFERENCES',
  '\n\n',
  '\n',
  '. ',
  ' ',
  '',
];

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function primitive(value: unknown): Primitive | undefined {
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return value;
  }

  return undefined;
}

function firstPrimitive(
  record: UnknownRecord,
  keys: string[],
): Primitive | undefined {
  for (const key of keys) {
    const value = primitive(record[key]);
    if (value !== undefined) {
      return value;
    }
  }

  return undefined;
}

function nestedPrimitive(
  record: UnknownRecord,
  path: string[],
): Primitive | undefined {
  let cursor: unknown = record;

  for (const part of path) {
    if (!isRecord(cursor)) {
      return undefined;
    }

    cursor = cursor[part];
  }

  return primitive(cursor);
}

export function asCleanString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  return undefined;
}

function asFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }

  return undefined;
}

function basename(value: string) {
  const [withoutQuery] = value.split(/[?#]/);
  const parts = withoutQuery.replace(/\\/g, '/').split('/').filter(Boolean);

  return parts[parts.length - 1] ?? value;
}

function slugify(value: string, fallback: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || fallback
  );
}

function hashString(value: string) {
  let hash = 0x811c9dc5;

  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash +=
      (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }

  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

function collapseWhitespace(value: string) {
  return value.replace(/\s+/g, ' ').trim();
}

export function parseBoundedInteger(
  value: unknown,
  fallback: number,
  max: number,
) {
  const parsed = asFiniteNumber(value);

  if (parsed === undefined || parsed <= 0) {
    return fallback;
  }

  return Math.min(Math.floor(parsed), max);
}

export function detectScientificSection(content: string) {
  const sample = content.split('\n').slice(0, 10).join(' ').toLowerCase();

  const matchedSection = SCIENTIFIC_SECTIONS.find((section) => {
    const escaped = section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`).test(sample);
  });

  return matchedSection ?? 'body';
}

export function buildCitationKey({
  chunkIndex,
  page,
  title,
}: {
  chunkIndex: number;
  page: number | string;
  title: string;
}) {
  return `${slugify(title, 'document')}:p${page}:c${chunkIndex + 1}`;
}

export function buildResearchMetadata(
  document: LoadedDocument,
  fallbackSource: string,
  chunkIndex: number,
  pageChunkIndex = chunkIndex,
): ResearchChunkMetadata {
  const metadata = isRecord(document.metadata) ? document.metadata : {};
  const publicSource = basename(
    asCleanString(
      firstPrimitive(metadata, [
        'originalFilename',
        'filename',
        'fileName',
        'sourceLabel',
        'source',
      ]),
    ) ?? fallbackSource,
  );
  const fallbackTitle = publicSource || fallbackSource || 'document';
  const title =
    asCleanString(firstPrimitive(metadata, ['title', 'documentTitle'])) ??
    asCleanString(nestedPrimitive(metadata, ['pdf', 'info', 'Title'])) ??
    fallbackTitle;
  const page =
    asFiniteNumber(firstPrimitive(metadata, ['page', 'pageNumber'])) ??
    asFiniteNumber(nestedPrimitive(metadata, ['loc', 'pageNumber'])) ??
    'unknown';
  const section = detectScientificSection(document.pageContent);
  const citationKey = buildCitationKey({
    chunkIndex: pageChunkIndex,
    page,
    title,
  });
  const sourceId = `DOC-${hashString(
    `${title.toLowerCase()}|${publicSource.toLowerCase()}`,
  )}`;

  return {
    citationKey,
    chunkIndex,
    page,
    section,
    source: publicSource,
    sourceId,
    title,
  };
}

export function buildResearchQueries(input: string, maxQueries = 3) {
  const normalized = collapseWhitespace(input.replace(/[?!.]+$/g, ''));
  const queries = [normalized];
  const quotedPhrases = Array.from(input.matchAll(/"([^"]{8,120})"/g))
    .map((match) => collapseWhitespace(match[1]))
    .filter(Boolean);

  queries.push(...quotedPhrases);

  const terms = normalized
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((term) => term.trim())
    .filter((term) => term.length >= 4 && !STOP_WORDS.has(term));
  const uniqueTerms = Array.from(new Set(terms)).slice(0, 10);

  if (uniqueTerms.length >= 2) {
    queries.push(uniqueTerms.join(' '));
  }

  if (uniqueTerms.length >= 4) {
    queries.push(uniqueTerms.slice(0, 6).join(' '));
  }

  return Array.from(new Set(queries.filter(Boolean))).slice(0, maxQueries);
}

function matrixRow(value: unknown, index: number) {
  if (!Array.isArray(value)) {
    return [];
  }

  const row = value[index];
  return Array.isArray(row) ? row : [];
}

function normalizeResultMetadata(
  rawMetadata: unknown,
  fallbackIndex: number,
): Partial<ResearchChunkMetadata> & PrimitiveMetadata {
  const metadata = isRecord(rawMetadata) ? rawMetadata : {};
  const title =
    asCleanString(firstPrimitive(metadata, ['title', 'documentTitle'])) ??
    'Untitled source';
  const source = basename(
    asCleanString(
      firstPrimitive(metadata, [
        'source',
        'filename',
        'fileName',
        'sourcePath',
      ]),
    ) ?? 'unknown-source',
  );
  const page =
    asFiniteNumber(firstPrimitive(metadata, ['page', 'pageNumber'])) ??
    asCleanString(firstPrimitive(metadata, ['page', 'pageNumber'])) ??
    'unknown';
  const chunkIndex =
    asFiniteNumber(firstPrimitive(metadata, ['chunkIndex', 'chunk_index'])) ??
    fallbackIndex;
  const section =
    asCleanString(firstPrimitive(metadata, ['section'])) ?? 'body';
  const citationKey =
    asCleanString(firstPrimitive(metadata, ['citationKey', 'citation_key'])) ??
    buildCitationKey({ chunkIndex, page, title });
  const sourceId =
    asCleanString(firstPrimitive(metadata, ['sourceId', 'source_id'])) ??
    `DOC-${hashString(`${title.toLowerCase()}|${source.toLowerCase()}`)}`;

  return {
    citationKey,
    chunkIndex,
    page,
    section,
    source,
    sourceId,
    title,
  };
}

export function fuseChromaResults(
  results: ChromaQueryResults,
  limit: number,
): FusedResearchResult[] {
  const documentsByQuery = Array.isArray(results.documents)
    ? results.documents
    : [];
  const fused = new Map<string, FusedResearchResult>();

  for (
    let queryIndex = 0;
    queryIndex < documentsByQuery.length;
    queryIndex += 1
  ) {
    const documents = matrixRow(results.documents, queryIndex);
    const metadatas = matrixRow(results.metadatas, queryIndex);
    const distances = matrixRow(results.distances, queryIndex);
    const ids = matrixRow(results.ids, queryIndex);

    for (let rank = 0; rank < documents.length; rank += 1) {
      const content = asCleanString(documents[rank]);
      if (!content) {
        continue;
      }

      const normalizedContent = collapseWhitespace(content);
      const metadata = normalizeResultMetadata(metadatas[rank], rank);
      const distance = asFiniteNumber(distances[rank]);
      const citationKey =
        metadata.citationKey ??
        `SRC-${hashString(
          `${metadata.source}|${metadata.page}|${normalizedContent}`,
        )}`;
      const dedupeKey = `${citationKey}|${hashString(
        normalizedContent.slice(0, 400),
      )}`;
      const queryWeight = queryIndex === 0 ? 1 : 0.88;
      const rankContribution = queryWeight / (rank + 1);
      const distanceContribution =
        distance === undefined ? 0 : 0.2 / (1 + Math.max(distance, 0));
      const rankScore = rankContribution + distanceContribution;
      const existing = fused.get(dedupeKey);

      if (existing) {
        existing.rankScore += rankScore;
        if (
          existing.distance === undefined ||
          (distance !== undefined && distance < existing.distance)
        ) {
          existing.distance = distance;
          existing.rank = rank;
          existing.sourceQueryIndex = queryIndex;
        }
        continue;
      }

      fused.set(dedupeKey, {
        citationKey,
        content: normalizedContent,
        distance,
        id: asCleanString(ids[rank]),
        metadata,
        rank,
        rankScore,
        sourceQueryIndex: queryIndex,
      });
    }
  }

  return Array.from(fused.values())
    .sort((left, right) => right.rankScore - left.rankScore)
    .slice(0, limit);
}

function safeTruncate(value: string, maxChars: number) {
  if (value.length <= maxChars) {
    return value;
  }

  if (maxChars <= 3) {
    return '.'.repeat(Math.max(maxChars, 0));
  }

  return `${value.slice(0, maxChars - 3).trimEnd()}...`;
}

export function buildEvidencePayload(
  results: ChromaQueryResults,
  options: {
    maxChunkChars?: number;
    maxEvidenceChars?: number;
    maxResults?: number;
  } = {},
): EvidencePayload {
  const maxResults = options.maxResults ?? 8;
  const maxChunkChars = options.maxChunkChars ?? 1400;
  const maxEvidenceChars = options.maxEvidenceChars ?? 12000;
  const fusedResults = fuseChromaResults(results, maxResults);
  const citations: ResearchCitation[] = fusedResults.map((result) => ({
    key: result.citationKey,
    title: asCleanString(result.metadata.title) ?? 'Untitled source',
    source: asCleanString(result.metadata.source) ?? 'unknown-source',
    page: result.metadata.page ?? 'unknown',
    section: asCleanString(result.metadata.section) ?? 'body',
    distance: result.distance,
    rankScore: result.rankScore,
    content: safeTruncate(result.content, maxChunkChars),
  }));
  const manifest = new Map<string, SourceManifestEntry>();

  for (const citation of citations) {
    const sourceId = `DOC-${hashString(
      `${citation.title.toLowerCase()}|${citation.source.toLowerCase()}`,
    )}`;
    const existing = manifest.get(sourceId);

    if (existing) {
      existing.citationKeys.push(citation.key);
      continue;
    }

    manifest.set(sourceId, {
      sourceId,
      title: citation.title,
      source: citation.source,
      citationKeys: [citation.key],
    });
  }

  let usedChars = 0;
  const evidenceBlocks: string[] = [];

  for (const citation of citations) {
    const distance =
      citation.distance === undefined
        ? ''
        : ` | Distance: ${citation.distance.toFixed(4)}`;
    const block = [
      `[${citation.key}] Title: ${citation.title} | Source: ${citation.source} | Page: ${citation.page} | Section: ${citation.section}${distance}`,
      citation.content,
    ].join('\n');

    if (usedChars + block.length > maxEvidenceChars) {
      const remaining = maxEvidenceChars - usedChars;
      if (remaining > 0) {
        evidenceBlocks.push(safeTruncate(block, remaining));
      }
      break;
    }

    evidenceBlocks.push(block);
    usedChars += block.length;
  }

  return {
    citations,
    evidenceContext: evidenceBlocks.join('\n\n'),
    results: fusedResults,
    sourceManifest: Array.from(manifest.values()),
  };
}
