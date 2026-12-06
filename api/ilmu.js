// Single adapter for ILMU AI calls (server-side only).
// NOTE: request/response shape is a placeholder pending the real ILMU API
// docs; adjust callIlmu() here and nowhere else when the format is confirmed.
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
        prompt,
        max_tokens: maxTokens,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`ILMU API error ${res.status}${detail ? ': ' + detail.slice(0, 200) : ''}`);
    }

    const data = await res.json();
    // Placeholder extraction: adapt to the documented response format.
    const text = data?.result ?? data?.output ?? data?.text ?? data?.content ?? null;
    if (typeof text !== 'string' || !text.trim()) {
      throw new Error('ILMU API returned no text');
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}
