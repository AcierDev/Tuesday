import {
  OPENAI_REASONING_EFFORT,
  OPENAI_RESPONSES_URL,
} from "@/config/openai";

export type OpenAiFile = { filename: string; mimeType: string; data: Buffer };

export type OpenAiRequest = {
  model: string;
  prompt: string;
  file?: OpenAiFile;
  maxOutputTokens: number;
  /** Ask for a JSON object reply (the prompt must mention JSON). */
  json?: boolean;
  signal?: AbortSignal;
};

type ResponsesBody = {
  output?: Array<{ type: string; content?: Array<{ type: string; text?: string }> }>;
  error?: { message?: string; code?: string } | null;
};

export function openAiKey(): string | undefined {
  return process.env.OPENAI_API_KEY?.trim() || undefined;
}

/** One call to the OpenAI Responses API with plain fetch; returns the reply text. */
export async function openAiText(request: OpenAiRequest): Promise<string> {
  const apiKey = openAiKey();
  if (!apiKey) throw new Error("Missing OPENAI_API_KEY.");
  // A caller that already gave up must not cost a paid request.
  request.signal?.throwIfAborted();

  const content: Array<Record<string, string>> = [
    { type: "input_text", text: request.prompt },
  ];
  if (request.file) {
    content.push({
      type: "input_file",
      filename: request.file.filename,
      file_data: `data:${request.file.mimeType};base64,${request.file.data.toString("base64")}`,
    });
  }

  const response = await fetch(OPENAI_RESPONSES_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: request.model,
      max_output_tokens: request.maxOutputTokens,
      reasoning: { effort: OPENAI_REASONING_EFFORT },
      ...(request.json ? { text: { format: { type: "json_object" } } } : {}),
      input: [{ role: "user", content }],
    }),
    signal: request.signal,
  });

  const body = (await response.json().catch(() => ({}))) as ResponsesBody;
  if (!response.ok || body.error) {
    const detail = body.error?.message ?? response.statusText;
    const code = body.error?.code ? ` ${body.error.code}` : "";
    throw new Error(`OpenAI ${response.status}${code}: ${detail}`);
  }
  return (body.output ?? [])
    .filter((item) => item.type === "message")
    .flatMap((item) => item.content ?? [])
    .map((part) => part.text ?? "")
    .join("");
}
