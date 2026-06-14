#!/usr/bin/env bash
# 测试样例：向本地 n8n webhook 发三类请求，演示分类、路由与死信。
# 用法：先在 n8n 里激活工作流（或用 Test URL），再运行本脚本。
# 注意：激活后路径为 /webhook/inbound-message；测试态为 /webhook-test/inbound-message
set -euo pipefail

URL="${1:-http://localhost:5678/webhook/inbound-message}"
echo "POST -> $URL"
echo

echo "==> 1) 销售线索（应分类 sales_lead → processed.jsonl）"
curl -s -X POST "$URL" -H 'Content-Type: application/json' -d '{
  "channel": "whatsapp",
  "sender": "+1 555 0100",
  "message": "Hi, we are a 30-person logistics company and want to add an AI assistant to our customer portal. What is your pricing and timeline?"
}' | tee /dev/stderr; echo; echo

echo "==> 2) 垃圾信息（应分类 spam → spam.jsonl）"
curl -s -X POST "$URL" -H 'Content-Type: application/json' -d '{
  "channel": "email",
  "sender": "promo@spam.test",
  "message": "CONGRATULATIONS!!! You won a $1000 gift card, click http://bit.ly/x to claim now!!!"
}' | tee /dev/stderr; echo; echo

echo "==> 3) 坏数据：空消息（应触发校验失败 → dead_letter.jsonl, HTTP 422）"
curl -s -X POST "$URL" -H 'Content-Type: application/json' -d '{
  "channel": "telegram",
  "message": ""
}' | tee /dev/stderr; echo; echo

echo "完成。查看落盘结果：data/processed.jsonl / data/spam.jsonl / data/dead_letter.jsonl"
