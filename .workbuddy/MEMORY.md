# Toonflow 项目长期笔记

## 协作拓扑

- 仓库通过局域网裸仓 `lan` 在 A/B 两机间同步；GitHub `origin` 仅作备份兜底。
- A 机：开发工作区 `D:/dev/Toonflow`（WorkBuddy 唯一改代码位置）；部署运行目录 `D:/project/Toonflow`（只跑服务，不直接开发）。
- B 机：从 `lan` 拉取到本机运行目录。
- 裸仓路径 `\\192.168.100.26\git\Toonflow.git`（本机 `D:\git\Toonflow.git`，SMB 共享名 `git`）；裸仓已禁强推/删分支。
- 运行目录计划任务 `ToonflowAutoUpdate` 每 10 分钟 `fetch lan` + `pull --ff-only lan main`，有变更才重建重启；脚本 `.tools/autoUpdate.bat` 用 `%~dp0` 自定位、显式探测 git.exe，脏工作区/失败时写日志跳过。
- 脚本用 `%~dp0` 自定位，不写死用户目录；Skill 只用用户级 `~/.workbuddy/skills`。
- 提交必须由用户确认，禁止自动 `add -A commit`；禁止强推，冲突先 pull 解决。

## 技术栈与运行

- Bun 1.4.3、Vue 3、Vite、Express 5、Element Plus、VueFlow、TypeScript。
- 布局：`apps/server`、`apps/web`、`apps/desktop`、`packages/nodes`、`packages/tools`、`packages/providers`、`packages/multiTenant`。
- 服务端一接口一文件；接口改动后需 `bun run routes` 生成 router.ts。
- 前端构建 `vite build --emptyOutDir false`；节点构建 `bun run build:nodes` 后需同步 `data/nodes/*.umd.js`。
- 本机服务由计划任务 `ToonflowServer` → `startServer.vbs/bat` → 3000 端口隐藏窗口启动，局域网访问地址不变。
- 旧浏览器需要 `Map.groupBy` / ES2023 数组兼容补丁，覆盖 Web 主包与所有节点 UMD。

## 不可触碰的边界

- 未经用户针对具体操作明确确认，禁止删除线上 OSS 对象、数据库记录（含软删除）或 `data/` 运行时文件；修复/构建/发布的授权不含删除。
- 多租户入口保持「正在开发」屏障，除非用户明确要求恢复。
- 本地账号模式下：项目与会话是本地文件（不入库），按账号分目录；每个本地账号独立配置媒体供应商密钥与算力，互不可见。
- 命名小驼峰；Vue 顶层 template→script→style；文件操作统一 `@toonflow/file` 与 `useWorkspaceFiles`。

## 权威文档

- `项目开发与部署文档.md`（实施记录在第 13 章）
- `AGENTS.md`
- `.agent/multiTenantContext.md`、`.agent/multiTenant.md`、`.agent/apiRouterMap.md`
- `docs/development.md`
