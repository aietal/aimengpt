import { DEFAULT_SYSTEM_PROMPT, DEFAULT_TEMPERATURE } from '@/utils/app/const';
import { OpenAIError, OpenAIStream } from '@/utils/server';

import { ChatBody, Message } from '@/types/chat';

// @ts-expect-error
import wasm from '../../node_modules/@dqbd/tiktoken/lite/tiktoken_bg.wasm?module';

import tiktokenModel from '@dqbd/tiktoken/encoders/cl100k_base.json';
import { Tiktoken, init } from '@dqbd/tiktoken/lite/init';
import { codeBlock, oneLine } from 'common-tags';

export const config = {
  runtime: 'edge',
};

async function fetchFormattedContext(
  baseUrl: string,
  path: string,
  input: string,
  body: Record<string, unknown> = {},
) {
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input, ...body }),
    });

    if (!response.ok) {
      console.warn(`Skipping ${path}: ${response.statusText}`);
      return '';
    }

    const data = await response.json();
    return typeof data.formatted === 'string' ? data.formatted : '';
  } catch (error) {
    console.warn(`Skipping ${path}:`, error);
    return '';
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
      You are a very enthusiastic AI assistant  who loves
      to help people! Given the following information from
      relevant documentation, answer the user's question using
      only that information, outputted in markdown format.
    `}

    ${oneLine`
      If you are unsure
      and the answer is not explicitly written in the documentation, say
      "Sorry, I don't know how to help with that."
    `}
    
    ${oneLine`
      Always include citations from the documentation.
    `}
  `;

    if (!promptToSend) {
      promptToSend = DEFAULT_SYSTEM_PROMPT;
    }

    const lastMessage = messages[messages.length - 1];
    const baseUrl = new URL(req.url).origin;

    const [localDocuments, researchPapers] = await Promise.all([
      fetchFormattedContext(
        baseUrl,
        '/api/fetch-documents',
        lastMessage.content,
        {
          nResults: 6,
        },
      ),
      fetchFormattedContext(
        baseUrl,
        '/api/fetch-research',
        lastMessage.content,
        {
          limit: 4,
        },
      ),
    ]);

    const evidenceBlocks = [
      localDocuments
        ? `LOCAL DOCUMENT SOURCES\n${localDocuments}`
        : 'LOCAL DOCUMENT SOURCES\nNo matching local documents were retrieved.',
      researchPapers
        ? `EXTERNAL RESEARCH SOURCES\n${researchPapers}`
        : 'EXTERNAL RESEARCH SOURCES\nNo matching external research papers were retrieved.',
    ].join('\n\n');

    let temperatureToUse = temperature;
    if (temperatureToUse == null) {
      temperatureToUse = DEFAULT_TEMPERATURE;
    }

    const prompt_tokens = encoding.encode(promptToSend);

    let tokenCount = prompt_tokens.length;
    let messagesToSend: Message[] = [];

    encoding.free();

    console.log(model, promptToSend, temperatureToUse, key, messagesToSend);

    messagesToSend = [
      {
        role: 'user',
        content: codeBlock`
          Here is the available scientific evidence:
          ${evidenceBlocks}
        `,
      },
      {
        role: 'user',
        content: codeBlock`
          ${oneLine`
            Answer my next question using only the above documentation.
            You must also follow the below rules when answering:
          `}
          ${oneLine`
            - Do not make up answers that are not provided in the documentation.
          `}
          ${oneLine`
            - Cite local documents with their [citation key] and cite research
            papers with their [paper:*] key.
          `}
          ${oneLine`
            - Prefer local uploaded documents when they directly answer the
            question; use external papers only to add research context.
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

    const stream = await OpenAIStream(
      model,
      promptToSend,
      0,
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
