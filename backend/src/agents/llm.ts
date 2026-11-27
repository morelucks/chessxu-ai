export interface LlmConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  timeoutMs?: number;
}

export interface LlmChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export async function callLlmJson<T>(
  config: LlmConfig | undefined,
  messages: LlmChatMessage[]
): Promise<{ ok: true; data: T; model: string } | { ok: false; reason: string }> {
  if (!config?.apiKey) {
    return { ok: false, reason: "LLM_API_KEY not configured" };
  }

  const baseUrl = (config.baseUrl ?? "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = config.model ?? "gpt-4o-mini";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.timeoutMs ?? 15_000);

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      return { ok: false, reason: `LLM HTTP ${response.status}: ${response.statusText}` };
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = payload.choices?.[0]?.message?.content;
    if (!raw) {
      return { ok: false, reason: "LLM returned an empty response" };
    }

    const parsed = JSON.parse(raw) as T;
    return { ok: true, data: parsed, model };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "Unknown LLM request failure"
    };
  } finally {
    clearTimeout(timeout);
  }
}
