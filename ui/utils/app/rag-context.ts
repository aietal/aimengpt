/**
 * Shared RAG context preparation helper.
 *
 * Provides:
 *   - Source formatting
 *   - Duplicate chunk suppression (by content hash)
 *   - Configurable character budget
 *   - Bounded integer parsing
 */

export interface RagSource {
  title: string;
  page: number | null;
  content: string;
  source: string;
}

export interface RagContextResult {
  /** Formatted context string (ready to inject into the LLM prompt). */
  context: string;
  /** Number of unique sources included. */
  sourceCount: number;
  /** Total characters in the formatted context. */
  charCount: number;
  /** Whether the result was truncated by the budget. */
  truncated: boolean;
}

const DEFAULT_CHAR_BUDGET = 8_000;
const MAX_N_RESULTS = 20;
const DEFAULT_N_RESULTS = 8;

/**
 * Parse an integer from an unknown value, returning a bounded result.
 *
 * @param value      - Raw value (string, number, or undefined).
 * @param defaultVal - Fallback when parsing fails.
 * @param min        - Inclusive lower bound.
 * @param max        - Inclusive upper bound.
 */
export function parseBoundedInt(
  value: unknown,
  defaultVal: number,
  min: number = 1,
  max: number = MAX_N_RESULTS,
): number {
  if (value === undefined || value === null) return defaultVal;
  const n = typeof value === 'number' ? value : Number(value);
  if (Number.isNaN(n)) return defaultVal;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Format a single RAG source into a string.
 */
export function formatSource(source: RagSource, index: number): string {
  const pageStr = source.page != null ? `, Page: ${source.page}` : '';
  return `Source ${index + 1}) Title: ${source.title}${pageStr}, Content: ${source.content}\n`;
}

/**
 * Prepare a RAG context string from raw Chroma results.
 *
 * 1. Converts raw arrays into `RagSource` objects.
 * 2. Deduplicates chunks that have identical content.
 * 3. Formats the deduplicated sources.
 * 4. Truncates to the configured character budget when necessary.
 *
 * @param metadatas  - Chroma `metadatas` array (first element).
 * @param documents  - Chroma `documents` array (first element).
 * @param budget     - Maximum characters for the formatted context.
 * @param budgetEnv  - Optional environment variable override (takes precedence over `budget`).
 */
export function prepareRagContext(
  metadatas: Array<{ title: string; page?: number | null; source: string } | null | undefined>,
  documents: string[] | undefined | null,
  budget: number = DEFAULT_CHAR_BUDGET,
  budgetEnv?: string,
): RagContextResult {
  const charBudget = budgetEnv ? parseBoundedInt(budgetEnv, DEFAULT_CHAR_BUDGET, 100, 50_000) : budget;

  // 1. Build RagSource list, deduplicating by content
  const seen = new Set<string>();
  const sources: RagSource[] = [];

  if (documents && metadatas) {
    for (let i = 0; i < documents.length && i < metadatas.length; i++) {
      const content = (documents[i] ?? '').trim();
      if (!content) continue;

      // Deduplicate by content hash
      const key = content.slice(0, 200); // first 200 chars as fingerprint
      if (seen.has(key)) continue;
      seen.add(key);

      const meta = metadatas[i] ?? {};
      sources.push({
        title: meta.title ?? 'Untitled',
        page: meta.page ?? null,
        content,
        source: meta.source ?? '',
      });
    }
  }

  // 2. Format sources
  let context = '';
  let sourceCount = 0;
  let truncated = false;

  for (let i = 0; i < sources.length; i++) {
    const formatted = formatSource(sources[i], i);

    if (context.length + formatted.length > charBudget) {
      truncated = true;
      break;
    }

    context += formatted;
    sourceCount++;
  }

  return {
    context,
    sourceCount,
    charCount: context.length,
    truncated,
  };
}

/**
 * Default Chroma query count.
 */
export function defaultNResults(requested?: number): number {
  return parseBoundedInt(requested, DEFAULT_N_RESULTS, 1, MAX_N_RESULTS);
}
