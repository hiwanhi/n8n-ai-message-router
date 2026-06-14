#!/usr/bin/env bash
# 本地直接用 Node 运行 n8n（无需 Docker 的备选方式）。
# 前置：已安装 Node 20（本机用 brew node@20），并 cp .env.example .env 填好 OPENAI_API_KEY。
set -euo pipefail
cd "$(dirname "$0")"

# —— 使用 Node 20（n8n 官方支持版本）——
if [ -d /opt/homebrew/opt/node@20/bin ]; then
  export PATH="/opt/homebrew/opt/node@20/bin:$PATH"
fi

# —— 加载 .env 里的密钥 ——
if [ -f .env ]; then
  set -a; . ./.env; set +a
fi

# —— 关键开关：允许 Code 节点 require 内置模块 + 读环境变量 ——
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
