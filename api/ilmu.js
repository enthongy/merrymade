// Single adapter for ILMU AI calls (server-side only).
// Documented API (docs.ilmu.ai/api/chat-completions): POST {ILMU_API_BASE}
// with OpenAI-compatible { model, messages, max_tokens }; bearer auth;
// reply text at choices[0].message.content.
// Env: ILMU_API_BASE, ILMU_API_KEY, ILMU_MODEL.

const TIMEOUT_MS = 20000; // well under the Vercel maxDuration (60s)

export function ilmuConfigured() {
  return Boolean(process.env.ILMU_API_BASE && process.env.ILMU_API_KEY && process.env.ILMU_MODEL);
}

// Call the ILMU AI with a prompt, return the model's text reply.
export async function callIlmu(prompt, { maxTokens = 500 } = {}) {
  const base = process.env.ILMU_API_BASE.replace(/\/+$/, '');
  const key = process.env.ILMU_API_KEY;
  const model = process.env.ILMU_MODEL;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(base, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        max_tokens: maxTokens,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      let hint = detail.slice(0, 200);
      try {
        const j = JSON.parse(detail);
        hint = j?.error?.message ?? j?.error?.code ?? hint;
      } catch { /* keep raw */ }
      throw new Error(`ILMU API error ${res.status}: ${hint}`);
    }

    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content ?? null;
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('ILMU API returned no text');
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}
