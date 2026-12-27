# OA MVP 第 4 批：开放接口与外部系统集成实施计划

本批次依据 `docs/specifications/oa-mvp-user-requirements.md` 第 3.5 节与总路线图第 4 批规划，为企业 OA 系统补齐完整的**外部系统开放接口（Open API）与终审结果 Webhook 回调**能力。

---

## 一、核心目标与边界

1. **API 鉴权与密钥管理（`/admin/integrations`）**
   - OA 管理员可在后台为 ERP、CRM、HR 等外部业务系统创建专属接入应用，生成 `oa_live_<48位hex>` 格式 API Key 与 `whsec_<48位hex>` 格式 Webhook 签名密钥。
   - 数据库仅存储 API Key 的前缀（脱敏展示）与 SHA-256 哈希，创建或轮换时明文仅展示一次；支持启停、轮换密钥、按业务模板白名单授权。
2. **外部系统发起流程与附件接入（`POST /api/v1/workflows`）**
   - 支持 `Authorization: Bearer <API_KEY>` 或 `X-OA-API-Key` 鉴权。
   - 支持传入外部业务单号（`externalBizId`）、发起人（`creatorEmail` 或 `creatorProfileId`）、模板键（默认 `general_document`）、标题、富文本/纯文本正文、紧急程度、业务表单字段（`formData`）、自定义审批步骤（支持串行 / 并行 / 会签及审批人邮箱或 ID，自动编译为标准 BPM 图）、抄送人与可选单据级回调地址（`callbackUrl`）。
   - 支持两种请求格式接入附件：`application/json`（`attachments` Base64 数组）与 `multipart/form-data`（`payload` JSON + 多个 `files` 二进制附件），复用 `oa-attachments` 私有桶与 MIME/大小白名单。
   - 原子事务创建公文并自动启动 BPM 流程流转。
3. **幂等与防重试机制**
   - 强制或按需识别请求头 `Idempotency-Key`（支持在请求体传 `idempotencyKey` 兜底）。
   - 同一外部应用 + 同一 `Idempotency-Key`：若请求载荷 SHA-256 哈希一致，直接返回首次响应（附带响应头 `X-Idempotent-Replayed: true`），绝不重复建单；若载荷不一致，返回 `409 Conflict` 明确提示幂等键冲突。
4. **流程状态查询接口（`GET /api/v1/workflows/[id]`）**
   - 外部系统可凭自身 API Key 查询本系统发起公文的实时审批状态、当前节点、审批记录、流程轨迹与附件列表，严格隔离跨应用访问。
5. **终审结果 Webhook 回调与重试治理**
   - 公文终审通过（`approved`，事件 `workflow.approved`）或驳回退回起草（事件 `workflow.rejected`）时，自动向外部系统配置的回调地址发送 POST JSON 回调。
   - 请求头携带 `X-OA-Event`、`X-OA-Delivery-Id`、`X-OA-Timestamp`、`X-OA-Signature: sha256=<HMAC-SHA256>`，供外部系统验签防篡改。
   - 全量记录投递日志（`external_webhook_deliveries`：HTTP 状态码、响应摘要、耗时、错误原因、重试次数），支持自动短退避重试、管理员后台一键手动重推与一键发送测试回调。

---

## 二、数据库变更（迁移 `20260525_0023_open_api_and_webhooks.sql`）

- 新增表 `public.external_api_clients`、`public.external_idempotency_keys`、`public.external_webhook_deliveries`（全部启用 RLS，仅 OA 管理员只读/管理，`service_role` 执行服务端开放接口）。
- 为 `public.documents` 新增 `external_client_id`、`external_biz_id`、`external_callback_url` 溯源列。
- 新增仅限 `service_role` 调用的原子建单并启动流程 RPC `public.service_create_and_start_external_document`。

---

## 三、验证与验收标准

1. 单元测试覆盖：API Key 生成/哈希、HMAC-SHA256 签名与验签、幂等重放与冲突拦截、外部流程发起与附件校验、Webhook 回调投递与重试、迁移 `0023` 结构断言。
2. `pnpm run lint`、`pnpm run typecheck`、`pnpm test -- --run`、`pnpm run build` 全量通过。
3. 本地真实全栈端到端验收：
   - 管理后台 `/admin/integrations` 创建外部应用、获取 API Key 与 Webhook Secret；
   - 使用真实 HTTP 请求调用 `POST /api/v1/workflows`（带 `Idempotency-Key`、表单字段、自定义审批节点、Base64 附件与本地真实 Webhook 接收端）；
   - 重复发送同一 `Idempotency-Key` 验证幂等返回同一 `documentId` 且 `X-Idempotent-Replayed: true`，换载荷验证 `409`；
   - 走完 OA 真实审批终审，验证本地 Webhook 接收端收到带合法 `X-OA-Signature` 的 `workflow.approved` 回调且验签通过；
   - 管理后台查看投递日志为「成功」并验证手动重推与测试回调，验收后清理临时 QA 数据。
