// ① 校验 & 归一化（n8n Code 节点 · Run Once for Each Item）
// 作用：把脏数据挡在管道入口，生成幂等键，避免下游被坏输入污染或重复处理。
// 说明：本文件是注入 n8n 工作流的源码片段，依赖 n8n 运行时全局（$json / require），
//       不作为独立 Node 脚本运行。
const crypto = require('crypto');

// webhook 把 POST body 放在 body 字段；兼容直接传 json 的情况
const body = $json.body ?? $json;

// —— 必填校验：缺正文直接抛错 → 走错误输出进死信队列 ——
const text = (body.message ?? body.text ?? '').toString().trim();
if (!text) {
  throw new Error('VALIDATION_FAILED: empty "message" field');
}
const channel = (body.channel ?? 'unknown').toString().toLowerCase();

// —— 归一化 + 幂等键：同一条消息重复投递不会被处理两次 ——
const normalized = text.replace(/\s+/g, ' ').slice(0, 8000); // 防超长输入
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
