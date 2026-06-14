# AI Message Router — production-grade n8n workflow

A self-hosted **n8n** workflow that ingests inbound messages over a webhook, uses an
LLM to **classify + summarize** them, routes them by category, and persists results —
with the reliability plumbing that separates production systems from drag-and-drop demos:
**input validation, idempotency keys, a cost cap, timeouts, exponential-backoff retries,
structured-output fallback, and a dead-letter queue.**

> Built to show the part most no-code automation builders can't: when the visual nodes
> hit a wall, the logic drops into **Code nodes (JavaScript)** with real error handling.

---

## Architecture

```
                                   ┌──────────────────────────────┐
 POST /webhook/inbound-message ──► │ Webhook                      │
                                   └──────────────┬───────────────┘
                                                  ▼
                            ┌─────────────────────────────────────┐
                            │ 1 · Validate & Normalize            │  schema check + sha256 idempotency key
                            └───────────┬─────────────────┬───────┘
                                  (ok)  ▼          (error) ▼
                  ┌──────────────────────────────┐   ┌─────────────────────────┐
                  │ 2 · AI Classify & Summarize  │   │ Dead Letter Handler     │
                  │   cost cap · timeout         │   │  → data/dead_letter.jsonl│
                  │   retry w/ backoff           │   └────────────┬────────────┘
                  │   JSON-output fallback       │                ▼
                  └───────────┬───────────┬──────┘     ┌─────────────────────┐
                        (ok)  ▼     (error)└──────────► │ 422 · Respond Error │
                  ┌──────────────────────────────┐     └─────────────────────┘
                  │ 3 · Route & Persist          │  spam → spam.jsonl
                  │   by classification.category │  else → processed.jsonl
                  └───────────┬──────────────────┘
                        (ok)  ▼
                  ┌──────────────────────────────┐
                  │ 200 · Respond OK             │  returns {category, priority, cost, ...}
                  └──────────────────────────────┘
```

Every failing item (bad input, exhausted LLM retries, write failure) is captured in the
**dead-letter queue** with its error and metadata — nothing is silently dropped.

---

## What makes it production-grade

| Concern | How it's handled | Where |
|---|---|---|
| **Bad input** | Schema validation; empty/garbage rejected at the door | `01-validate-and-normalize.js` |
| **Duplicate delivery** | `sha256(channel:message)` idempotency key | `01-validate-and-normalize.js` |
| **Runaway LLM cost** | Hard input-token cap + per-call cost estimate | `02-ai-classify-and-summarize.js` |
| **Network/rate-limit flakiness** | 3× retry with exponential backoff (0.5s→1s→2s) + timeout | `02-ai-classify-and-summarize.js` |
| **Model returns bad JSON** | `json_object` response format + parse fallback to `other` | `02-ai-classify-and-summarize.js` |
| **Unrecoverable failures** | Error outputs → dead-letter queue with metadata | `04-dead-letter-handler.js` |
| **Routing** | Category-based fan-out (swap file writes for CRM/Sheets/Slack) | `03-route-and-persist.js` |

---

## Run it locally (Docker)

Prerequisites: Docker (or a Docker-compatible runtime such as `colima`) and an OpenAI API key.

```bash
# 1. configure secrets
cp .env.example .env
# edit .env and set OPENAI_API_KEY

# 2. start n8n
docker compose up -d

# 3. open the editor
open http://localhost:5678      # create a local owner account on first run
```

Then in the n8n editor:

1. **Workflows → ⋯ → Import from File** → select `workflows/ai-message-router.json`.
2. Click **Active** (top-right) to enable the production webhook
   (`/webhook/inbound-message`), or use **Execute workflow** + the Test URL while editing.

```bash
# 4. fire the sample requests (sales lead / spam / malformed)
./test/sample-requests.sh
# inspect results
cat data/processed.jsonl data/spam.jsonl data/dead_letter.jsonl
```

> The workflow JSON is generated from the readable Code-node sources in `code-nodes/`.
> After editing any of those, regenerate it with: `node build-workflow.mjs`.

### Alternative: run without Docker (Node 20)

No Docker? Run n8n directly on Node 20 (n8n's supported LTS):

```bash
cp .env.example .env          # set OPENAI_API_KEY
node build-workflow.mjs       # (re)generate the workflow JSON
n8n import:workflow --input="$PWD/workflows/ai-message-router.json"
./run-local.sh                # sets the required env vars and starts n8n
```

`run-local.sh` exports the same Code-node permissions the Docker image gets
(`NODE_FUNCTION_ALLOW_BUILTIN`, `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`, `DATA_DIR`),
loads `.env`, and starts n8n on `http://localhost:5678`.

---

## Example response

```json
{
  "status": "ok",
  "idempotencyKey": "9f3a1c0b7e2d4a85",
  "category": "sales_lead",
  "priority": "high",
  "routedTo": "crm_queue",
  "summary": "30-person logistics company wants an AI assistant for their portal; asks pricing and timeline.",
  "estCostUsd": 0.000042
}
```

---

## Project layout

```
n8n-ai-message-router/
├─ docker-compose.yml          # self-hosted n8n (allows Code-node require + env access)
├─ build-workflow.mjs          # injects code-nodes/*.js → workflows/*.json
├─ workflows/
│  └─ ai-message-router.json   # importable n8n workflow (generated)
├─ code-nodes/                 # readable source for each Code node
│  ├─ 01-validate-and-normalize.js
│  ├─ 02-ai-classify-and-summarize.js
│  ├─ 03-route-and-persist.js
│  └─ 04-dead-letter-handler.js
├─ test/sample-requests.sh     # curl examples (lead / spam / malformed)
└─ data/                       # runtime output (gitignored)
```

---

## Extending to a real client setup

- Replace `03-route-and-persist.js`'s file writes with n8n's **Google Sheets / HubSpot /
  Slack / Airtable** nodes (or keep the Code node and call their APIs directly).
- Point the webhook at a real channel (WhatsApp Cloud API, Telegram, an email parser, a
  website form) — only the trigger changes; the reliability core stays the same.
- Swap the model via the `OPENAI_MODEL` env var; the cost estimate updates per call.
