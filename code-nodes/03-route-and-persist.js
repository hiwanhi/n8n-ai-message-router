// (3) Route & Persist (n8n Code node, Run Once for Each Item)
// Fan out records to different files by category (demonstrates routing logic).
// In production, just swap appendFileSync for "write to CRM / Google Sheet / Slack" nodes.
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

// Return a slim result to the webhook caller
return {
  status: 'ok',
  idempotencyKey: $json.idempotencyKey,
  category,
  priority: $json.classification?.priority ?? null,
  routedTo: record.routedTo,
  summary: $json.classification?.summary ?? null,
  estCostUsd: $json.llm?.estCostUsd ?? null,
};
