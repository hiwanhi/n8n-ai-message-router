// Build script: read code-nodes/*.js, inject them into the workflow template, and
// generate workflows/ai-message-router.json that can be imported into n8n.
// Benefit: the Code-node sources stay in readable .js form and the workflow JSON
// always stays in sync with them.
// Run: node build-workflow.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(__dirname, p), 'utf8');

const code = {
  validate: read('code-nodes/01-validate-and-normalize.js'),
  classify: read('code-nodes/02-ai-classify-and-summarize.js'),
  persist: read('code-nodes/03-route-and-persist.js'),
  deadLetter: read('code-nodes/04-dead-letter-handler.js'),
};

const codeNode = (id, name, jsCode, position, withErrorOutput) => ({
  parameters: { mode: 'runOnceForEachItem', jsCode },
  id,
  name,
  type: 'n8n-nodes-base.code',
  typeVersion: 2,
  position,
  ...(withErrorOutput ? { onError: 'continueErrorOutput' } : {}),
});

const respondNode = (id, name, position, responseCode) => ({
  parameters: {
    respondWith: 'json',
    responseBody: '={{ $json }}',
    options: responseCode ? { responseCode } : {},
  },
  id,
  name,
  type: 'n8n-nodes-base.respondToWebhook',
  typeVersion: 1,
  position,
});

const workflow = {
  name: 'AI Message Router (production-grade demo)',
  nodes: [
    {
      parameters: {
        httpMethod: 'POST',
        path: 'inbound-message',
        responseMode: 'responseNode',
        options: {},
      },
      id: 'node-webhook',
      name: 'Webhook',
      type: 'n8n-nodes-base.webhook',
      typeVersion: 2,
      position: [240, 380],
      webhookId: 'a1b2c3d4-inbound-message',
    },
    codeNode('node-validate', '1 · Validate & Normalize', code.validate, [460, 380], true),
    codeNode('node-classify', '2 · AI Classify & Summarize', code.classify, [680, 380], true),
    codeNode('node-persist', '3 · Route & Persist', code.persist, [900, 380], true),
    respondNode('node-ok', '200 · Respond OK', [1120, 380]),
    codeNode('node-deadletter', 'Dead Letter Handler', code.deadLetter, [680, 620], false),
    respondNode('node-err', '422 · Respond Error', [900, 620], 422),
  ],
  connections: {
    Webhook: {
      main: [[{ node: '1 · Validate & Normalize', type: 'main', index: 0 }]],
    },
    '1 · Validate & Normalize': {
      main: [
        [{ node: '2 · AI Classify & Summarize', type: 'main', index: 0 }],
        [{ node: 'Dead Letter Handler', type: 'main', index: 0 }],
      ],
    },
    '2 · AI Classify & Summarize': {
      main: [
        [{ node: '3 · Route & Persist', type: 'main', index: 0 }],
        [{ node: 'Dead Letter Handler', type: 'main', index: 0 }],
      ],
    },
    '3 · Route & Persist': {
      main: [
        [{ node: '200 · Respond OK', type: 'main', index: 0 }],
        [{ node: 'Dead Letter Handler', type: 'main', index: 0 }],
      ],
    },
    'Dead Letter Handler': {
      main: [[{ node: '422 · Respond Error', type: 'main', index: 0 }]],
    },
  },
  settings: { executionOrder: 'v1' },
  active: false,
  pinData: {},
};

mkdirSync(join(__dirname, 'workflows'), { recursive: true });
const out = join(__dirname, 'workflows', 'ai-message-router.json');
writeFileSync(out, JSON.stringify(workflow, null, 2));
console.log(`✓ workflow written: ${out}`);
console.log(`  nodes: ${workflow.nodes.length}`);
