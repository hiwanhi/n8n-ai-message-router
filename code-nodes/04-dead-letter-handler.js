// ④ 死信队列处理（n8n Code 节点 · Run Once for Each Item）
// 任何上游节点失败的条目都落到 dead_letter.jsonl，带错误与重试元数据，
// 便于排查与补偿重放，而不是静默丢失 —— 这是“生产级”和“玩具 demo”的分水岭。
const fs = require('fs');
const path = require('path');

const DATA_DIR = $env.DATA_DIR || '/data';
fs.mkdirSync(DATA_DIR, { recursive: true });

// 错误输出模式下，n8n 会在 item 上附带 error 信息
const errInfo = $json.error ?? $json.json?.error ?? 'unknown error';
const errMsg = typeof errInfo === 'string' ? errInfo : (errInfo.message ?? JSON.stringify(errInfo));

const record = {
  failedAt: new Date().toISOString(),
  error: errMsg,
  retryCount: 0, // 预留：补偿任务可递增后重放
  payload: $json,
};
fs.appendFileSync(path.join(DATA_DIR, 'dead_letter.jsonl'), JSON.stringify(record) + '\n');

return { status: 'error', deadLettered: true, error: errMsg };
