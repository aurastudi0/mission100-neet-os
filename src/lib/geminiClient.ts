const PREFERRED_MODELS: string[] = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
];

let cachedWorkingModel: string | null = null;
let cachedAtMs = 0;

interface GeminiModelsListResponse {
  models?: Array<{
    name?: string;
    supportedGenerationMethods?: string[];
  }>;
}

async function discoverLiveFlashModel(apiKey: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      { cache: "no-store" }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as GeminiModelsListResponse;
    const models = (data.models ?? [])
      .filter(
        (m) =>
          typeof m.name === "string" &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent")
      )
      .map((m) => String(m.name).replace(/^models\//, ""));

    const flashModels = models.filter(
      (id) =>
        id.includes("flash") &&
        !id.includes("image") &&
        !id.includes("tts") &&
        !id.includes("audio-preview") &&
        !id.includes("live")
    );
    if (flashModels.length > 0) {
      // Prefer highest version number
      flashModels.sort((a, b) => b.localeCompare(a));
      return flashModels[0];
    }
    return models[0] ?? null;
  } catch {
    return null;
  }
}

export async function callGeminiGenerateContent(
  apiKey: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: number; model: string; json: unknown }> {
  const now = Date.now();
  const candidates: string[] = [];
  if (cachedWorkingModel && now - cachedAtMs < 60 * 60 * 1000) {
    candidates.push(cachedWorkingModel);
  }
  for (const m of PREFERRED_MODELS) {
    if (!candidates.includes(m)) candidates.push(m);
  }

  let lastStatus = 404;
  let lastModel = candidates[0] || "gemini-3.5-flash-lite";
  let lastJson: unknown = null;

  for (const model of candidates) {
    lastModel = model;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    lastStatus = res.status;
    if (res.ok) {
      cachedWorkingModel = model;
      cachedAtMs = Date.now();
      const json: unknown = await res.json();
      return { ok: true, status: res.status, model, json };
    }

    // Only cascade on 404 (deprecated/unavailable model) or 400 model-not-found; keep status otherwise
    if (res.status !== 404) {
      try {
        lastJson = await res.json();
      } catch {
        lastJson = null;
      }
      return { ok: false, status: res.status, model, json: lastJson };
    }
  }

  // Last resort: auto-discover live Flash model from Google AI Studio API
  const discovered = await discoverLiveFlashModel(apiKey);
  if (discovered && !candidates.includes(discovered)) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      discovered
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    lastStatus = res.status;
    lastModel = discovered;
    if (res.ok) {
      cachedWorkingModel = discovered;
      cachedAtMs = Date.now();
      const json: unknown = await res.json();
      return { ok: true, status: res.status, model: discovered, json };
    }
  }

  return { ok: false, status: lastStatus, model: lastModel, json: lastJson };
}
