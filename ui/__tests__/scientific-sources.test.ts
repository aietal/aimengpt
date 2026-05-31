import {
  buildSemanticScholarEntries,
  buildUploadedDocumentEntry,
  detectScientificSection,
  formatRetrievedScientificSources,
  parseBoundedInteger,
  parseSemanticScholarReferences,
} from '@/utils/server/scientific-sources';

import { describe, expect, it } from 'vitest';

describe('scientific source helpers', () => {
  it('parses Semantic Scholar references from direct arrays and wrapped fields', () => {
    expect(
      parseSemanticScholarReferences(
        JSON.stringify({
          references: [{ paperId: 'abc', title: 'Reference title' }],
        }),
      ),
    ).toEqual([{ paperId: 'abc', title: 'Reference title' }]);
    expect(
      parseSemanticScholarReferences([{ title: 'A' }, { title: 'B' }]),
    ).toHaveLength(2);
  });

  it('builds citation-ready Semantic Scholar entries', () => {
    const entries = buildSemanticScholarEntries(
      [
        {
          paperId: '649def34f8be52c8b66281af98ae884c09aef38b',
          title: 'Attention Is All You Need',
          abstract: 'We propose a new simple network architecture.',
          authors: [{ name: 'Ashish Vaswani' }, { name: 'Noam Shazeer' }],
          year: 2017,
          venue: 'NeurIPS',
          externalIds: { DOI: '10.5555/3295222.3295349' },
        },
      ],
      () => 'id-1',
    );

    expect(entries).toHaveLength(1);
    expect(entries[0].metadata).toMatchObject({
      sourceType: 'semantic_scholar_reference',
      citationKey: 'scholar:649def34f8be52c8b66281af98ae884c09aef38b:2017',
      authors: 'Ashish Vaswani, Noam Shazeer',
      doi: '10.5555/3295222.3295349',
      year: 2017,
    });
    expect(entries[0].document).toContain('Abstract: We propose');
  });

  it('builds uploaded document metadata with stable page and chunk citations', () => {
    const entry = buildUploadedDocumentEntry(
      {
        pageContent: 'Methods\nWe measured retrieval accuracy.',
        metadata: {
          source: '/tmp/papers/demo.pdf',
          pdf: { info: { Title: 'Demo Study' } },
          loc: { pageNumber: 3 },
        },
      },
      2,
      'chunk-id',
    );

    expect(entry.metadata).toMatchObject({
      citationKey: 'doc:demo-study:p3:c3',
      page: 3,
      section: 'methods',
      sourceType: 'uploaded_document',
      title: 'Demo Study',
    });
  });

  it('formats mixed Chroma results into prompt context with exact citation keys', () => {
    const formatted = formatRetrievedScientificSources({
      documents: [['Uploaded excerpt', 'Reference abstract']],
      metadatas: [
        [
          {
            sourceType: 'uploaded_document',
            citationKey: 'doc:demo:p1:c1',
            title: 'Demo',
            page: 1,
          },
          {
            sourceType: 'semantic_scholar_reference',
            citationKey: 'scholar:paper:2024',
            title: 'Paper',
            year: 2024,
          },
        ],
      ],
      distances: [[0.12, 0.34]],
    });

    expect(formatted.sources).toHaveLength(2);
    expect(formatted.context).toContain('Citation: [doc:demo:p1:c1]');
    expect(formatted.context).toContain('Semantic Scholar reference');
    expect(formatted.context).toContain('Retrieval distance: 0.3400');
  });

  it('detects scientific sections and clamps retrieval counts', () => {
    expect(
      detectScientificSection('Results\nThe measured recall improved.'),
    ).toBe('results');
    expect(parseBoundedInteger('50', 8, 1, 20)).toBe(20);
    expect(parseBoundedInteger('nope', 8, 1, 20)).toBe(8);
  });
});
