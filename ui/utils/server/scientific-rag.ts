import { Document } from 'langchain/document';

export interface ScientificMetadata {
  title: string;
  authors?: string[];
  doi?: string;
  section?: string;
  page: number;
  citationKey: string;
  source: string;
}

const SCIENTIFIC_SECTIONS = [
  'ABSTRACT',
  'INTRODUCTION',
  'METHODS',
  'METHODOLOGY',
  'RESULTS',
  'DISCUSSION',
  'CONCLUSION',
  'REFERENCES',
  'ACKNOWLEDGEMENTS',
];

/**
 * Detects which scientific section a piece of text belongs to.
 */
export function detectSection(text: string, currentSection: string): string {
  const upperText = text.toUpperCase().trim();
  for (const section of SCIENTIFIC_SECTIONS) {
    if (upperText.startsWith(section) || upperText.includes('\n' + section + '\n')) {
      return section;
    }
  }
  return currentSection;
}

/**
 * Generates a stable citation key based on metadata.
 */
export function generateCitationKey(metadata: any, chunkIndex: number): string {
  const shortTitle = (metadata.title || 'Doc').substring(0, 15).replace(/\s+/g, '');
  const page = metadata.page || 0;
  return `${shortTitle}:p${page}:c${chunkIndex}`;
}

/**
 * Enhanced scientific text splitter separators.
 */
export const SCIENTIFIC_SEPARATORS = [
  '\nREFERENCES\n',
  '\nABSTRACT\n',
  '\nINTRODUCTION\n',
  '\nMETHODS\n',
  '\nRESULTS\n',
  '\nDISCUSSION\n',
  '\nCONCLUSION\n',
  '\n\n',
  '\n',
  '. ',
  ' ',
  '',
];

/**
 * Formats retrieved documents for the prompt, including distances and citation keys.
 */
export function formatScientificContext(documents: string[], metadatas: any[], distances?: number[]): string {
  return documents.map((doc, i) => {
    const meta = metadatas[i];
    const distStr = distances ? ` [Relevance: ${(1 - distances[i]).toFixed(2)}]` : '';
    const sectionStr = meta.section ? ` Section: ${meta.section}` : '';
    return `[[${meta.citationKey}]] (Title: ${meta.title}, Page: ${meta.page}${sectionStr}${distStr})\nContent: ${doc}\n`;
  }).join('\n---\n');
}
