#!/usr/bin/env bash
# Run n8n directly with Node (a no-Docker alternative).
# Prerequisites: Node 20 installed, and `cp .env.example .env` with OPENAI_API_KEY set.
set -euo pipefail
cd "$(dirname "$0")"

# -- Use Node 20 (n8n's supported version) --
if [ -d /opt/homebrew/opt/node@20/bin ]; then
  export PATH="/opt/homebrew/opt/node@20/bin:$PATH"
fi

# -- Load secrets from .env --
if [ -f .env ]; then
  set -a; . ./.env; set +a
fi

# -- Key switches: allow Code nodes to require built-ins + read env vars --
export NODE_FUNCTION_ALLOW_BUILTIN="crypto,fs,path"
export NODE_FUNCTION_ALLOW_EXTERNAL="*"
export N8N_BLOCK_ENV_ACCESS_IN_NODE="false"
export N8N_SECURE_COOKIE="false"
export N8N_RUNNERS_ENABLED="true"
export DATA_DIR="$(pwd)/data"
export OPENAI_MODEL="${OPENAI_MODEL:-gpt-4o-mini}"

mkdir -p "$DATA_DIR"
echo "DATA_DIR=$DATA_DIR"
echo "starting n8n on http://localhost:5678 ..."
exec n8n start
