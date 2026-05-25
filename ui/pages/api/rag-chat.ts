import { DEFAULT_SYSTEM_PROMPT, DEFAULT_TEMPERATURE } from '@/utils/app/const';
import { OpenAIError, OpenAIStream } from '@/utils/server';
import type {
  ResearchCitation,
  SourceManifestEntry,
} from '@/utils/server/research-rag';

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
  citations?: ResearchCitation[];
  evidenceContext?: string;
  sourceManifest?: SourceManifestEntry[];
};

function formatSourceManifest(sourceManifest: SourceManifestEntry[]) {
  if (sourceManifest.length === 0) {
    return 'No source manifest was produced.';
  }

  return sourceManifest
    .map(
      (source, index) =>
        `${index + 1}. ${source.title} (${
          source.source
        }) -> ${source.citationKeys.join(', ')}`,
    )
    .join('\n');
}

async function fetchResearchEvidence(req: Request, lastMessageContent: string) {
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
      throw new Error(`Error fetching documents: ${response.statusText}`);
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

    let promptToSend = codeBlock`
    ${oneLine`
      You are a scientific research assistant. Given retrieved evidence from
      uploaded documents, answer the user's question using only that evidence.
    `}

    ${oneLine`
      If you are unsure
      and the answer is not explicitly written in the documentation, say
      "Sorry, I don't know how to help with that."
    `}
    
    ${oneLine`
      Every factual claim must include the exact citation key from the evidence.
    `}
  `;

    if (!promptToSend) {
      promptToSend = DEFAULT_SYSTEM_PROMPT;
    }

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
          Here is the retrieved evidence:
          ${evidenceContext || 'No matching evidence was retrieved.'}
        `,
      },
      {
        role: 'user',
        content: codeBlock`
          Here is the source manifest:
          ${formatSourceManifest(sourceManifest)}
        `,
      },
      {
        role: 'user',
        content: codeBlock`
          ${oneLine`
            Answer my next question using only the above evidence.
            You must also follow the below rules when answering:
          `}
          ${oneLine`
            - Do not make up answers that are not provided in the documentation.
          `}
          ${oneLine`
            - Cite claims inline with the exact keys shown in square brackets,
            for example [paper-title:p3:c2].
          `}
          ${oneLine`
            - Only cite keys that appear in the source manifest or evidence.
          `}
          ${oneLine`
            - Prefer the highest-ranked evidence when sources disagree.
          `}
          ${oneLine`
            - If you are unsure and the answer is not explicitly written
            in the documentation context, say
            "Sorry, I don't know how to help with that."
          `}
          ${oneLine`
            - Prefer splitting your response into multiple paragraphs.
          `}
          ${oneLine`
            - Output as markdown with citations based on the documentation.
          `}
        `,
      },
      {
        role: 'user',
        content: codeBlock`
          Here is my question:
          ${oneLine`${lastMessage.content}`}
      `,
      },
    ];

    if (citations.length === 0) {
      messagesToSend.splice(2, 0, {
        role: 'user',
        content:
          'No citations were found. If the evidence is empty, say "Sorry, I don\'t know how to help with that."',
      });
    }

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
