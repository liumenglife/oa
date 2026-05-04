# AI Agent 开发与测试规范

## 基本原则

本项目采用 AI Agent 驱动开发。

默认开发工具包括但不限于：

- Claude Code
- OpenCode
- gstack

本项目不以 Playwright 作为默认 E2E 工具。

AI Agent 必须优先使用：

- 单元测试验证核心逻辑
- TypeScript 类型检查验证结构正确性
- gstack 验证真实页面和用户流程

## 验证命令执行策略

默认执行：

```bash
npm run typecheck
npm run test
```

仅在以下情况执行：

```bash
npm run build
```

- 修改构建配置
- 修改路由结构
- 修改入口文件
- 修改依赖
- 修改环境变量
- 修改框架配置（Next.js / Vite / Astro / Nuxt）
- 修改 server/client 边界
- 提交 PR 前
- 发布前
- 用户明确要求

规则：

- 小改：`typecheck` + `test` + `gstack`
- 大改：`typecheck` + `test` + `build` + `gstack`
- 发布：`typecheck` + `test` + `build` + `gstack:qa/canary`

## 单元测试规范

使用：

- Vitest
- Jest

必须覆盖：

- 纯函数
- 权限判断
- 表单校验
- 价格计算
- 日期处理
- 状态转换
- 数据转换
- API 参数组装
- 核心业务规则
- 修复过的逻辑 bug

禁止：

- 使用 Playwright
- 依赖 gstack 作为主验证

## gstack 使用规范

默认 Web 验证方式：

```text
/gstack:browse
/gstack:qa
/gstack:qa-only
```

使用范围：

- 页面是否能打开
- 控制台是否报错
- 按钮是否可点击
- 表单是否可提交
- 路由跳转
- UI 是否错位
- 加载状态
- 核心流程
- 响应式布局

只检查不修改：

```text
/gstack:qa-only
```

上线后：

```text
/gstack:canary
```

## Playwright 使用规范

默认禁止新增。

仅在满足全部条件时允许：

1. 核心业务流程
2. 失败影响严重
3. 必须 CI 阻断
4. 需要强断言
5. 其他手段不足

适用：

- 登录
- 支付
- 订单
- 权限
- OAuth
- 核心提交流程

不适用：

- UI 检查
- 文案
- 样式
- 普通按钮
- 探索测试
- 边角流程

## AI Agent 工作流

修改后执行：

```bash
npm run typecheck
npm run test
```

然后执行：

```text
/gstack:browse
/gstack:qa
```

## Bug 修复规则

- 逻辑 bug：补单元测试。
- 页面 bug：gstack 验证。
- 关键流程反复坏：才用 Playwright。

## 禁止事项

- 默认新增 Playwright
- 用 Playwright 做普通测试
- 用 gstack 替代单元测试
- 为覆盖率写大量慢测试

## 最终策略

- 核心逻辑：Vitest / Jest
- 类型检查：TypeScript
- 页面验证：gstack
- 流程验证：gstack
- 发布检查：gstack
- 强回归：Playwright（极少）

Playwright 是例外。

gstack 是默认。

单元测试是核心保障。
