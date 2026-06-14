// ② LLM 分类 + 摘要（n8n Code 节点 · Run Once for Each Item）★ 本项目的核心“肌肉”
// 这是纯拖拽 no-code 搞不定、客户却愿意付溢价的部分：
//   - 成本闸门（硬截断输入 token）
//   - 超时控制
//   - 指数退避重试（应对限流/网络抖动）
//   - 结构化输出 + 解析兜底（模型偶发坏 JSON 也不崩）
//   - 每次调用的 token 与花费核算
const apiKey = $env.OPENAI_API_KEY;
if (!apiKey) {
  throw new Error('CONFIG_ERROR: OPENAI_API_KEY is not set');
}

const MODEL = $env.OPENAI_MODEL || 'gpt-4o-mini';
// 支持任意 OpenAI 兼容端点（官方 / Azure / 第三方中转），默认走官方
const BASE_URL = ($env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
const MAX_INPUT_CHARS = 4000; // 成本闸门：硬截断，控制输入 token 花费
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

// —— 指数退避重试：失败自动恢复，而不是直接让流程崩掉 ——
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

    // —— 结构化解析兜底：坏 JSON 不让流程挂掉，降级成 other ——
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

    // —— 成本核算（按 gpt-4o-mini 价估算，让客户看清每条花费）——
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
      const backoffMs = 2 ** (attempt - 1) * 500; // 500ms → 1s → 2s
      await new Promise((r) => setTimeout(r, backoffMs));
    }
  }
}

// 重试耗尽：抛错 → 错误输出进死信队列，可后续补偿，绝不静默丢失
throw new Error(`LLM_CALL_FAILED after ${MAX_RETRIES} attempts: ${lastErr?.message ?? lastErr}`);
