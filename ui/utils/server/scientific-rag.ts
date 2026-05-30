/**
 * Scientific RAG pipeline utilities (ISAAC-497)
 *
 * Provides section-aware chunking, multi-query retrieval with reciprocal rank
 * fusion, stable citation key generation, and bounded evidence context building
 * optimised for scientific and research document workflows.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type Primitive = string | number | boolean;
type UnknownRecord = Record<string, unknown>;

export type PrimitiveMetadata = Record<string, Primitive>;

export type LoadedDocument = {
  pageContent: string;
  metadata?: unknown;
};

/** Section labels recognised in scientific papers. */
export type ScientificSection =
  | 'abstract'
  | 'introduction'
  | 'background'
  | 'related work'
  | 'methods'
  | 'results'
  | 'discussion'
  | 'conclusion'
  | 'references'
  | 'body';

export type ScientificChunkMetadata = PrimitiveMetadata & {
  /** Stable, human-readable key used as an in-text citation handle. */
  citationKey: string;
  /** Sequential index of the chunk across the whole document. */
  chunkIndex: number;
  /** Page number (1-based) or 'unknown'. */
  page: number | string;
  /** Detected scientific section label. */
  section: ScientificSection;
  /** Safe public filename, never a server-side temp path. */
  source: string;
  /** Stable document fingerprint used to group chunks by source. */
  sourceId: string;
  /** Document title extracted from PDF metadata or filename. */
  title: string;
  /** Relevance weight based on the section (higher = more important). */
  sectionWeight: number;
};

export type ChromaQueryResults = {
  documents?: unknown;
  distances?: unknown;
  ids?: unknown;
  metadatas?: unknown;
};

export type FusedResult = {
  citationKey: string;
  content: string;
  distance?: number;
  id?: string;
  metadata: Partial<ScientificChunkMetadata> & PrimitiveMetadata;
  /** Position in the fused ranking (0-based). */
  rank: number;
  /** Combined RRF + distance + section-weight score. */
  rankScore: number;
  /** Index of the query variant that first produced this chunk. */
  sourceQueryIndex: number;
};

export type ScientificCitation = {
  key: string;
  title: string;
  source: string;
  page: number | string;
  section: ScientificSection | string;
  sectionWeight: number;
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
  citations: ScientificCitation[];
  evidenceContext: string;
  results: FusedResult[];
  sourceManifest: SourceManifestEntry[];
};

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * Scientific sections ordered from highest to lowest retrieval importance.
 * Abstract, Results, and Methods are weighted most heavily because they
 * contain the core claims and evidence of a paper.
 */
const SECTION_WEIGHTS: Record<string, number> = {
  abstract: 1.4,
  results: 1.3,
  'materials and methods': 1.2,
  methods: 1.2,
  methodology: 1.2,
  discussion: 1.1,
  conclusion: 1.1,
  introduction: 1.0,
  background: 0.95,
  'related work': 0.9,
  experiment: 1.15,
  experiments: 1.15,
  evaluation: 1.15,
  limitations: 0.85,
  references: 0.5,
  body: 0.8,
};

const SCIENTIFIC_SECTIONS = Object.keys(SECTION_WEIGHTS) as ScientificSection[];

const STOP_WORDS = new Set([
  'about', 'after', 'again', 'also', 'answer', 'based', 'before',
  'between', 'could', 'describe', 'does', 'explain', 'from', 'have',
  'how', 'into', 'paper', 'papers', 'please', 'research', 'should',
  'show', 'that', 'their', 'there', 'these', 'this', 'using', 'what',
  'when', 'where', 'which', 'with',
]);

/**
 * Text separators that respect scientific paper structure.
 * The RecursiveCharacterTextSplitter tries each separator in order;
 * section headers appear first so chunks tend to align with sections.
 */
export const SCIENTIFIC_SEPARATORS = [
  '\nAbstract\n',
  '\nABSTRACT\n',
  '\nIntroduction\n',
  '\nINTRODUCTION\n',
  '\nBackground\n',
  '\nBACKGROUND\n',
  '\nRelated Work\n',
  '\nRELATED WORK\n',
  '\nMethods\n',
  '\nMETHODS\n',
  '\nMaterials and Methods\n',
  '\nMATERIALS AND METHODS\n',
  '\nMethodology\n',
  '\nMETHODOLOGY\n',
  '\nExperiment\n',
  '\nExperiments\n',
  '\nEXPERIMENTS\n',
  '\nResults\n',
  '\nRESULTS\n',
  '\nEvaluation\n',
  '\nEVALUATION\n',
  '\nDiscussion\n',
  '\nDISCUSSION\n',
  '\nLimitations\n',
  '\nLIMITATIONS\n',
  '\nConclusion\n',
  '\nCONCLUSION\n',
  '\nReferences\n',
  '\nREFERENCES\n',
  '\n\n',
  '\n',
  '. ',
  ' ',
  '',
];

// ---------------------------------------------------------------------------
// Small utilities
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asPrimitive(value: unknown): Primitive | undefined {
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
    const val = asPrimitive(record[key]);
    if (val !== undefined) return val;
  }
  return undefined;
}

function nestedPrimitive(
  record: UnknownRecord,
  path: string[],
): Primitive | undefined {
  let cursor: unknown = record;
  for (const part of path) {
    if (!isRecord(cursor)) return undefined;
    cursor = cursor[part];
  }
  return asPrimitive(cursor);
}

export function asCleanString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    const t = value.trim();
    return t.length > 0 ? t : undefined;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return undefined;
}

function asFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function publicBasename(value: string): string {
  const [withoutQuery] = value.split(/[?#]/);
  const parts = withoutQuery.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts[parts.length - 1] ?? value;
}

function slugify(value: string, fallback: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || fallback
  );
}

/** FNV-1a 32-bit hash returning an uppercase hex string. */
function hashString(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function safeTruncate(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  if (maxChars <= 3) return '.'.repeat(Math.max(maxChars, 0));
  return `${value.slice(0, maxChars - 3).trimEnd()}...`;
}

// ---------------------------------------------------------------------------
// Public helpers
// ---------------------------------------------------------------------------

/**
 * Clamps and parses an integer request parameter within [fallback, max].
 */
export function parseBoundedInteger(
  value: unknown,
  fallback: number,
  max: number,
): number {
  const n = asFiniteNumber(value);
  if (n === undefined || n <= 0) return fallback;
  return Math.min(Math.floor(n), max);
}

/**
 * Identifies the scientific section of a chunk by scanning its first lines.
 * Falls back to 'body' when no known heading is found.
 */
export function detectScientificSection(content: string): ScientificSection {
  const sample = content.split('\n').slice(0, 10).join(' ').toLowerCase();
  const matched = SCIENTIFIC_SECTIONS.find((section) => {
    const escaped = section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`).test(sample);
  });
  return (matched as ScientificSection) ?? 'body';
}

/**
 * Returns the importance weight for a given section label.
 */
export function sectionWeight(section: string): number {
  return SECTION_WEIGHTS[section.toLowerCase()] ?? SECTION_WEIGHTS.body;
}

/**
 * Builds a stable, human-readable citation key.
 * Format: `<title-slug>:p<page>:c<chunkIndex+1>`
 */
export function buildCitationKey({
  chunkIndex,
  page,
  title,
}: {
  chunkIndex: number;
  page: number | string;
  title: string;
}): string {
  return `${slugify(title, 'document')}:p${page}:c${chunkIndex + 1}`;
}

/**
 * Produces a fully-typed metadata record for a document chunk.
 * Strips server-side temp paths from the public `source` field.
 */
export function buildChunkMetadata(
  document: LoadedDocument,
  fallbackSource: string,
  chunkIndex: number,
  pageChunkIndex = chunkIndex,
): ScientificChunkMetadata {
  const meta = isRecord(document.metadata) ? document.metadata : {};

  const publicSource = publicBasename(
    asCleanString(
      firstPrimitive(meta, [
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
    asCleanString(firstPrimitive(meta, ['title', 'documentTitle'])) ??
    asCleanString(nestedPrimitive(meta, ['pdf', 'info', 'Title'])) ??
    fallbackTitle;

  const page =
    asFiniteNumber(firstPrimitive(meta, ['page', 'pageNumber'])) ??
    asFiniteNumber(nestedPrimitive(meta, ['loc', 'pageNumber'])) ??
    'unknown';

  const section = detectScientificSection(document.pageContent);
  const weight = sectionWeight(section);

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
    sectionWeight: weight,
  };
}

/**
 * Expands a user query into multiple deterministic variants for multi-query
 * retrieval, improving recall across phrasing differences.
 *
 * Variants:
 *   1. Normalised original query (punctuation stripped)
 *   2. Quoted phrases extracted verbatim
 *   3. Keyword-only compact form (stop words removed)
 *   4. Reduced keyword form (top-6 terms) for broad fallback
 */
export function buildResearchQueries(input: string, maxQueries = 4): string[] {
  const normalised = collapseWhitespace(input.replace(/[?!.]+$/g, ''));
  const queries: string[] = [normalised];

  // Extract quoted phrases (min 8, max 120 chars)
  const quotedPhrases = Array.from(input.matchAll(/"([^"]{8,120})"/g))
    .map((m) => collapseWhitespace(m[1]))
    .filter(Boolean);
  queries.push(...quotedPhrases);

  // Build term list with stop-word filtering
  const terms = normalised
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 4 && !STOP_WORDS.has(t));
  const uniqueTerms = Array.from(new Set(terms)).slice(0, 10);

  if (uniqueTerms.length >= 2) queries.push(uniqueTerms.join(' '));
  if (uniqueTerms.length >= 4) queries.push(uniqueTerms.slice(0, 6).join(' '));

  return Array.from(new Set(queries.filter(Boolean))).slice(0, maxQueries);
}

// ---------------------------------------------------------------------------
// Internal retrieval helpers
// ---------------------------------------------------------------------------

function matrixRow(value: unknown, index: number): unknown[] {
  if (!Array.isArray(value)) return [];
  const row = value[index];
  return Array.isArray(row) ? row : [];
}

function normaliseMetadata(
  raw: unknown,
  fallbackIndex: number,
): Partial<ScientificChunkMetadata> & PrimitiveMetadata {
  const meta = isRecord(raw) ? raw : {};

  const title =
    asCleanString(firstPrimitive(meta, ['title', 'documentTitle'])) ??
    'Untitled source';

  const source = publicBasename(
    asCleanString(
      firstPrimitive(meta, ['source', 'filename', 'fileName', 'sourcePath']),
    ) ?? 'unknown-source',
  );

  const page =
    asFiniteNumber(firstPrimitive(meta, ['page', 'pageNumber'])) ??
    asCleanString(firstPrimitive(meta, ['page', 'pageNumber'])) ??
    'unknown';

  const chunkIndex =
    asFiniteNumber(firstPrimitive(meta, ['chunkIndex', 'chunk_index'])) ??
    fallbackIndex;

  const section =
    (asCleanString(firstPrimitive(meta, ['section'])) as ScientificSection) ??
    'body';

  const weight =
    asFiniteNumber(firstPrimitive(meta, ['sectionWeight', 'section_weight'])) ??
    sectionWeight(section);

  const citationKey =
    asCleanString(firstPrimitive(meta, ['citationKey', 'citation_key'])) ??
    buildCitationKey({ chunkIndex, page, title });

  const sourceId =
    asCleanString(firstPrimitive(meta, ['sourceId', 'source_id'])) ??
    `DOC-${hashString(`${title.toLowerCase()}|${source.toLowerCase()}`)}`;

  return {
    citationKey,
    chunkIndex,
    page,
    section,
    source,
    sourceId,
    title,
    sectionWeight: weight,
  };
}

// ---------------------------------------------------------------------------
// Reciprocal Rank Fusion with section weighting
// ---------------------------------------------------------------------------

/**
 * Merges multiple Chroma query result sets using Reciprocal Rank Fusion (RRF).
 *
 * Score formula per chunk per query result position `r` (0-based):
 *   score += queryWeight * sectionWeight / (r + 1)
 *           + 0.2 * sectionWeight / (1 + distance)   [distance bonus]
 *
 * Duplicate chunks (same citation key + content fingerprint) have their
 * scores accumulated across result sets, giving a natural re-ranking boost.
 */
export function fuseQueryResults(
  results: ChromaQueryResults,
  limit: number,
): FusedResult[] {
  const docsByQuery = Array.isArray(results.documents) ? results.documents : [];
  const fused = new Map<string, FusedResult>();

  for (let qi = 0; qi < docsByQuery.length; qi++) {
    const documents = matrixRow(results.documents, qi);
    const metadatas = matrixRow(results.metadatas, qi);
    const distances = matrixRow(results.distances, qi);
    const ids = matrixRow(results.ids, qi);

    for (let rank = 0; rank < documents.length; rank++) {
      const content = asCleanString(documents[rank]);
      if (!content) continue;

      const normalised = collapseWhitespace(content);
      const meta = normaliseMetadata(metadatas[rank], rank);
      const distance = asFiniteNumber(distances[rank]);
      const weight = meta.sectionWeight ?? 1.0;

      const citationKey =
        meta.citationKey ??
        `SRC-${hashString(`${meta.source}|${meta.page}|${normalised}`)}`;

      // Deduplication key: citation key + content fingerprint
      const dedupeKey = `${citationKey}|${hashString(normalised.slice(0, 400))}`;

      // Primary query gets full weight; sub-queries get 0.88
      const queryWeight = qi === 0 ? 1.0 : 0.88;
      const rrfScore = (queryWeight * weight) / (rank + 1);
      const distanceBonus =
        distance === undefined ? 0 : (0.2 * weight) / (1 + Math.max(distance, 0));
      const score = rrfScore + distanceBonus;

      const existing = fused.get(dedupeKey);
      if (existing) {
        existing.rankScore += score;
        if (
          existing.distance === undefined ||
          (distance !== undefined && distance < existing.distance)
        ) {
          existing.distance = distance;
          existing.rank = rank;
          existing.sourceQueryIndex = qi;
        }
        continue;
      }

      fused.set(dedupeKey, {
        citationKey,
        content: normalised,
        distance,
        id: asCleanString(ids[rank]),
        metadata: meta,
        rank,
        rankScore: score,
        sourceQueryIndex: qi,
      });
    }
  }

  return Array.from(fused.values())
    .sort((a, b) => b.rankScore - a.rankScore)
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// Evidence payload builder
// ---------------------------------------------------------------------------

/**
 * Converts fused retrieval results into a structured evidence payload ready
 * for injection into the LLM prompt.
 *
 * The `evidenceContext` string is budget-capped at `maxEvidenceChars` so the
 * final prompt never overflows the model's context window.
 */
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

  const fusedResults = fuseQueryResults(results, maxResults);

  const citations: ScientificCitation[] = fusedResults.map((r) => ({
    key: r.citationKey,
    title: asCleanString(r.metadata.title) ?? 'Untitled source',
    source: asCleanString(r.metadata.source) ?? 'unknown-source',
    page: r.metadata.page ?? 'unknown',
    section: (asCleanString(r.metadata.section) ?? 'body') as ScientificSection,
    sectionWeight: (r.metadata.sectionWeight as number) ?? 1.0,
    distance: r.distance,
    rankScore: r.rankScore,
    content: safeTruncate(r.content, maxChunkChars),
  }));

  // Build source manifest (one entry per unique document)
  const manifest = new Map<string, SourceManifestEntry>();
  for (const c of citations) {
    const sourceId = `DOC-${hashString(
      `${c.title.toLowerCase()}|${c.source.toLowerCase()}`,
    )}`;
    const existing = manifest.get(sourceId);
    if (existing) {
      existing.citationKeys.push(c.key);
    } else {
      manifest.set(sourceId, {
        sourceId,
        title: c.title,
        source: c.source,
        citationKeys: [c.key],
      });
    }
  }

  // Build evidence context string with budget cap
  let usedChars = 0;
  const evidenceBlocks: string[] = [];

  for (const c of citations) {
    const distStr =
      c.distance === undefined ? '' : ` | Distance: ${c.distance.toFixed(4)}`;
    const block = [
      `[${c.key}] Title: ${c.title} | Source: ${c.source} | Page: ${c.page} | Section: ${c.section} | Weight: ${c.sectionWeight.toFixed(2)}${distStr}`,
      c.content,
    ].join('\n');

    if (usedChars + block.length > maxEvidenceChars) {
      const remaining = maxEvidenceChars - usedChars;
      if (remaining > 0) evidenceBlocks.push(safeTruncate(block, remaining));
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
