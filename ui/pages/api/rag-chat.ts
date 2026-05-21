import { DEFAULT_SYSTEM_PROMPT, DEFAULT_TEMPERATURE } from '@/utils/app/const';
import { OpenAIError, OpenAIStream } from '@/utils/server';
import { codeBlock, oneLine } from 'common-tags'
import { formatScientificContext } from '@/utils/server/scientific-rag';

import { ChatBody, Message } from '@/types/chat';

// @ts-expect-error
import wasm from '../../node_modules/@dqbd/tiktoken/lite/tiktoken_bg.wasm?module';

import tiktokenModel from '@dqbd/tiktoken/encoders/cl100k_base.json';
import { Tiktoken, init } from '@dqbd/tiktoken/lite/init';

export const config = {
  runtime: 'edge',
};

// Function to fetch and format documents
async function fetchAndFormatDocuments(lastMessageContent: string) {
  try {
    console.log("fetching documents")
    const response = await fetch('http://localhost:3000/api/fetch-documents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ input: lastMessageContent }),
    });
    
    if (!response.ok) {
      throw new Error(`Error fetching documents: ${response.statusText}`);
    }

    const data = await response.json();
    
    // Chroma returns data.metadatas[0] and data.documents[0]
    // and data.distances[0] if available
    const result = formatScientificContext(
      data.documents[0], 
      data.metadatas[0], 
      data.distances ? data.distances[0] : undefined
    );

    console.log(result);

    return result;

  } catch (error) {
    console.error('Error fetching and formatting documents:', error);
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
      You are a specialized Scientific Research Assistant. Given the following 
      excerpts from scientific papers, your goal is to answer the user's question 
      accurately and with rigorous citations.
    `}

    ${oneLine`
      Use only the provided context. If the answer is not in the context, say 
      "I'm sorry, the provided research documents do not contain enough information to answer this question."
    `}
    
    ${oneLine`
      CRITICAL: You must cite every factual claim using the citation keys provided in the context 
      (e.g., [[DocName:p1:c2]]). Place citations immediately after the claim they support.
    `}
  `;

    if (!promptToSend) {
      promptToSend = DEFAULT_SYSTEM_PROMPT;
    }

    const lastMessage = messages[messages.length - 1];

    const relevantDocuments = await fetchAndFormatDocuments(lastMessage.content);
    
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
          ${relevantDocuments}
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
