import { DEFAULT_SYSTEM_PROMPT, DEFAULT_TEMPERATURE } from '@/utils/app/const';
import { OpenAIError, OpenAIStream } from '@/utils/server';
import { codeBlock, oneLine } from 'common-tags'

import { ChatBody, Message } from '@/types/chat';

// @ts-expect-error
import wasm from '../../node_modules/@dqbd/tiktoken/lite/tiktoken_bg.wasm?module';

import tiktokenModel from '@dqbd/tiktoken/encoders/cl100k_base.json';
import { Tiktoken, init } from '@dqbd/tiktoken/lite/init';

export const config = {
  runtime: 'edge',
};

// Build the internal fetch-documents URL from the active request origin so that
// hosted, proxied, Docker, and non-localhost deployments use the right host.
function buildFetchDocumentsUrl(req: Request): string {
  const origin = req.headers.get('origin') || req.headers.get('x-forwarded-host') || 'http://localhost:3000';
  // If origin already contains a protocol, use it; otherwise prepend https
  const base = origin.startsWith('http') ? origin : `https://${origin}`;
  return `${base.replace(/\/$/, '')}/api/fetch-documents`;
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

    // Fetch and prepare documents using the shared pipeline
    const fetchDocumentsUrl = buildFetchDocumentsUrl(req);
    let relevantDocuments = '';

    try {
      const response = await fetch(fetchDocumentsUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: lastMessage.content, nResults: 8 }),
      });

      if (response.ok) {
        const data = await response.json();
        // Use the pre-prepared context when available (fetch-documents >= v2),
        // otherwise fall back to formatting the raw arrays inline.
        if (data._prepared) {
          relevantDocuments = data._prepared.context;
        } else if (data.metadatas?.[0] && data.documents?.[0]) {
          relevantDocuments = data.metadatas[0]
            .map((metadata: any, index: number) => {
              const title = metadata?.title ?? 'Untitled';
              const page = metadata?.page != null ? `, Page: ${metadata.page}` : '';
              const content = data.documents[0][index] ?? '';
              return `Source ${index + 1}) Title: ${title}${page}, Content: ${content}\n`;
            })
            .join('');
        }
      } else {
        console.error(`fetch-documents returned ${response.status}: ${response.statusText}`);
      }
    } catch (fetchError) {
      console.error('Error fetching documents:', fetchError);
    }
    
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
        role: "user",
        content: codeBlock`
          Here is the relevant documentation:
          ${relevantDocuments || '(No relevant documents found.)'}
        `,
      },
      {
        role: "user",
        content: codeBlock`
          ${oneLine`
            Answer my next question using only the above documentation.
            You must also follow the below rules when answering:
          `}
          ${oneLine`
            - Do not make up answers that are not provided in the documentation.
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
        role: "user",
        content: codeBlock`
          Here is my question:
          ${oneLine`${lastMessage.content}`}
      `,
      },
    ]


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
