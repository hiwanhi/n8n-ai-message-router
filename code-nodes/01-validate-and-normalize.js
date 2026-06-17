// (1) Validate & Normalize (n8n Code node, Run Once for Each Item)
// Purpose: stop dirty data at the pipeline entrance and produce an idempotency key,
//          so downstream is never polluted by bad input or duplicate processing.
// Note: this file is a source snippet injected into the n8n workflow; it relies on
//       the n8n runtime globals ($json / require) and does not run as a standalone script.
const crypto = require('crypto');

// The webhook puts the POST body in the `body` field; also accept raw JSON.
const body = $json.body ?? $json;

// -- Required-field check: missing body throws -> error output -> dead-letter queue --
const text = (body.message ?? body.text ?? '').toString().trim();
if (!text) {
  throw new Error('VALIDATION_FAILED: empty "message" field');
}
const channel = (body.channel ?? 'unknown').toString().toLowerCase();

// -- Normalize + idempotency key: the same message delivered twice is not processed twice --
const normalized = text.replace(/\s+/g, ' ').slice(0, 8000); // guard against over-long input
const idempotencyKey = crypto
  .createHash('sha256')
  .update(`${channel}:${normalized}`)
  .digest('hex')
  .slice(0, 16);

return {
  idempotencyKey,
  channel,
  sender: body.sender ?? null,
  receivedAt: new Date().toISOString(),
  rawLength: text.length,
  message: normalized,
};
