import { DEFAULT_SYSTEM_PROMPT, DEFAULT_TEMPERATURE } from '@/utils/app/const';
import { OpenAIError, OpenAIStream } from '@/utils/server';
import { formatRetrievedDocuments } from '@/utils/server/scientific-rag';
import { codeBlock, oneLine } from 'common-tags';

import { ChatBody, Message } from '@/types/chat';

// @ts-expect-error
import wasm from '../../node_modules/@dqbd/tiktoken/lite/tiktoken_bg.wasm?module';

import tiktokenModel from '@dqbd/tiktoken/encoders/cl100k_base.json';
import { Tiktoken, init } from '@dqbd/tiktoken/lite/init';

export const config = {
  runtime: 'edge',
};

async function fetchAndFormatDocuments(lastMessageContent: string, req: Request) {
  try {
    const url = new URL('/api/fetch-documents', req.url);
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: lastMessageContent, nResults: 6 }),
    });

    if (!response.ok) {
      throw new Error(`Error fetching documents: ${response.statusText}`);
    }

    const data = await response.json();
    return formatRetrievedDocuments(data);
  } catch (error) {
    console.error('Error fetching and formatting documents:', error);
    return 'No relevant documents were retrieved.';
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
      You are a careful scientific research assistant. Given the following
      retrieved document context, answer the user's question using only that
      context and output markdown.
    `}

    ${oneLine`
      Every factual claim that depends on retrieved context must cite the exact
      bracketed citation key, for example [doc:paper-title:p3:c1] or
      [scholar:paper-id:ref:c0]. Prefer lower-distance sources when multiple
      chunks contain similar information.
    `}

    ${oneLine`
      If the answer is not explicitly supported by the retrieved context, say
      "Sorry, I don't know how to help with that from the available documents."
    `}
  `;

    if (!promptToSend) {
      promptToSend = prompt || DEFAULT_SYSTEM_PROMPT;
    }

    const lastMessage = messages[messages.length - 1];
    const relevantDocuments = await fetchAndFormatDocuments(lastMessage.content, req);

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
          Here is the retrieved scientific context:
          ${relevantDocuments}
        `,
      },
      {
        role: 'user',
        content: codeBlock`
          ${oneLine`
            Answer my next question using only the context above.
            Follow these rules:
          `}
          ${oneLine`
            - Do not invent answers that are not supported by the retrieved context.
          `}
          ${oneLine`
            - Cite factual claims with the exact bracketed citation keys shown in the context.
          `}
          ${oneLine`
            - If no relevant context is available, say you do not know from the available documents.
          `}
          ${oneLine`
            - Prefer concise markdown with direct citations.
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
