import { DEFAULT_SYSTEM_PROMPT, DEFAULT_TEMPERATURE } from '@/utils/app/const';
import { OpenAIError, OpenAIStream } from '@/utils/server';
import type {
  ScientificCitation,
  SourceManifestEntry,
} from '@/utils/server/scientific-rag';

import { ChatBody, Message } from '@/types/chat';

// @ts-expect-error
import wasm from '../../node_modules/@dqbd/tiktoken/lite/tiktoken_bg.wasm?module';

import tiktokenModel from '@dqbd/tiktoken/encoders/cl100k_base.json';
import { Tiktoken, init } from '@dqbd/tiktoken/lite/init';
import { codeBlock, oneLine } from 'common-tags';

export const config = {
  runtime: 'edge',
};

type FetchDocumentsResponse = {
  citations?: ScientificCitation[];
  evidenceContext?: string;
  sourceManifest?: SourceManifestEntry[];
};

/** Formats the source manifest into a numbered list for the LLM prompt. */
function formatSourceManifest(sourceManifest: SourceManifestEntry[]): string {
  if (sourceManifest.length === 0) {
    return 'No source manifest was produced.';
  }
  return sourceManifest
    .map(
      (s, i) =>
        `${i + 1}. ${s.title} (${s.source}) -> ${s.citationKeys.join(', ')}`,
    )
    .join('\n');
}

/**
 * Calls the fetch-documents API using the same origin as the RAG chat request
 * so the endpoint works in any deployment environment without a hard-coded
 * localhost URL.
 */
async function fetchResearchEvidence(
  req: Request,
  lastMessageContent: string,
): Promise<{
  citations: ScientificCitation[];
  evidenceContext: string;
  sourceManifest: SourceManifestEntry[];
}> {
  try {
    const response = await fetch(new URL('/api/fetch-documents', req.url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: lastMessageContent,
        maxEvidenceChars: 12000,
        nResults: 8,
      }),
    });

    if (!response.ok) {
      throw new Error(`Evidence fetch failed: ${response.statusText}`);
    }

    const data = (await response.json()) as FetchDocumentsResponse;

    return {
      citations: Array.isArray(data.citations) ? data.citations : [],
      evidenceContext:
        typeof data.evidenceContext === 'string' ? data.evidenceContext : '',
      sourceManifest: Array.isArray(data.sourceManifest)
        ? data.sourceManifest
        : [],
    };
  } catch (error) {
    console.error('Error fetching research evidence:', error);
    throw error;
  }
}

const handler = async (req: Request): Promise<Response> => {
  try {
    const { model, messages, key, prompt, temperature } =
      (await req.json()) as ChatBody;

    await init((imports) => WebAssembly.instantiate(wasm, imports));
    const encoding = new Tiktoken(
      tiktokenModel.bpe_ranks,
      tiktokenModel.special_tokens,
      tiktokenModel.pat_str,
    );

    // Scientific research assistant system prompt with strict citation rules
    const promptToSend = codeBlock`
      ${oneLine`
        You are a rigorous scientific research assistant. You answer questions
        exclusively from the retrieved evidence provided below. Every factual
        claim in your response must be backed by the exact citation key shown
        in square brackets (e.g. [paper-title:p3:c2]).
      `}

      ${oneLine`
        If the retrieved evidence does not contain enough information to answer
        the question, respond with:
        "Sorry, I don't know how to help with that based on the uploaded documents."
      `}

      ${oneLine`
        Prioritise evidence from higher-weighted sections (Results, Methods,
        Abstract) when sources disagree or overlap.
      `}
    ` || DEFAULT_SYSTEM_PROMPT;

    const lastMessage = messages[messages.length - 1];

    const { citations, evidenceContext, sourceManifest } =
      await fetchResearchEvidence(req, lastMessage.content);

    let temperatureToUse = temperature;
    if (temperatureToUse == null) {
      temperatureToUse = DEFAULT_TEMPERATURE;
    }

    const prompt_tokens = encoding.encode(promptToSend);
    let tokenCount = prompt_tokens.length;
    let messagesToSend: Message[] = [];

    encoding.free();

    messagesToSend = [
      {
        role: 'user',
        content: codeBlock`
          Here is the retrieved evidence (ordered by relevance score, highest first):
          ${evidenceContext || 'No matching evidence was retrieved from the uploaded documents.'}
        `,
      },
      {
        role: 'user',
        content: codeBlock`
          Here is the source manifest (maps citation keys to source documents):
          ${formatSourceManifest(sourceManifest)}
        `,
      },
      {
        role: 'user',
        content: codeBlock`
          ${oneLine`
            Answer my next question using only the evidence and source manifest above.
            Follow these rules strictly:
          `}
          ${oneLine`
            - Cite every factual claim with the exact citation key in brackets,
              e.g. [paper-title:p3:c2]. Only use keys that appear in the evidence
              or source manifest above.
          `}
          ${oneLine`
            - When evidence from multiple sections agrees, cite all relevant keys.
          `}
          ${oneLine`
            - Prefer Results and Methods evidence over Introduction or Discussion
              when the sections disagree.
          `}
          ${oneLine`
            - Do not fabricate information not present in the evidence.
          `}
          ${oneLine`
            - If the evidence is insufficient, say
              "Sorry, I don't know how to help with that based on the uploaded documents."
          `}
          ${oneLine`
            - Format your response in markdown with clear paragraphs.
          `}
        `,
      },
      ...(citations.length === 0
        ? [
            {
              role: 'user' as const,
              content:
                'No citations were retrieved. If the evidence context is empty, reply with the standard "I don\'t know" message.',
            },
          ]
        : []),
      {
        role: 'user',
        content: codeBlock`
          Here is my question:
          ${oneLine`${lastMessage.content}`}
        `,
      },
    ];

    const stream = await OpenAIStream(
      model,
      promptToSend,
      temperatureToUse,
      key,
      messagesToSend,
    );

    return new Response(stream);
  } catch (error) {
    console.error(error);
    if (error instanceof OpenAIError) {
      return new Response('Error', { status: 500, statusText: error.message });
    } else {
      return new Response('Error', { status: 500 });
    }
  }
};

export default handler;
