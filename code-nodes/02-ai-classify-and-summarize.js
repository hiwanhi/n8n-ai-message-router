// (2) LLM Classify & Summarize (n8n Code node, Run Once for Each Item) - the core "muscle"
// This is the part pure drag-and-drop no-code can't do, yet clients pay a premium for:
//   - cost gate (hard input-token cap)
//   - timeout control
//   - exponential-backoff retries (handles rate limits / network flakiness)
//   - structured output + parse fallback (an occasional bad JSON won't crash it)
//   - per-call token and cost accounting
const apiKey = $env.OPENAI_API_KEY;
if (!apiKey) {
  throw new Error('CONFIG_ERROR: OPENAI_API_KEY is not set');
}

const MODEL = $env.OPENAI_MODEL || 'gpt-4o-mini';
// Support any OpenAI-compatible endpoint (official / Azure / third-party proxy); default to official
const BASE_URL = ($env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
const MAX_INPUT_CHARS = 4000; // cost gate: hard truncation to cap input-token spend
const MAX_RETRIES = 3;
const TIMEOUT_MS = 20000;

const input = ($json.message || '').slice(0, MAX_INPUT_CHARS);

const systemPrompt = [
  'You are a precise message-triage engine for a business inbox.',
  'Return STRICT JSON only, no prose, matching this schema:',
  '{"category": one of ["sales_lead","support_request","complaint","spam","other"],',
  '"priority": one of ["low","medium","high"],',
  '"summary": string (<= 200 chars),',
  '"language": ISO-639-1 code }',
].join(' ');

const payload = {
  model: MODEL,
  temperature: 0,
  response_format: { type: 'json_object' },
  messages: [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: input },
  ],
};

// -- Exponential-backoff retry: recover from failures instead of crashing the flow --
let lastErr;
for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
  try {
    const resp = await this.helpers.httpRequest({
      method: 'POST',
      url: `${BASE_URL}/chat/completions`,
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: payload,
      json: true,
      timeout: TIMEOUT_MS,
    });

    const raw = resp?.choices?.[0]?.message?.content ?? '{}';
    const usage = resp?.usage ?? {};

    // -- Structured-output fallback: bad JSON won't kill the flow, degrade to "other" --
    let classification;
    try {
      classification = JSON.parse(raw);
    } catch {
      classification = {
        category: 'other',
        priority: 'low',
        summary: String(raw).slice(0, 200),
        language: 'und',
      };
    }

    // -- Cost accounting (estimated at gpt-4o-mini rates, so the client sees per-message cost) --
    const inTok = usage.prompt_tokens ?? 0;
    const outTok = usage.completion_tokens ?? 0;
    const estCostUsd = +(inTok * 0.15e-6 + outTok * 0.6e-6).toFixed(6);

    return {
      ...$json,
      classification,
      llm: { model: MODEL, attempts: attempt, inputTokens: inTok, outputTokens: outTok, estCostUsd },
    };
  } catch (err) {
    lastErr = err;
    if (attempt < MAX_RETRIES) {
      const backoffMs = 2 ** (attempt - 1) * 500; // 500ms -> 1s -> 2s
      await new Promise((r) => setTimeout(r, backoffMs));
    }
  }
}

// Retries exhausted: throw -> error output -> dead-letter queue for later compensation, never silently dropped
throw new Error(`LLM_CALL_FAILED after ${MAX_RETRIES} attempts: ${lastErr?.message ?? lastErr}`);
