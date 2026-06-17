#!/usr/bin/env bash
# Sample tests: send three kinds of requests to the local n8n webhook to demonstrate
# classification, routing, and the dead-letter queue.
# Usage: first activate the workflow in n8n (or use the Test URL), then run this script.
# Note: when active the path is /webhook/inbound-message; in test mode it's /webhook-test/inbound-message
set -euo pipefail

URL="${1:-http://localhost:5678/webhook/inbound-message}"
echo "POST -> $URL"
echo

echo "==> 1) Sales lead (should classify as sales_lead -> processed.jsonl)"
curl -s -X POST "$URL" -H 'Content-Type: application/json' -d '{
  "channel": "whatsapp",
  "sender": "+1 555 0100",
  "message": "Hi, we are a 30-person logistics company and want to add an AI assistant to our customer portal. What is your pricing and timeline?"
}' | tee /dev/stderr; echo; echo

echo "==> 2) Spam (should classify as spam -> spam.jsonl)"
curl -s -X POST "$URL" -H 'Content-Type: application/json' -d '{
  "channel": "email",
  "sender": "promo@spam.test",
  "message": "CONGRATULATIONS!!! You won a $1000 gift card, click http://bit.ly/x to claim now!!!"
}' | tee /dev/stderr; echo; echo

echo "==> 3) Bad data: empty message (should fail validation -> dead_letter.jsonl, HTTP 422)"
curl -s -X POST "$URL" -H 'Content-Type: application/json' -d '{
  "channel": "telegram",
  "message": ""
}' | tee /dev/stderr; echo; echo

echo "Done. Check the output files: data/processed.jsonl / data/spam.jsonl / data/dead_letter.jsonl"
