// ③ 路由 & 落盘（n8n Code 节点 · Run Once for Each Item）
// 按分类把记录分流到不同文件（演示路由逻辑）。
// 生产中只需把 appendFileSync 换成「写 CRM / Google Sheet / Slack 通知」节点即可。
const fs = require('fs');
const path = require('path');

const DATA_DIR = $env.DATA_DIR || '/data';
const category = $json.classification?.category ?? 'other';
const isSpam = category === 'spam';

fs.mkdirSync(DATA_DIR, { recursive: true });
const targetFile = path.join(DATA_DIR, isSpam ? 'spam.jsonl' : 'processed.jsonl');

const record = {
  ...$json,
  routedTo: isSpam ? 'spam_bin' : 'crm_queue',
  processedAt: new Date().toISOString(),
};
fs.appendFileSync(targetFile, JSON.stringify(record) + '\n');

// 返回精简结果给 webhook 调用方
return {
  status: 'ok',
  idempotencyKey: $json.idempotencyKey,
  category,
  priority: $json.classification?.priority ?? null,
  routedTo: record.routedTo,
  summary: $json.classification?.summary ?? null,
  estCostUsd: $json.llm?.estCostUsd ?? null,
};
