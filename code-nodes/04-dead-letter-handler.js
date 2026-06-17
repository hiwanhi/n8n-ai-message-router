// (4) Dead-letter queue handler (n8n Code node, Run Once for Each Item)
// Any item that fails in an upstream node lands in dead_letter.jsonl with its error
// and retry metadata, so it can be inspected and replayed instead of silently lost --
// this is the line between "production-grade" and "toy demo".
const fs = require('fs');
const path = require('path');

const DATA_DIR = $env.DATA_DIR || '/data';
fs.mkdirSync(DATA_DIR, { recursive: true });

// In error-output mode, n8n attaches error info to the item
const errInfo = $json.error ?? $json.json?.error ?? 'unknown error';
const errMsg = typeof errInfo === 'string' ? errInfo : (errInfo.message ?? JSON.stringify(errInfo));

const record = {
  failedAt: new Date().toISOString(),
  error: errMsg,
  retryCount: 0, // reserved: a compensation job can increment then replay
  payload: $json,
};
fs.appendFileSync(path.join(DATA_DIR, 'dead_letter.jsonl'), JSON.stringify(record) + '\n');

return { status: 'error', deadLettered: true, error: errMsg };
