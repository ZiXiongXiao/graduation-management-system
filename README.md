# 毕业审核管理系统

---


> **重要提示**：请务必阅读「换机部署（新电脑 / 新服务器第一次跑）」章节，确保在新环境中正确配置。所有环境相关的配置均通过 `.env` 文件管理，**切勿将包含真实连接信息的 .env 提交到版本库**。

### 技术栈

- **后端**：Node.js + TypeScript + Express + MongoDB
- **前端**：React + TypeScript + Vite
- **数据库**：MongoDB 6.x（副本集支持）
- **部署**：Docker Compose（见下文「Docker 一键部署」）


基于 **Node.js + TypeScript + Express + MongoDB** 的微专业结业管理系统，支持 Excel (xlsx) 数据导入、学生管理、课程管理、结业筛选与规则引擎等核心功能。系统采用前后端分离架构，后端提供稳定的 HTTP API，前端使用 React + Vite 构建管理界面。

## 环境要求

- **Node.js**：≥ 18（与根目录 `package.json` 的 `engines` 一致；推荐当前 LTS，如 20.x）
- **MongoDB**
  - **本机/自建**：安装 [MongoDB Community Server](https://www.mongodb.com/docs/manual/installation/)，默认连接串 `mongodb://127.0.0.1:27017`。服务端使用官方 **Node.js 驱动** **`mongodb`** **^6.x**，与 **MongoDB Server 4.4+** 兼容；**建议 Server 6.0 或 7.x**，便于与当前驱动特性、索引行为对齐。
  - **Atlas 或其它主机**：把连接串整段写入下面 `.env` 的 `MONGODB_URI`（含用户名密码、副本集、`tls=true` 等），**不要**把真实 URI 提交进 Git。

仓库内无任何「绑定某台机器硬件」的提交项；**与机器/环境相关的只有本机** **`.env`** **文件**（**根目录** `.gitignore` 已忽略）。换电脑后重新复制 `.env.example` 再改即可。

# 注：重新构建的脚本

可以按你现在怎么跑应用分两种情况说。

1. 开发模式（Vite + 后端分开跑）
   终端在项目根目录 sy-v5：
   只跑前端：npm run dev:web（或 npm run dev --prefix web）
   浏览器打开 Vite 提示的地址（本仓库默认为 `http://127.0.0.1:5179`，见 `web/vite.config.ts`），保存代码会自动热更新；界面仍显示旧版时可 **Ctrl+F5** 强刷。
2. “打包后”给 Node 一起托管（server 读 web/dist）
   server/index.ts 里会在存在 web/dist 时用 Express 静态托管。部署步骤：

在 sy-v5 根目录执行：
npm run build:web
会在 web/dist 生成静态文件。
重启 Node 后端（停掉旧进程再启动）：
npm run start（或你平时用的 tsx server/index.ts / node ...）
浏览器访问你后端绑定的地址（`.env` 中 `PORT` 默认多为 **5019**，被占用时可能自动递增，以控制台输出为准），必要时 **Ctrl+F5** 强刷。
可选：一次检查前后端类型（不产出前端包）：根目录 npm run build:all（先 build:web 再后端 tsc）。

若提示找不到 npm
说明当前终端没把 Node 加进 PATH，需要：

用 Node 安装目录下的 npm.cmd，或
在 “Node.js 命令提示符” / VS Code 已选 Node 的终端 里再执行上述命令。
如果你说一下现在是 只开 Vite 还是 只开 npm run start，我可以按你的启动方式写成一条固定命令清单。

## 换机部署（新电脑 / 新服务器第一次跑）

1. 安装 **Node.js ≥ 18**、**MongoDB**（或准备 Atlas 连接串）。
2. `git clone <你的远端仓库地址>` 后进入本目录：
   ```powershell
   cd sy-v5
   ```
3. 从模板生成本机配置（**不要**把生成的 `.env` 提交到 Git）：
   ```powershell
   copy .env.example .env
   ```
4. 用编辑器打开 `.env`，按新环境修改（见下表）。**每台机器一份**，远端服务器换硬件后同样重复步骤 3–4。
5. **安装依赖（新设备必读：根目录与 `web` 各装一次）**并启动 API：
   ```powershell
   npm install
   npm install --prefix web
   npm run dev
   ```
   等价写法：在根目录执行完 `npm install` 后，再 **`cd web`**，执行 **`npm install`**，然后 `cd ..` 回到根目录。仅装根目录**无法**运行/构建前端。
6. 仅前端开发时（Vite 会把 `/api` 代理到本机 API；若上一步已安装 `web` 依赖则无需重复）：
   ```powershell
   npm run dev:web
   ```
   若你改了 API 的 `PORT`，请同步修改 `web/vite.config.ts` 里 `server.proxy["/api"].target` 的端口，或在 `web/` 下使用环境变量 **`VITE_API_URL`**（例如生产构建指向同源或其它域名，见 `web/src/api/client.ts`）。

**常见「换机」变量说明**

| 变量                 | 与机器/部署的关系                                                            |
| -------------------- | ---------------------------------------------------------------------------- |
| `MONGODB_URI`        | 新机器上 Mongo 监听地址或 Atlas 连接串，**随环境而变**                       |
| `MONGODB_DB`         | 库名；可与旧机相同以便迁移数据，或新机用新库名做干净环境                     |
| `PORT` / `BIND_HOST` | 本机端口冲突或需要局域网访问时调整；`BIND_HOST=0.0.0.0` 时注意安全组与防火墙 |
| `ADMIN_CLEAR_TOKEN`  | 可选；生产建议设置，且仅保存在部署环境密钥中，**勿入库**                     |
| `PORT_RETRY_COUNT`   | 纯开发体验，与硬件无关                                                       |

## Git：把代码更新推送到远端（避免把本机配置推进仓库）

1. **不要**使用不加分辨的 `git add .` 把仓库根目录里的 **`.env`**、**`key`** **/** **`key.pub`**、大体积 **`.zip`** **/ 测试数据**、参考用 **`Ctrip/`** 等一并提交（除非你明确希望它们进版本库）。
2. 建议在**仓库根目录**（例如 `D:\sy-v5`）选择性添加业务路径，例如：
   ```powershell
   cd D:\sy-v5
   git add server web scripts README.md package.json package-lock.json
   git status
   ```
   确认列表中**没有** `.env`、`node_modules`、`web/dist` 等（根目录 `.gitignore` 已忽略前两者与构建产物）。
3. 首次若根目录从未跟踪过该子目录，按需 `git add` 其它**确定要共享**的路径；`git commit -m "描述本次改动"` 后 `git push origin master`（分支名以你远端为准）。

**原则**：模板用 **`.env.example`** 入库；真实连接串、Token、本机 IP/端口策略用 **`.env`** 留在各机器本地或通过部署平台注入。

## Docker 一键部署（推荐换机 / 生产试运行）

无需本机安装 Node、Mongo；**历史库先 dump，启动时自动 restore**，不必在 Web「数据导入」里重导 Excel。

1. **在有数据的机器**（库名 `micro_grad_app19`）导出种子：

   ```powershell
   npm run docker:dump
   ```

   生成 `docker-deploy/mongo-seed/micro_grad_app19/`（请一并拷贝到新机器）。

2. **在新机器**（已安装 Docker Desktop，Compose v2+）：

   ```powershell
   copy docker-deploy\.env.docker.example docker-deploy\.env.docker
   npm run docker:up
   ```

   或：`docker compose up -d --build`

3. 浏览器打开 **http://127.0.0.1:6019**（端口见 `docker-deploy/.env.docker` 的 `PORT`）。

详细说明、强制覆盖库、备份恢复：见 **`docker-deploy/README.md`**。

---

## 快速开始（本机开发）

**新电脑 / 新克隆仓库后**：先在**项目根目录**执行 `npm install`，再必须为 **`web/` 前端子项目**执行一次 `npm install`（在 `web` 目录下执行，或在根目录执行 `npm install --prefix web`）。漏装 `web` 会导致 `npm run dev:web`、`npm run build:web` 报错。

```powershell
cd sy-v5
copy .env.example .env   # 按需编辑 PORT、MONGODB_URI、MONGODB_DB
npm install
npm install --prefix web
# 或：cd web → npm install → cd ..
npm run dev
```

开发命令 `npm run dev` 使用 `tsx watch`：改代码会自动重启。服务端在退出时会**关闭 HTTP 并断开 Mongo**，减少「端口仍被占用」的情况。

## 系统架构与子模块

### 1. 后端服务 (`server/`)

后端采用 Express 框架构建 RESTful API，负责数据处理、业务逻辑和数据库交互。

- **`server/index.ts`**：应用入口，配置 Express 中间件、路由和数据库连接；若存在 **`web/dist`**，**`GET /`** 优先返回 SPA 的 **`index.html`**（否则返回 JSON 形式的 API 索引，与线上「一体化托管」一致）
- **`server/config/`**：配置文件目录
  - `collections.ts`：MongoDB 集合名称配置
  - `db.ts`：数据库连接与初始化
- **`server/routes/`**：API 路由定义
  - `v1Admin.ts`：管理员相关接口（如清空数据）
  - `v1Audit.ts`：审计日志接口
  - `v1Graduation.ts`：结业规则与快照接口
  - `v1Import.ts`：Excel 数据导入接口
  - `v1Students.ts`：学生管理与筛选接口
- **`server/services/`**：业务逻辑服务
  - `auditLog.ts`：审计日志服务
  - `competitionImport.ts`：竞赛数据导入服务
  - `courseGradebookImport.ts`：课程成绩导入服务
  - `ensureIndexes.ts`：MongoDB 索引管理
  - `graduatedStudentsImport.ts`：往届结业生导入服务
  - `graduationSnapshot.ts`：结业评估快照服务
  - `studentFilterMatch.ts`：学生筛选匹配服务
- **`server/lib/`**：工具库
  - `auth.ts`：认证相关工具
  - `courseGradebookParse.ts`：课程成绩解析工具
  - `filenameUtf8.ts`：文件名 UTF-8 编码处理
- **`server/types/`**：TypeScript 类型定义
  - `auth.ts`：认证相关类型
  - `domain.ts`：领域模型类型
  - `graduation.ts`：结业相关类型
- **鉴权与用户（写入接口）**：首次连接数据库会 **`ensureDefaultAdmin`**（默认账号见 `server/lib/auth.ts`，生产务必修改）。**`POST /api/v1/import/xlsx`**、开课信息修补、成绩批量增删改等 **写入类** 路由会校验请求头 **`X-Actor-Username`**、**`X-Actor-Role`** 是否与 **`users`** 集合中 **`status: "active"`** 的记录一致，否则返回 **401**（`请先登录并通过审批`）。**删除整门课程及全体选课**（**`POST /api/v1/courses/offering/delete`**）仅 **`admin`**。

### 2. 前端应用 (`web/`)

前端使用 React + TypeScript + Vite 构建，提供直观的管理界面。

- **`web/src/App.tsx`**：前端应用根组件
- **`web/src/layout/`**：布局组件
  - `AppLayout.tsx`：主布局，包含侧边导航
- **`web/src/pages/`**：页面组件
  - `AdminPage.tsx`：管理员页面
  - `AuditLogPage.tsx`：审计日志页面
  - `CoursesPage.tsx`：课程管理页面
  - `FilterPage.tsx`：结业筛选页面
  - `GraduationPage.tsx`：结业规则与快照页面
  - `HomePage.tsx`：首页
  - `ImportPage.tsx`：数据导入页面
  - `LoginPage.tsx`：登录页面
  - `StatsPage.tsx`：统计页面
  - `StudentDetailPage.tsx`：学生详情页面
  - `StudentsPage.tsx`：学生列表页面
- **页面能力（与当前后端对齐）**：**结业筛选**（`FilterPage.tsx`）支持 **微专业 / 产业教育项目**（`programKind`）、筛选标题与展示届 **`filterYear`**（自由文本）、**竞赛截止日期 / 课程学期上限 / 及格分数线**（与历史条件一并保存）、课程 **必修/选修** 分类（`selectedCourses`）、**门数/学分** 门槛及 **`courseThresholdLogic`（AND/OR）**、**「任意竞赛记录」**（`competitionAnyRecord`）、从 **`GET /api/v1/catalog/industry-program-presets`** 加载预设标题，以及将当前结果提交 **`POST /api/v1/students/filter/export`** 在服务端生成 **xlsx**（默认 **`exports/`**）。**课程管理**（`CoursesPage.tsx`）在登录后可 **编辑开课目录**（课名、学分、微班级/合班标记、课号变更）并 **批量修改成绩 / 批量删除选课**；**管理员**可 **删除整门课及全体选课**。**数据导入**（`ImportPage.tsx`）的 xlsx 上传走鉴权后的导入接口（须先登录）。
- **`web/src/api/`**：API 客户端
  - `client.ts`：HTTP 请求封装
- **`web/src/session.ts`**：会话管理（演示用）
- **`web/src/styles/`**：样式文件
  - `global.css`：全局样式

### 3. 数据目录 (`数据/`)

存放原始 Excel 等数据文件。**命令行一键导入**仅递归读取 **`数据/待导入/拆分结果/`** 下全部 `.xlsx`（按课程拆分的成绩单），不导入竞赛与往届名单（请用管理端或 API）。

### 4. 测试与参考数据（`test_data/` 与 `数据/`）

- **当前仓库主数据**：业务 Excel 与归档放在 **`数据/`**——**`数据/待导入/`** 为规范化导入树（含 **`拆分结果/`**、**`往届毕业生名单/`** 等），**`数据/raw-data/`** 为历史归档与教务处导出副本（若干 Python 辅助脚本的默认源路径指向此处）。
- **`test_data/`**：早期文档或前端提示中的示例路径；若本地克隆后**没有**该目录，以 **`数据/`** 下实际文件为准。用于自测时可关注：按学期分类的学生数据、往届毕业生名单、拆分后的课程成绩表、竞赛获奖信息等是否已在 `数据/待导入/` 或 `数据/raw-data/` 中就位。

## 项目目录结构

```
sy-v5/                                    # 项目根目录
│
├── .env                                   # 本机环境配置（包含敏感信息，切勿提交到 Git）
├── .env.example                           # 环境配置模板
├── package.json                           # 根目录依赖与脚本定义
├── tsconfig.json                          # TypeScript 根配置
│
├── server/                                # 后端服务（Express + MongoDB）
│   ├── index.ts                           # 服务入口：Express 配置、路由挂载、数据库连接
│   ├── config/                            # 配置目录
│   │   ├── collections.ts                 # MongoDB 集合名称常量定义
│   │   └── db.ts                          # 数据库连接管理与连接池配置
│   ├── routes/                            # API 路由层
│   │   ├── v1Admin.ts                     # 管理员接口（清空数据等）
│   │   ├── v1Audit.ts                     # 审计日志查询
│   │   ├── v1Graduation.ts                # 结业规则与快照管理
│   │   ├── v1Import.ts                    # Excel 数据导入接口
│   │   └── v1Students.ts                  # 学生查询与筛选接口
│   ├── services/                          # 业务逻辑层
│   │   ├── auditLog.ts                    # 审计日志写入服务
│   │   ├── competitionImport.ts           # 竞赛数据导入实现
│   │   ├── courseGradebookImport.ts       # 课程成绩导入实现
│   │   ├── ensureIndexes.ts               # MongoDB 索引创建与维护
│   │   ├── graduatedStudentsImport.ts     # 往届结业生名单导入
│   │   ├── graduationSnapshot.ts          # 结业评估快照服务
│   │   └── studentFilterMatch.ts          # 学生筛选匹配逻辑
│   ├── lib/                               # 工具库
│   │   ├── auth.ts                        # 认证授权工具
│   │   ├── courseGradebookParse.ts        # 课程成绩 Excel 解析
│   │   └── filenameUtf8.ts                # 文件名编码处理（解决 multipart 中文乱码）
│   └── types/                             # TypeScript 类型定义
│       ├── auth.ts                        # 认证相关类型
│       ├── domain.ts                      # 领域模型类型（学生、课程、竞赛等）
│       └── graduation.ts                  # 结业相关类型
│
├── web/                                   # 前端应用（React + Vite + TypeScript）
│   ├── package.json                       # 前端依赖定义
│   ├── tsconfig.json                      # 前端 TypeScript 配置
│   ├── tsconfig.node.json                 # Vite 配置文件类型
│   ├── vite.config.ts                     # Vite 构建配置（API 代理、路径别名等）
│   ├── index.html                         # HTML 入口文件
│   └── src/                               # 前端源码
│       ├── main.tsx                       # React 应用入口
│       ├── App.tsx                        # 根组件与路由配置
│       ├── session.ts                     # 会话管理（localStorage 存储）
│       ├── api/                           # API 客户端
│       │   └── client.ts                  # HTTP 请求封装（axios/fetch 封装）
│       ├── layout/                        # 布局组件
│       │   └── AppLayout.tsx              # 侧边栏导航布局
│       ├── pages/                         # 页面组件
│       │   ├── LoginPage.tsx              # 登录页面
│       │   ├── HomePage.tsx               # 首页/统计摘要
│       │   ├── ImportPage.tsx             # 数据导入页面
│       │   ├── StudentsPage.tsx           # 学生列表页面
│       │   ├── StudentDetailPage.tsx      # 学生详情页面
│       │   ├── CoursesPage.tsx            # 课程管理页面
│       │   ├── FilterPage.tsx             # 结业筛选页面
│       │   ├── GraduationPage.tsx         # 结业规则与快照页面
│       │   ├── AuditLogPage.tsx           # 审计日志页面
│       │   ├── StatsPage.tsx              # 统计分析页面
│       │   ├── AdminPage.tsx              # 管理员页面
│       │   └── PlaceholderPage.tsx        # 占位页面
│       └── styles/                        # 样式文件
│           └── global.css                 # 全局样式
│
├── scripts/                               # 辅助脚本（Node / Python）
│   ├── import-test-data.ts                # 一键导入：`数据/待导入/拆分结果` → Mongo
│   ├── dedupe_pending_import_excel.py     # 「数据/待导入」与 raw 副本对比去重
│   ├── validate_gradebook_xlsx.py         # 校验单课 xlsx 是否与后端解析逻辑一致
│   ├── split_2025_autumn_workbook.py      # 2025 秋总表按 Sheet 拆至拆分结果目录
│   ├── split_2026_spring_workbook.py      # 2026 春总表按 Sheet 拆至拆分结果目录
│   └── fill_empty_grades_2026_spring.py   # 拆分目录内成绩占位填充（辅助）
│
├── docker-deploy/                         # Docker 等容器化部署参考
│
├── 数据/                                   # Excel 与归档（勿提交敏感配置）
│   ├── 待导入/                            # **规范导入树**：页面/API 与命令行约定的主入口
│   │   ├── 拆分结果/                      # **`npm run import:test` 递归读取**：按课程拆分的成绩 xlsx
│   │   ├── 往届毕业生名单/                # 往届名单 xlsx（通常走「数据导入」页）
│   │   └── *.xlsx                         # 竞赛表、按学期总表等（按文档类型导入）
│   └── raw-data/                          # 历史归档、导出副本（脚本默认源路径常指向此树）
│
└── soul/                                  # 设计文档与会议记录
    ├── 开会注释.txt                       # 会议讨论要点
    └── 数院学生结业管理软件功能.docx       # 功能需求文档
```

**目录功能说明**：

| 目录/文件      | 用途                                                                                                                                            |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `.env`         | **本机独有配置**：MongoDB 连接串、端口、管理员 Token 等，**切勿提交到 Git**                                                                     |
| `.env.example` | 环境变量模板，新环境复制此文件后修改为 `.env` 即可                                                                                              |
| `server/`      | 后端 REST API 实现，处理数据导入、查询、结业筛选等核心业务                                                                                      |
| `web/`         | 前端管理界面，基于 React 构建，通过 API 与后端交互                                                                                              |
| `数据/`        | Excel 与归档：**`npm run import:test`** 仅递归读取 **`数据/待导入/拆分结果/**/*.xlsx`**（竞赛与往届名单请走 Web 或 `POST /api/v1/import/xlsx`） |
| `scripts/`     | 一次性脚本，如批量导入测试数据                                                                                                                  |
| `soul/`        | 项目设计文档、会议记录等参考资料                                                                                                                |

### 5. 导出目录 (`exports/`)

系统生成的导出文件，如筛选结果、结业名单等。**结业筛选**页调用 **`POST /api/v1/students/filter/export`** 时，若未指定 **`savePath`**，默认写入 **`exports/`** 下（文件名可由 **`fileName`** 指定）。

### 6. 脚本工具 (`scripts/`)

辅助脚本；`import-test-data.ts` 一键导入课程成绩（仅 `数据/待导入/拆分结果`）。

### 7. 灵魂与设计 (`soul/`)

系统设计文档和会议记录，包含功能规划和设计思路。

## 端口被占用（EADDRINUSE）

若出现 `listen EADDRINUSE :::5019` 或 `127.0.0.1:5019`：

1. **自动避让（默认）**：同一进程会依次尝试 `PORT+1`、`PORT+2`…（最多 `PORT_RETRY_COUNT` 次，默认 20）。控制台会打印实际监听的端口。
2. **手动指定**：在 `.env` 中修改 `PORT=5020` 等。
3. **结束旧进程**（PowerShell）：

```powershell
Get-NetTCPConnection -LocalPort 5019 -ErrorAction SilentlyContinue | Select-Object LocalPort, OwningProcess
Stop-Process -Id <OwningProcess> -Force
```

常见原因：之前开的 `npm run dev` / `tsx server/index.ts` 未关掉，或 IDE 终端里仍有一个实例在跑。

## 环境变量（`.env`）

| 变量                | 说明                                                         |
| ------------------- | ------------------------------------------------------------ |
| `PORT`              | HTTP 端口，默认 `5019`                                       |
| `BIND_HOST`         | 绑定地址，默认 `127.0.0.1`                                   |
| `PORT_RETRY_COUNT`  | 端口占用时重试次数，默认 `20`；设为 `1` 则只监听 `PORT` 一次 |
| `MONGODB_URI`       | Mongo 连接串                                                 |
| `MONGODB_DB`        | 数据库名，默认 `micro_grad_app19`                            |
| `ADMIN_CLEAR_TOKEN` | 若设置，清空库接口需请求头 `X-Admin-Token` 与之相同          |

## HTTP API（稳定路径）

| 方法   | 路径                                       | 说明                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------ | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/`                                        | 存在 **`web/dist`** 时返回 SPA **`index.html`**；否则返回与 **`GET /api`** 类似的 JSON API 索引                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `GET`  | `/api`                                     | JSON API 索引（路径摘要）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `GET`  | `/api/v1/import/document-types`            | 支持的 `documentType` 与是否必填 `semester`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `POST` | `/api/v1/import/xlsx`                      | `multipart`：`file`、`documentType`；**课程类**必填 `semester`（如 `2024秋季`）；**往届已结业名单**（`GRADUATED_STUDENTS_PROJECT_LIST`）**不要求** `semester`，必填 `graduationYear`（如 `2023-24`），可选 `graduationImportMode`（`SINGLE_PROJECT` \| `MULTI_SHEET_PROJECTS`）、单项目模式下必填 `graduationProjectName`。其它可选：`importBatch`、`sheetName`、`fileStem`（单门课表）。**需已登录**：`X-Actor-Username` / `X-Actor-Role` 与 **`users`** 中 **`active`** 用户一致，否则 **401**。单文件上限约 **80MB**（以服务端 `multer` 配置为准） |
| `GET`  | `/api/v1/stats/summary`                    | 学生数、开课数、按学期选课人数等                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `GET`  | `/api/v1/students`                         | 学生列表：`q`、`limit`、`skip`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `GET`  | `/api/v1/students/:id`                     | 学生详情（含 `courses`、`awards`）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `POST` | `/api/v1/students/filter`                  | JSON：`courseCanonicalNames[]`（**按中文课名 AND**：入库课名已去 `1-` 等前缀；匹配时兼容旧数据中带前缀的课名；**任意学期**成绩达到 **`passingScoreMin`**（默认 60；含「通过/合格/及格」文字视为通过）即满足该课；可选 **`competitionCutoffDate`**（仅计竞赛时间不晚于该日）、**`courseSemesterMax`**（仅计不晚于该学期的选课）、**`passingScoreMin`**（1–100）；与课号解耦），`competitionNames[]`（**OR**，可与 `competitionAnyRecord: true` 二选一：后者表示「任意一条竞赛记录」即满足赛块）。可选 `courseCodes[]`（仅当**未传**课名/未用 `selectedCourses` 时作为旧版课号 AND）。可选 `selectedCourses[]`：`{ canonicalCourseName, category: "required"                                                                                                     | "elective" }`，用于 **必修/选修** 统计及学分门槛。可选 **`courseThresholdLogic`**（`AND` | `OR`）、**`requiredCourseCountMin`** / **`electiveCourseCountMin`**、**`requiredCreditsMin`** / **`electiveCreditsMin`** / **`electiveSpecificCreditsMin`**（后端据此再过滤结果行）。可选 **`filterTitle`**、**`filterYear`**（≤64 字）、**`programKind`**（`micro_major` | `industry_education`）。可选 `graduationProjectKeys[]`：对已导入「往届已结业」标记的学生，若其 `graduationProjectKeys` **与所选 key 有交集**，则从本次命中结果中**剔除**；响应字段 `filteredOutByGraduation`、`filteredOutCount` 为被剔除名单与人数。写入 `audit_logs`；成功后会 **upsert** `student_filter_history`（签名含扩展字段 **`extended`**）。响应含 **`requiredPassedCourseCount`**、**`totalPassedCredits`** 等便于导出、`matchLogic`、`applied` |
| `POST` | `/api/v1/students/filter/export`           | JSON：`rows`（与筛选结果学生行一致，含学号/姓名/学分统计等）、可选 `fileName`、`savePath`；服务端写 **xlsx**，默认路径 **`exports/`**。需已登录                                                                                                                                                                                                                                                                                                                                                                                                       |
| `GET`  | `/api/v1/catalog/industry-program-presets` | 结业筛选预设：从 **`graduation_rule_sets.name`** 与已导入 **`graduationProjects`** 推导 **`filterTitle`** / 展示标签                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `POST` | `/api/v1/courses/offering/patch`           | JSON：`semester`、`courseCode`，可选 `courseName`、`credits`、`microClassTag`、`combinedClassFlag`、`courseCodeNext`（改课号）；同步更新学生 **`courses`**。需已登录                                                                                                                                                                                                                                                                                                                                                                                  |
| `POST` | `/api/v1/courses/offering/delete`          | JSON：`semester`、`courseCode`、`confirm: "DELETE_COURSE_AND_ENROLLMENTS"`。**仅管理员**：删除开课目录并 **$pull** 全体学生该课选课                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `POST` | `/api/v1/courses/enrollments/bulk-update`  | JSON：`semester`、`courseCode`、`rows[]`（学号、可选 `gradeRaw`/`gradeScore`/`majorClass`/`name` 等）；批量更新成绩并重算 **`passing`**。需已登录                                                                                                                                                                                                                                                                                                                                                                                                     |
| `POST` | `/api/v1/courses/enrollments/bulk-delete`  | JSON：`semester`、`courseCode`、`studentNos[]`。需已登录                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `GET`  | `/api/v1/students/filter-history`          | 最近使用的筛选条件列表：`limit`（默认 40，最大 100）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `GET`  | `/api/v1/audit/logs`                       | 审计流水：`limit`、`actionPrefix`（按 `action` 正则前缀）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `GET`  | `/api/v1/import/batches`                   | 最近导入批次（`limit`）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `GET`  | `/api/v1/catalog/course-offerings`         | 全部开课条目（原始集合）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `GET`  | `/api/v1/catalog/competitions`             | 全校竞赛名称去重列表（来自已写入的 `awards`）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `GET`  | `/api/v1/catalog/graduation-projects`      | 已导入的往届结业项目列表：`projectKey`（`年份::项目名`）、`projectName`、`projectYear`（供筛选页多选排除）                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `GET`  | `/api/v1/courses/list`                     | 开课列表 + 选课人数/通过人数；查询参数 `q`（课号/课名/学期关键字）、`semester`（可选，精确学期）                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `GET`  | `/api/v1/courses/enrollments`              | 某课成绩明细：`courseCode`、`semester` 必填                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `GET`  | `/api/v1/graduation/rules`                 | 已保存的结业规则版本列表                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `POST` | `/api/v1/graduation/rules`                 | 写入/覆盖一条规则（JSON：`id`/`_id`、`name`、`courseMatchMode?`（`ALL`\|`ANY`，默认 `ALL`）、`requiredCourseNameSubstrings[]`、`competitionNameOrContains[]`、`awardTextAnySubstrings?`）；写入 `audit_logs`                                                                                                                                                                                                                                                                                                                                          |
| `POST` | `/api/v1/graduation/rules/seed-5g`         | 幂等写入《5G技术应用》产业教育项目示例规则（`proj_5g_tech_industry`）                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `POST` | `/api/v1/graduation/recompute`             | JSON：`{ "ruleSetId" }`，按规则全量重算并覆盖该 `ruleSetId` 下的 `graduation_eval_snapshots`；写入 `audit_logs`                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `GET`  | `/api/v1/graduation/snapshots`             | `ruleSetId` 必填；`eligibleOnly`、`limit` 可选；返回达标快照（供列表页查询）                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `POST` | `/api/v1/admin/clear-all-data`             | JSON：`{"confirm":"DELETE_ALL_BUSINESS_DATA"}`（**仅测试**；会清空业务集合）                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

`documentType` 取值：`COURSE_WORKBOOK_MULTI`、`COURSE_GRADEBOOK_SINGLE`、`COMPETITION_AWARDS_SCHOOL_WIDE`、`GRADUATED_STUDENTS_PROJECT_LIST`（往届已结业学生名单 xlsx）。

**导入约定（与前端一致）**

- **Web/API 导入须先登录**：会话请求头与 **`users`** 中 **`active`** 用户一致；未登录返回 **401**。
- 单文件与多文件均走同一 `POST /api/v1/import/xlsx`；每个 `multipart` 请求仍使用字段名 **`file`**（单文件）。
- 管理端「数据导入」页：**成绩/竞赛**与**往届已结业名单**分开展示、各自提交，避免 `semester` / `graduationYear` 参数混用。支持**一次多选多个 xlsx**：前端为每个文件单独请求上述接口，并在表单中传入**相同的** `importBatch`，便于审计上归为同一批操作；某一文件失败不影响其它文件的结果汇总展示。
- 成绩/竞赛类若需 `semester`：前端为**四位年份文本输入** + **春季/秋季**下拉，拼成如 `2026春季` 后提交（不限死年份列表）。

**操作审计（`audit_logs`）**

- 记录：结业规则 upsert / 内置 5G 种子、快照重算、快捷筛选执行、xlsx 导入成功等。
- 操作者：前端在 `apiGet` / `apiPostJson` / `apiPostMultipart` 中自动附加请求头 `X-Actor-Username`、`X-Actor-Role`（来自登录页写入的会话）。
- 管理员前端菜单 **审计日志** 可调阅最近条目；完整 `detail` 建议在 Mongo 工具中查看。

**课程 xlsx 导入课名**

- 表头/工作表解析出的课名会经 `normalizeDisplayCourseName` 去掉行首 **`数字-`/`数字－`/`数字：`** 等序号前缀（如 `1-5G工程标准及应用` → `5G工程标准及应用`），再写入 `students.courses` 与 `course_offerings`。

**竞赛大表「参赛学生」列**

- Excel 中常见在**学号后加半角/全角问号**表示存疑；导入时会剥离末尾 `?` `？` `*` 等后再写入 `students._id`。
- 若某行仍无法解析（空字段、格式与 `姓名,学号,班级` 不一致等），`stats.errors` 中仅保留**前约 120 条**样本，同时返回 **`parseErrorRows`** 表示无法解析的总行数，避免响应体过大。

## 一键导入往年课程成绩

数据源**仅为** `数据/待导入/拆分结果/`。脚本会**递归**该目录下全部 `.xlsx`（子文件夹内也会扫到），**逐个文件**导入；不遗漏子目录中的拆分表。**不会**导入竞赛表、往届结业名单等其它类型。

每学期由**相对路径**中的 **`YYYY年秋季` 或 `YYYY年春季`** 推断（与文件夹命名一致即可，例如 `…/A--2024年秋季学生--按课程分类/…`）。若某文件路径中两者皆无，会以 `未知学期` 入库，脚本结束时会**打印警告与样例路径**，请修正目录名后重导或改用 Web 单文件导入并手动选学期。

```powershell
# 在清空相关业务集合后，再导入该目录中的全部拆分成绩 xlsx
npm run import:test -- --clear
```

```powershell
# 不清空，在现有数据上追加导入（适合增量）
npm run import:test
```

`--clear` 会先清空 `students`、`course_offerings`、`import_batches`、`graduation_rule_sets`、`graduation_eval_snapshots`、`audit_logs`、`student_filter_history` 再导入。

**Web 端「成绩与竞赛」**：选课学期为**四位年份文本输入** + **春季/秋季**下拉，组合为如 `2026春季` 再提交 API（不限于固定年份列表）。

## 前端应用（React + Vite + TypeScript）

前端目录：`web/`。采用 **React Router** 路由、`localStorage` 会话管理（演示用，非生产认证）。

| 命令                | 说明                                                                   |
| ------------------- | ---------------------------------------------------------------------- |
| `npm run dev:web`   | 仅前端开发服务器（默认 `http://127.0.0.1:5179`，`/api` 代理到 `5019`） |
| `npm run dev:full`  | 同时启动 **API** 与 **Vite**（需先安装根目录依赖）                     |
| `npm run build:web` | 构建前端资源到 `web/dist/`                                             |
| `npm run build:all` | 先构建前端，再执行服务端 `tsc` 类型检查（不额外产出后端 JS）           |

### 导航配置

登录后侧边栏链接顺序在 **`web/src/layout/AppLayout.tsx`** 中定义，由 `<aside className="sidebar">` 内 `<nav>` 里的 `<NavLink>` 书写顺序决定（越靠上越靠前）。如需调整导航顺序（例如将「结业筛选」移至「规则与快照」上方），只需修改对应 `<NavLink>` 的相对位置即可。

### 前端样式管理

- 主要页面：`web/src/pages/FilterPage.tsx`
- 全局样式：`web/src/styles/global.css`
- 字体加粗：优先使用 `<strong>标签：</strong>`，例如 `<strong>课程条件：</strong>`
- 排版控制：调整“每个逗号后另起一行”时，建议将文案拆分为多行 `<div>`，避免依赖自动换行
- 样式统一：全局样式变更优先在 `global.css` 中添加类名；局部一次性样式可使用内联样式 `style={{ fontSize, color, lineHeight }}`

### 文件名编码处理

导入 xlsx 后统计摘要、审计日志中的**中文文件名乱码**（如 `æ™ºèƒ½…`）来自 multipart 文件名编码。服务端在 **`server/lib/filenameUtf8.ts`** 中对 `originalname` 与历史记录进行编码纠偏，并在 **`GET /api/v1/import/batches`**、**`GET /api/v1/audit/logs`** 接口返回前对已入库的错误字符串进行修复显示。

### 开发模式（前后端分离）

1. 进入项目根目录 **`sy-v5`**，安装依赖（首次须**根目录与 `web` 各执行一次** `npm install`，见上文「快速开始」）：
   ```powershell
   npm install
   npm install --prefix web
   ```
2. **终端 A** 启动后端 API：`npm run dev`（或 `npm run start`）。
3. **终端 B** 启动前端开发服务器：`npm run dev:web`（等价于 `npm run dev --prefix web`）。
4. 浏览器打开 Vite 提示的地址（本仓库配置为 **`http://127.0.0.1:5179`**，见 `web/vite.config.ts`）。修改 `web/src` 下代码会**热更新**；若界面仍显示旧版，可按 **Ctrl+F5** 强刷浏览器。
5. 若修改了 API 监听端口，请同步更新 `web/vite.config.ts` 中的 `server.proxy["/api"].target`，或在构建/运行前端时设置环境变量 **`VITE_API_URL`**（见 `web/src/api/client.ts`）。

### 生产部署（前后端一体化）

`server/index.ts` 在检测到 **`web/dist`** 目录存在时，会使用 Express **托管静态资源**，并对非 `/api` 的 GET 请求返回 SPA 入口文件（`index.html`）。

1. 在项目根目录执行：`npm run build:web`（生成/更新 `web/dist`）。
2. **重启** Node 后端：停止旧进程后执行 `npm run start`（或 `tsx server/index.ts` 等）。
3. 浏览器访问后端控制台打印的地址（默认多为 **`http://127.0.0.1:5019`**，若端口被占用可能自动递增，以日志为准），必要时按 **Ctrl+F5** 强刷。

可选：在发布前执行 `npm run build:all`，进行「前端构建 + 后端类型检查」。

### 常见问题：找不到 `npm` 命令

若终端提示找不到 `npm`，说明当前 shell 未将 Node.js 加入 **PATH**。可通过以下方式解决：

- 使用 **Node 安装目录**下的 `npm.cmd` 全路径执行命令；
- 打开 **「Node.js 命令提示符」** 或 **VS Code / Cursor 已识别 Node 的终端** 再执行命令；
- 在系统环境变量中为 Node 安装路径追加 PATH 后重新打开终端。

**页面与旧 Streamlit 对应关系**

| 新前端                           | Streamlit                                                                                                                                                                                                                                                              |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 登录 / 角色                      | 登录与管理员/工作用户                                                                                                                                                                                                                                                  |
| 数据导入                         | `page_import`（当前接 Mongo 的 xlsx 三类型；支持多文件连续导入；结业条件/模板表待后端）                                                                                                                                                                                |
| 学生查询 / 详情                  | 替代「数据查询」中学生维度的只读浏览（Mongo `students`）                                                                                                                                                                                                               |
| 课程列表                         | 开课维度列表 + 单课成绩明细（选课人数、每人分数/是否通过）；已登录可 **编辑开课**、**批量改成绩/删选课**，管理员可 **删整门课**                                                                                                                                        |
| 统计摘要 + 导入批次              | 部分替代「结业生统计」中的汇总信息；完整达标报表待规则引擎                                                                                                                                                                                                             |
| 结业筛选（原「结业生统计」路由） | 勾选课程（按归一中文课名 AND、任意学期及格）与竞赛（OR 或「任意竞赛记录」）后服务端筛选；可选 **必修/选修** 与 **学分·门数** 门槛、**产业教育/微专业** 与预设标题；可选 **排除往届已结业项目**、**导出 xlsx**，并展示 **被过滤名单**（见下文「结业筛选与往届已结业」） |
| 数据导入 · 往届已结业            | 独立表单：`GRADUATED_STUDENTS_PROJECT_LIST`，必选结业年份、单项目/多 Sheet 模式；可与成绩/竞赛导入分开展示                                                                                                                                                             |
| 规则与快照                       | 结业规则版本（写模型）+ 重算物化快照（读模型）；课名列表支持 `courseMatchMode` ALL/ANY；示例 5G 为四课 ALL + 竞赛 OR                                                                                                                                                   |
| 审计日志                         | 管理员查看 `audit_logs`（规则/重算/筛选/导入）                                                                                                                                                                                                                         |
| 结业条件设置                     | 占位说明，待从 SQL 规则迁移到 Mongo                                                                                                                                                                                                                                    |
| 系统与清空                       | 开发清空业务数据                                                                                                                                                                                                                                                       |

**数据模型（若存在 Mongo 导出 JSON 快照，可与** **`test_data/exports-from-db/*.json`** **对照；否则以 `数据/` 与线上库为准）**

- 学生一文档：`students._id` = 学号，`courses[]` 嵌套修读，`awards[]` 嵌套获奖（全校竞赛表按人拆分写入）。
- 开课去重：`course_offerings`（`semester` + `courseCode` 唯一索引）。
- 导入审计：`import_batches`。

## 其它脚本

| 命令            | 说明                              |
| --------------- | --------------------------------- |
| `npm run dev`   | 仅 API：监听文件变更并重启        |
| `npm run start` | 仅 API：直接运行（无 watch）      |
| `npm run build` | 服务端 `tsc` 类型检查（`noEmit`） |

## 结业筛选与往届已结业（功能说明）

**筛选逻辑（结业筛选页）**

- **课程**：按**中文课名**归一（去掉行首 `1-` 等序号前缀后合并）；**不绑定学期与课号**；学生在**任意学期**该课有一条 **及格**（`passing`）即算满足该门。**多门课之间为 AND**（若使用 **`selectedCourses`** 区分必修/选修，后端仍在 Mongo 查询阶段按「多门课 AND」命中候选集，再在应用层按 **门数/学分** 门槛与 **`courseThresholdLogic`** 过滤）。
- **竞赛**：勾选多项时为 **OR**；亦可勾选 **「任意竞赛记录」**（`competitionAnyRecord`），只要有 **`awards`** 即满足赛块。
- **课块与赛块都选时**：课程条件与竞赛条件之间为 **AND**。
- **类型与展示**：可选 **`programKind`**（微专业 / 产业教育项目）、**`filterTitle`**、**`filterYear`**（自由文本）；预设标题可来自 **`GET /api/v1/catalog/industry-program-presets`**（合并规则名与往届导入项目名）。
- **导出**：前端将当前 **`students` 结果行** POST 至 **`POST /api/v1/students/filter/export`**，由服务端生成 **xlsx**（默认 **`exports/`**）。
- **历史条件**：每次「确认筛选」会将当前条件写入 `student_filter_history`（相同条件合并为一条并更新最近使用时间；产业教育项目的签名与扩展字段见服务端实现）；列表中可选用、**删除**单条历史，或再次筛选。删除接口：`DELETE /api/v1/students/filter-history/:id`。

**往届已结业（数据与排除）**

- 通过 **`POST /api/v1/import/xlsx`**、`documentType=GRADUATED_STUDENTS_PROJECT_LIST` 导入名单 xlsx 后，会在对应学生文档上写入结业相关字段（见下表 `students`）。
- 结业项目以 **`projectKey = "{graduationYear}::{项目名}"`** 区分不同届、同名项目。
- 筛选请求体可选 **`graduationProjectKeys[]`**：命中这些 key 的已结业学生会从**本次筛选结果**中剔除；响应中的 **`filteredOutByGraduation`** 为被剔除名单，便于与真实结业名单对账。

**管理端入口**

- **数据导入**：成绩/竞赛与「往届已结业学生名单」**分块提交**，避免与课程类 `semester` 混用；结业导入须带 **`graduationYear`**（页面为下拉），单项目模式须填 **`graduationProjectName`**（选文件后可从文件名推断，如 `5G技术应用-23-24.xlsx`）。须 **登录** 后上传。
- **结业筛选**：多选「排除哪些项目的已结业学生」，结果表下方展示 **被过滤掉名单**；支持 **产业教育 / 微专业**、**学分·门数** 门槛与 **导出 xlsx**（服务端 **`exports/`**）。
- **课程列表**：可选课进入明细后支持 **编辑开课信息**、**批量改成绩 / 删选课**；管理员可 **删除整门课程**（需确认口令）。

## 数据模型（MongoDB 集合）

- **`users`**：登录账号（`_id` 为用户名）、`role`（`admin`|`worker`）、`status`（`active` 方可调用写入类 API）、密码哈希与审批字段等（详见 `server/types/auth.ts`）
- **`students`**：`_id` 为学号；嵌套 `courses[]`（选课/成绩）、`awards[]`（竞赛获奖写入学生）。往届结业导入后可含：`graduated`（布尔）、`graduationProjectNames[]`、`graduationProjectKeys[]`、`graduationProjects[]`（元素含 `projectKey`、`projectName`、`projectYear`）
- **`course_offerings`**：按学期 + 课号去重的开课信息，便于统计
- **`import_batches`**：每次导入的批次与统计，便于审计
- **`graduation_rule_sets`**：结业规则版本（课名子串、竞赛名称 OR、可选奖项文字门槛）
- **`graduation_eval_snapshots`**：按 `ruleSetId` 物化的评估结果（达标与否、缺课子串等），供列表与导出
- **`audit_logs`**：谁在何时以何角色做了何操作（`action`、`summary`、`detail`、`actor`、`ip`）
- **`student_filter_history`**：结业筛选页「确认筛选」成功后的条件快照（按条件签名 upsert，供历史快速选用）；除课程/竞赛/排除项外，可含 **`filterTitle`**、**`filterYear`**、**`programKind`** 及 **`extended`**（`selectedCourses`、`courseThresholdLogic`、学分/门数门槛、`competitionAnyRecord`、**`competitionCutoffYmd`**、**`courseSemesterMax`**、**`passingScoreMin`** 等；列表接口会将常用字段扁平返回）

生产环境请通过**归档库 / 只追加批次**满足「不删历史」的需求；`clear-all-data` 仅适合本机验证。

***

## 架构建议：毕业条件、查询性能与「外模式 / 物化读模型」

当前结业筛选接口在**查询时**对 `students` 使用 **`$expr` + `$filter`** 在选课/获奖数组上组合条件（可含学期上限、竞赛截止日期、自定义数值及格线），数据量中等时完全可用；当学生数、修读记录与规则维度变大时，业界常见做法是**不要把「业务真相」和「面向查询/报表的投影」绑在同一条即席聚合链上**，而是引入一层**只读、版本化、可失效重算**的读模型（概念上接近关系库的「外模式 / 物化视图」，在 MongoDB 里通常落地为**独立集合并带规则版本号**，而不是依赖数据库内置 View 一条链路扛所有）。

**推荐方向（大厂常见「CQRS 轻量版」）**

1. **规范层（外模式）**：对外只暴露稳定 REST/GraphQL 契约，例如「按 `ruleSetId` 列出达标学生」「按学号拉取某版规则的缺口清单」。内部是否查 `students` 还是查投影表，调用方不关心。
2. **写模型不变**：`students`、`import_batches` 等保持**追加式**写入；规则定义单独集合（如 `graduation_rule_sets`，含生效学年、微专业维度）。
3. **读模型 / 物化投影**：本仓库已提供集合 `graduation_eval_snapshots`（唯一索引 `ruleSetId + studentId`）及 `POST /api/v1/graduation/recompute` 全量重算；字段含 `eligible`、`missingCourseSubstrings`、`competitionSatisfied`、`awardTextSatisfied`、`computedAt`。筛选列表页**只查该集合**，复杂度 O(索引命中) 而非每次在 `students` 上做重型即席筛选。
4. **何时重算**：在「成绩导入完成」「竞赛导入完成」「规则发布/变更」等事件后触发**异步任务**（队列 + 幂等 jobId）全量或增量重算；增量可只扫 `importBatch` 涉及学号。MongoDB 7+ 可考虑 `$lookup` + `$merge` 批处理；Atlas 上可用 **Materialized Views**（本质是定时/触发管线），自管 Mongo 则用应用层调度更可控。
5. **为何不完全依赖 Mongo View**：普通 View 仍是实时计算；**不自动降延迟**。真正降本的是**预计算 + 索引**（物化集合 + `ruleSetId + eligible` 复合索引）。
6. **老生老规则**：快照里带 `ruleSetId`（或 `cohortKey`）即可；同一学生可存多条不同 `ruleSetId` 的评估结果，查询时按入学届别映射到对应 `ruleSetId`。

**小结**：把「毕业条件引擎」做成 **规则版本 → 异步生成快照集合 → 对外只查快照**；即席筛选接口可保留作临时探查，正式报表与大规模筛选走读模型。这与「外模式隔离内部存储」的目标一致，也便于以后换存储或加缓存层而不破坏 API。



---

## 系统架构图

```mermaid
graph TB
    subgraph 前端层["🌐 前端层 (React + Vite)"]
        WebApp["📱 Web 管理界面<br/>(React Router)"]
        Session["🔐 会话管理<br/>(localStorage)"]
    end

    subgraph 网关层["⚡ 通信层"]
        Proxy["🔄 Vite Dev Proxy<br/>(开发环境)"]
        REST["🌐 RESTful API<br/>(JSON/HTTP)"]
        Multipart["📎 Multipart<br/>(文件上传)"]
    end

    subgraph 后端服务层["⚙️ 后端服务层 (Express + TypeScript)"]
        API["🎯 API Router<br/>(/api/v1/*)"]
        
        subgraph 服务模块["业务服务模块"]
            ImportService["📥 导入服务<br/>(Excel Parser)"]
            StudentService["👨‍🎓 学生服务<br/>(CRUD + 筛选)"]
            CourseService["📚 课程服务<br/>(成绩管理)"]
            GraduationService["🎓 结业服务<br/>(规则引擎 + 快照)"]
            AuditService["📋 审计服务<br/>(日志记录)"]
        end
        
        subgraph 工具层["工具库"]
            Auth["🔑 认证工具"]
            Parser["📊 Excel解析器"]
            Encoder["🈶 文件名编码处理"]
        end
    end

    subgraph 数据层["💾 数据层 (MongoDB)"]
        subgraph 集合["业务集合"]
            Students["👨‍🎓 students<br/>(学生主档)"]
            CourseOfferings["📚 course_offerings<br/>(开课目录)"]
            ImportBatches["📦 import_batches<br/>(导入批次)"]
            Rules["📋 graduation_rule_sets<br/>(结业规则)"]
            Snapshots["📸 graduation_eval_snapshots<br/>(评估快照)"]
            AuditLogs["📝 audit_logs<br/>(审计日志)"]
            FilterHistory["🕐 student_filter_history<br/>(筛选历史)"]
        end
        
        subgraph 索引["索引设计"]
            Idx1["唯一索引: _id"]
            Idx2["复合索引: ruleSetId + studentId"]
            Idx3["复合索引: semester + courseCode"]
        end
    end

    WebApp --> Proxy
    WebApp --> REST
    WebApp --> Multipart
    
    Proxy --> API
    REST --> API
    Multipart --> API
    
    API --> ImportService
    API --> StudentService
    API --> CourseService
    API --> GraduationService
    API --> AuditService
    
    ImportService --> Parser
    ImportService --> Encoder
    StudentService --> Auth
    
    ImportService --> Students
    StudentService --> Students
    StudentService --> FilterHistory
    CourseService --> CourseOfferings
    GraduationService --> Rules
    GraduationService --> Snapshots
    AuditService --> AuditLogs
    
    Students --> Idx1
    Snapshots --> Idx2
    CourseOfferings --> Idx3

    style 前端层 fill:#e1f5fe
    style 网关层 fill:#fff3e0
    style 后端服务层 fill:#e8f5e9
    style 数据层 fill:#fce4ec
```

---

## 数据库设计

### ER 图（实体关系图）

```mermaid
erDiagram
    STUDENTS {
        string _id PK "学号 (主键)"
        string name "姓名"
        string majorClass "班级"
        string college "学院"
        array courses "选课记录 []"
        array awards "获奖记录 []"
        boolean graduated "是否结业"
        array graduationProjectNames "结业项目名 []"
        array graduationProjectKeys "结业项目键 []"
        array graduationProjects "结业项目详情 []"
        date createdAt "创建时间"
        date updatedAt "更新时间"
    }

    COURSE_OFFERINGS {
        string _id PK "ObjectId"
        string semester "学期"
        string courseCode "课号"
        string courseName "课名"
        number credits "学分"
        int enrolledCount "选课人数"
        int passedCount "通过人数"
        string importBatch "导入批次"
        date importedAt "导入时间"
    }

    IMPORT_BATCHES {
        string _id PK "ObjectId"
        string documentType "文档类型"
        string fileName "文件名"
        string semester "学期"
        string importBatch "批次号"
        object stats "统计信息"
        object parseErrors "解析错误"
        date importedAt "导入时间"
    }

    GRADUATION_RULE_SETS {
        string _id PK "ObjectId"
        string name "规则名称"
        string courseMatchMode "ALL|ANY"
        array requiredCourseNameSubstrings "必上课名子串 []"
        array competitionNameOrContains "竞赛名包含 []"
        array awardTextAnySubstrings "奖项文字子串 []"
        date createdAt "创建时间"
        date updatedAt "更新时间"
    }

    GRADUATION_EVAL_SNAPSHOTS {
        string _id PK "ObjectId"
        string ruleSetId "规则集ID (FK)"
        string studentId "学生学号 (FK)"
        boolean eligible "是否达标"
        array missingCourseSubstrings "缺课列表"
        boolean competitionSatisfied "竞赛是否满足"
        boolean awardTextSatisfied "奖项是否满足"
        date computedAt "计算时间"
    }

    AUDIT_LOGS {
        string _id PK "ObjectId"
        string action "操作类型"
        string summary "摘要"
        object detail "详情"
        string actor "操作者"
        string role "角色"
        string ip "IP地址"
        date timestamp "时间戳"
    }

    STUDENT_FILTER_HISTORY {
        string _id PK "ObjectId"
        object filterConditions "筛选条件"
        array courseCanonicalNames "课程名称"
        array competitionNames "竞赛名称"
        array graduationProjectKeys "排除项目"
        string matchLogic "匹配逻辑"
        date lastUsedAt "最后使用时间"
        date createdAt "创建时间"
    }

    STUDENTS ||--o{ COURSE_OFFERINGS : "关联"
    STUDENTS ||--o{ GRADUATION_EVAL_SNAPSHOTS : "评估"
    GRADUATION_RULE_SETS ||--o{ GRADUATION_EVAL_SNAPSHOTS : "生成"
    STUDENTS ||--o{ IMPORT_BATCHES : "被导入"
```

---

## 核心业务流程图

### 数据导入流程

```mermaid
graph LR
    subgraph 输入["📥 输入"]
        Excel["📊 Excel 文件"]
        Type["📋 文档类型"]
    end

    subgraph 解析["🔍 解析层"]
        Parse1["解析工作表"]
        Normalize["课名归一化<br/>(去掉 1- 前缀)"]
        Validate["数据校验"]
    end

    subgraph 存储["💾 存储层"]
        Student["👨‍🎓 更新 students"]
        Course["📚 更新 course_offerings"]
        Batch["📦 记录 import_batches"]
        Log["📝 审计 audit_logs"]
    end

    subgraph 输出["📤 输出"]
        Result["✅ 返回统计结果"]
        Errors["⚠️ 返回解析错误"]
    end

    Excel --> Parse1
    Type --> Parse1
    Parse1 --> Normalize
    Normalize --> Validate
    Validate -->|通过| Student
    Validate -->|通过| Course
    Validate -->|通过| Batch
    Validate -->|通过| Log
    Student --> Result
    Course --> Result
    Errors --> Result
    
    Validate -->|失败| Errors

    style 输入 fill:#bbdefb
    style 解析 fill:#c8e6c9
    style 存储 fill:#ffe0b2
    style 输出 fill:#ffcdd2
```

### 结业筛选流程

```mermaid
graph TD
    Start["👨‍🎓 开始筛选"] --> Input["📝 输入筛选条件<br/>课程AND + 竞赛OR"]
    
    Input --> CheckHistory{"历史条件?"}
    CheckHistory -->|是| Load["📜 加载历史条件"]
    CheckHistory -->|否| Manual["✏️ 手动选择"]
    Load --> Criteria
    
    Manual --> Criteria["🎯 组合筛选条件"]
    
    Criteria --> Query["🔍 查询 MongoDB"]
    
    Query -->|AND条件| Match["📚 课程匹配<br/>(任意学期及格)"]
    Query -->|OR条件| Award["🏆 竞赛匹配"]
    
    Match -->|都满足| NeedGrad
    Award -->|有任意| NeedGrad
    
    NeedGrad{"排除往届?"}
    NeedGrad -->|是| Exclude["🚫 剔除已结业学生"]
    NeedGrad -->|否| Ready["✅ 准备结果"]
    
    Exclude --> Ready
    
    Ready --> Save["💾 保存筛选历史"]
    Ready --> Log["📝 记录审计日志"]
    Ready --> Result["📤 返回筛选结果"]
    
    Save --> Result
    Log --> Result

    style Start fill:#e3f2fd
    style Result fill:#e8f5e9
    style Criteria fill:#fff3e0
```

### 结业规则评估流程

```mermaid
graph TB
    A["📋 定义结业规则"] --> B["💾 存入 graduation_rule_sets"]
    B --> C["🚀 触发重算 recompute"]
    C --> D["🔄 遍历所有学生"]
    D --> E{"逐条评估规则"}
    
    E -->|课程条件| F["📚 检查必上课<br/>(任意学期及格)"]
    E -->|竞赛条件| G["🏆 检查竞赛<br/>(OR 匹配)"]
    E -->|奖项条件| H["🏅 检查奖项文字"]
    
    F -->|满足| CS1{全部满足?}
    G -->|满足| CS1
    H -->|满足| CS1
    
    F -->|不满足| Missing["📝 记录缺课"]
    G -->|不满足| MissComp["📝 竞赛不满足"]
    H -->|不满足| MissAward["📝 奖项不满足"]
    
    Missing --> CS2{全部满足?}
    MissComp --> CS2
    MissAward --> CS2
    
    CS1 -->|是| Eligible["✅ eligible=true"]
    CS2 -->|否| NotEligible["❌ eligible=false"]
    
    Eligible --> Snapshot["📸 生成快照"]
    NotEligible --> Snapshot
    
    Snapshot --> Update["💾 更新 graduation_eval_snapshots"]
    Update --> Next{"还有学生?"}
    
    Next -->|是| E
    Next -->|否| Done["🎉 重算完成"]
```

---

## 前后端通信机制

### 通信架构

```mermaid
sequenceDiagram
    participant User as 👤 用户
    participant Browser as 🌐 浏览器
    participant Vite as ⚡ Vite Dev Server
    participant Express as 🎯 Express API
    participant Mongo as 💾 MongoDB

    User->>Browser: 操作界面
    Browser->>Vite: fetch('/api/v1/...')
    Vite->>Express: 代理请求
    Express->>Mongo: 查询/写入
    Mongo-->>Express: 返回结果
    Express-->>Vite: JSON 响应
    Vite-->>Browser: 数据更新
    Browser-->>User: 刷新界面
```

### HTTP API 通信格式

#### 1. GET 请求（查询）

```typescript
// 前端
const response = await fetch('/api/v1/students?q=张三', {
  headers: {
    'X-Actor-Username': 'admin',
    'X-Actor-Role': 'admin'
  }
});
const data = await response.json();

// 后端 Express
app.get('/api/v1/students', async (req, res) => {
  const { q, limit, skip } = req.query;
  // ... 查询逻辑
  res.json({ students: [], total: 0 });
});
```

#### 2. POST JSON 请求

```typescript
// 前端
const response = await fetch('/api/v1/students/filter', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-Actor-Username': session.username,
    'X-Actor-Role': session.role
  },
  body: JSON.stringify({
    courseCanonicalNames: ['5G工程标准及应用'],
    competitionNames: ['全国大学生电子设计竞赛']
  })
});

// 后端
app.post('/api/v1/students/filter', async (req, res) => {
  const { courseCanonicalNames, competitionNames } = req.body;
  // ... 筛选逻辑
});
```

#### 3. POST Multipart（文件上传）

```typescript
// 前端
const form = new FormData();
form.append('file', fileInput.files[0]);
form.append('documentType', 'COURSE_GRADEBOOK_SINGLE');
form.append('semester', '2024-秋');

const response = await fetch('/api/v1/import/xlsx', {
  method: 'POST',
  headers: { 'X-Actor-Username': 'admin' },
  body: form
});
```

### 请求头规范

| 请求头             | 说明                              | 示例                |
| ------------------ | --------------------------------- | ------------------- |
| `X-Actor-Username` | 操作者用户名                      | `admin`             |
| `X-Actor-Role`     | 操作者角色                        | `admin` / `user`    |
| `Content-Type`     | POST JSON 时为 `application/json` | `application/json`  |
| `X-Admin-Token`    | 管理员敏感操作凭证                | `your-secret-token` |

### 响应格式

```typescript
// 成功响应
{
  success: true,
  data: { /* 业务数据 */ },
  total?: number,
  skip?: number,
  limit?: number
}

// 错误响应
{
  success: false,
  error: "错误信息描述"
}

// 导入响应
{
  success: true,
  stats: {
    total: 100,
    imported: 98,
    skipped: 2,
    errors: ["第5行: 学号格式错误"]
  }
}
```

---

## 数据库集合详细设计

### 1. students（学生集合）

```javascript
{
  _id: "2023010101",           // 学号（主键，唯一索引）
  name: "张三",
  majorClass: "微专业1班",
  college: "计算机学院",
  createdAt: ISODate("2024-01-15"),
  updatedAt: ISODate("2024-06-20"),
  
  // 嵌套数组：选课记录
  courses: [
    {
      courseCode: "CS101",
      courseName: "5G工程标准及应用",
      semester: "2024-秋",
      credits: 3,
      gradeRaw: "优秀",
      gradeScore: 95,
      passing: true,
      microClassTag: "5G技术",
      majorClass: "微专业1班",
      importBatch: "batch_2024_001",
      source: "COURSE_GRADEBOOK_SINGLE",
      sourceSheet: "5G课程",
      sourceFile: "2024秋成绩.xlsx",
      importedAt: ISODate("2024-06-10")
    }
  ],
  
  // 嵌套数组：竞赛获奖
  awards: [
    {
      competitionName: "全国大学生电子设计竞赛",
      recognizedLevel: "国家级",
      competitionTime: "2024-08",
      awardLevel: "一等奖",
      awardType: "团队赛",
      organizer: "教育部",
      college: "计算机学院",
      mentor: "李教授",
      rawParticipantText: "张三,2023010101,微专业1班",
      importBatch: "batch_2024_002",
      source: "COMPETITION_AWARDS_SCHOOL_WIDE",
      importedAt: ISODate("2024-09-01")
    }
  ],
  
  // 结业相关字段
  graduated: true,
  graduationProjectNames: ["5G技术应用"],
  graduationProjectKeys: ["2023-24::5G技术应用"],
  graduationProjects: [
    {
      projectKey: "2023-24::5G技术应用",
      projectName: "5G技术应用",
      projectYear: "2023-24"
    }
  ]
}
```

### 2. course_offerings（开课目录）

```javascript
{
  _id: ObjectId("..."),
  semester: "2024-秋",           // 学期
  courseCode: "CS101",            // 课号
  courseName: "5G工程标准及应用",  // 课名（归一化后）
  credits: 3,                     // 学分
  enrolledCount: 45,              // 选课人数
  passedCount: 42,                 // 通过人数
  importBatch: "batch_2024_001",
  importedAt: ISODate("2024-06-10")
}

// 索引
{
  unique: true,
  key: { semester: 1, courseCode: 1 }  // 唯一复合索引
}
```

### 3. import_batches（导入批次）

```javascript
{
  _id: ObjectId("..."),
  documentType: "COURSE_GRADEBOOK_SINGLE",  // 文档类型
  fileName: "2024秋5G课程成绩.xlsx",         // 原始文件名
  fileNameFixed: "2024秋5G课程成绩.xlsx",    // 修复后文件名
  semester: "2024-秋",                       // 学期
  importBatch: "batch_2024_001",
  stats: {
    total: 100,
    imported: 98,
    skipped: 0,
    parseErrorRows: 2,
    errors: [
      { row: 5, error: "学号格式错误" },
      { row: 88, error: "姓名不能为空" }
    ]
  },
  importedAt: ISODate("2024-06-10"),
  actor: "admin"
}
```

### 4. graduation_rule_sets（结业规则）

```javascript
{
  _id: ObjectId("..."),
  name: "5G技术应用产业教育项目",
  courseMatchMode: "ALL",                    // ALL: 全部必修 / ANY: 任选一门
  
  // 必上课名（子串匹配）
  requiredCourseNameSubstrings: [
    "5G工程标准及应用",
    "5G网络架构与技术",
    "5G应用开发实践",
    "5G物联网技术"
  ],
  
  // 竞赛名包含（OR）
  competitionNameOrContains: [
    "电子设计竞赛",
    "5G应用",
    "通信技术"
  ],
  
  // 奖项文字（AND）
  awardTextAnySubstrings: [
    "一等奖",
    "二等奖",
    "三等奖"
  ],
  
  createdAt: ISODate("2024-01-01"),
  updatedAt: ISODate("2024-01-01")
}
```

### 5. graduation_eval_snapshots（结业评估快照）

```javascript
{
  _id: ObjectId("..."),
  ruleSetId: ObjectId("..."),                 // 关联规则集
  studentId: "2023010101",                   // 学生学号
  
  eligible: true,                             // 是否达标
  missingCourseSubstrings: [],                // 缺课列表
  
  competitionSatisfied: true,                 // 竞赛是否满足
  competitionMatched: ["全国大学生电子设计竞赛"],
  
  awardTextSatisfied: false,                  // 奖项是否满足
  awardTextMatched: [],
  
  computedAt: ISODate("2024-12-01"),           // 计算时间

  // 索引
  unique: true,
  key: { ruleSetId: 1, studentId: 1 }         // 唯一复合索引
}
```

### 6. audit_logs（审计日志）

```javascript
{
  _id: ObjectId("..."),
  action: "graduation.filter.execute",         // 操作类型
  summary: "执行结业筛选",                     // 摘要
  detail: {
    courseNames: ["5G工程标准及应用"],
    competitionNames: ["电子设计竞赛"],
    resultCount: 45
  },
  actor: "admin",                              // 操作者
  role: "admin",                               // 角色
  ip: "192.168.1.100",                         // IP地址
  timestamp: ISODate("2024-12-01T10:30:00")
}
```

### 7. student_filter_history（筛选历史）

（下列为示意；当前实现还以 **`signature`** upsert，并包含 **`filterTitle`**、**`filterYear`**、**`programKind`**、**`extended`** 等字段，见上文「数据模型」一节。）

```javascript
{
  _id: ObjectId("..."),
  
  // 筛选条件
  filterConditions: {
    courseCanonicalNames: ["5G工程标准及应用"],
    competitionNames: ["电子设计竞赛"],
    graduationProjectKeys: ["2023-24::5G技术应用"]
  },
  
  // 展开字段便于快速查询
  courseCanonicalNames: ["5G工程标准及应用"],
  competitionNames: ["电子设计竞赛"],
  graduationProjectKeys: ["2023-24::5G技术应用"],
  matchLogic: "course_AND_competition",
  applied: true,
  
  lastUsedAt: ISODate("2024-12-01"),
  createdAt: ISODate("2024-11-15"),
  useCount: 3                                  // 使用次数
}
```

---

## 环境要求

- **Node.js**：≥ 18（推荐 20.x LTS）
- **MongoDB**：≥ 4.4（推荐 6.0 或 7.x）

---

#### 技术架构质量

- **前后端分离架构**：React + Vite 前端与 Express + TypeScript 后端解耦
- **RESTful API 设计**：规范的 HTTP API 接口设计
- **MongoDB 数据建模**：合理的集合设计与索引策略
- **TypeScript 类型安全**：完整的类型定义覆盖

#### 代码规范执行

| 检查项          | 执行标准                                    |
| --------------- | ------------------------------------------- |
| TypeScript 编译 | `npm run build` 执行严格类型检查            |
| 前端构建        | `npm run build:web` 生产环境构建            |
| 联合检查        | `npm run build:all` 前端构建 + 后端类型检查 |
| 开发模式        | `tsx watch` 实时类型检查与热更新            |

### 专业工程实践

#### 版本控制规范

- 遵循 Git 最佳实践
- 提交信息规范描述
- 代码审查友好
- 分支管理策略

#### 部署运维标准

- 环境配置通过 `.env.example` 模板管理
- 敏感信息与代码分离
- 端口自动避让机制
- Docker 容器化支持

#### 审计与可追溯性

- 完整的操作审计日志 (`audit_logs`)
- 数据导入批次追踪
- 筛选历史记录
- 规则版本管理

---

## 快速开始

**新设备**：除根目录 `npm install` 外，**必须**再执行 **`npm install --prefix web`**（或 `cd web` 后 `npm install`），否则无法启动/构建前端。

```powershell
# 1. 克隆项目
git clone <your-repo>
cd sy-v5

# 2. 配置环境
copy .env.example .env
# 编辑 .env 设置 MONGODB_URI

# 3. 安装依赖（根目录 + web 子项目各一次）
npm install
npm install --prefix web

# 4. 启动后端
npm run dev

# 5. 启动前端（另开终端）
npm run dev:web
```

---

## 常见命令

| 命令                             | 说明                                       |
| -------------------------------- | ------------------------------------------ |
| `npm run dev`                    | 启动后端 API（热更新）                     |
| `npm run dev:web`                | 启动前端开发服务器                         |
| `npm run build:web`              | 构建前端                                   |
| `npm run import:test`            | 从 `数据/待导入/拆分结果` 导入成绩（追加） |
| `npm run import:test -- --clear` | 先清空相关业务集合，再同上导入             |

---

## 端口配置

| 服务     | 默认端口 |
| -------- | -------- |
| 后端 API | 5019     |
| 前端 Dev | 5179     |


---

## 项目目录结构

```
sy-v5/
├── node_modules/          # 依赖包目录（不提交到Git）
├── docker-deploy/         # Docker 等部署参考
├── scripts/               # 脚本目录（Node + Python，见上文「项目目录结构」详表）
│   ├── import-test-data.ts   # 一键导入：`数据/待导入/拆分结果`
│   └── *.py                  # 拆分、校验、去重等辅助脚本
├── server/                # 后端服务目录
│   ├── config/            # 配置模块
│   │   ├── collections.ts   # MongoDB集合定义与配置
│   │   └── db.ts            # 数据库连接配置
│   ├── lib/               # 工具库
│   │   ├── auth.ts          # 认证与授权工具函数
│   │   ├── courseGradebookParse.ts  # 课程成绩单解析工具
│   │   └── filenameUtf8.ts  # UTF-8文件名处理工具
│   ├── routes/            # API路由
│   │   ├── v1Admin.ts       # 管理员相关API路由
│   │   ├── v1Audit.ts       # 审计日志API路由
│   │   ├── v1Graduation.ts  # 结业筛选API路由
│   │   ├── v1Import.ts      # 数据导入API路由
│   │   └── v1Students.ts    # 学生管理API路由
│   ├── services/          # 业务服务层
│   │   ├── auditLog.ts      # 审计日志服务
│   │   ├── competitionImport.ts  # 竞赛数据导入服务
│   │   ├── courseGradebookImport.ts  # 课程成绩单导入服务
│   │   ├── ensureIndexes.ts  # MongoDB索引创建服务
│   │   ├── graduatedStudentsImport.ts  # 已结业学生导入服务
│   │   ├── graduationSnapshot.ts  # 结业快照服务
│   │   └── studentFilterMatch.ts  # 学生筛选匹配服务
│   ├── types/             # TypeScript类型定义
│   │   ├── auth.ts          # 认证相关类型
│   │   ├── domain.ts        # 领域模型类型
│   │   └── graduation.ts    # 结业相关类型
│   └── index.ts           # 后端服务入口文件
├── soul/                  # 项目文档与需求
│   ├── 开会注释.txt          # 会议记录与注释
│   └── 数院学生结业管理软件功能.docx  # 功能需求文档
├── web/                   # 前端项目目录
│   ├── dist/              # 前端构建输出目录（不提交到Git）
│   ├── node_modules/      # 前端依赖包目录（不提交到Git）
│   ├── src/               # 前端源码目录
│   │   ├── api/           # API客户端
│   │   │   └── client.ts    # HTTP请求封装与API客户端
│   │   ├── layout/        # 布局组件
│   │   │   └── AppLayout.tsx  # 应用主布局组件
│   │   ├── pages/         # 页面组件
│   │   │   ├── AdminPage.tsx    # 管理员页面
│   │   │   ├── AuditLogPage.tsx # 审计日志页面
│   │   │   ├── CoursesPage.tsx  # 课程管理页面
│   │   │   ├── FilterPage.tsx   # 筛选规则页面
│   │   │   ├── GraduationPage.tsx  # 结业管理页面
│   │   │   ├── HomePage.tsx     # 首页
│   │   │   ├── ImportPage.tsx   # 数据导入页面
│   │   │   ├── LoginPage.tsx    # 登录页面
│   │   │   ├── PlaceholderPage.tsx  # 占位页面
│   │   │   ├── StatsPage.tsx    # 统计页面
│   │   │   ├── StudentDetailPage.tsx  # 学生详情页面
│   │   │   └── StudentsPage.tsx # 学生列表页面
│   │   ├── styles/        # 样式文件
│   │   │   └── global.css   # 全局样式
│   │   ├── App.tsx        # React应用根组件
│   │   ├── main.tsx       # 前端入口文件
│   │   ├── session.ts     # 会话管理
│   │   └── vite-env.d.ts  # Vite类型声明
│   ├── index.html         # HTML入口文件
│   ├── package.json       # 前端依赖配置
│   ├── tsconfig.json      # TypeScript配置
│   ├── tsconfig.node.json # Node TypeScript配置
│   └── vite.config.ts     # Vite构建配置
├── 数据/                  # 数据文件目录
│   ├── 待导入/            # 规范导入树（拆分结果、往届名单、竞赛表等）
│   │   └── 拆分结果/      # 一键导入：`npm run import:test` 递归扫描此树下全部 `.xlsx`
│   └── raw-data/          # 历史归档与导出副本
├── .env                   # 环境变量配置（不提交到Git）
├── .env.example           # 环境变量模板（提交到Git）
├── .gitignore             # Git忽略文件配置
├── package.json           # 项目依赖配置
├── package-lock.json      # 依赖锁定文件
├── tsconfig.json          # TypeScript全局配置
└── README.md              # 项目说明文档
```

### 目录说明

| 目录/文件      | 说明                                                           |
| -------------- | -------------------------------------------------------------- |
| `server/`      | 后端核心代码，包含API路由、业务服务、数据库配置等              |
| `web/`         | 前端React应用，包含页面组件、API客户端、样式等                 |
| `scripts/`     | 辅助脚本；含 `import-test-data.ts`（往年拆分成绩一键导入）     |
| `soul/`        | 项目需求文档与会议记录                                         |
| `数据/`        | Excel 与归档；命令行一键导入仅使用 **`数据/待导入/拆分结果/`** |
| `.env`         | 本机环境配置（MongoDB连接串等，不提交）                        |
| `.env.example` | 环境变量模板，换机部署时复制为`.env`                           |

---

## 换机部署检查清单

> **适用场景**：更换开发机、部署到新服务器、新成员加入团队时使用

### 前置条件检查

- [ ] **Node.js 环境**：确保 Node.js 版本 ≥ 18（推荐 20.x LTS）
  ```powershell
  node --version
  ```

- [ ] **MongoDB 服务**：确保 MongoDB 已启动并可连接
  ```powershell
  # 本机 MongoDB
  mongosh --version
  # 或使用 PowerShell 测试连接
  Test-NetConnection -ComputerName 127.0.0.1 -Port 27017
  ```

- [ ] **Git 客户端**：确保 Git 已安装
  ```powershell
  git --version
  ```

### 项目初始化步骤

#### 1. 克隆代码仓库

```powershell
git clone <your-repo-url>
cd sy-v5
```

#### 2. 环境变量配置

```powershell
# 复制环境变量模板
copy .env.example .env

# 使用记事本或其他编辑器编辑 .env
notepad .env
```

**关键配置项说明**：

| 配置项              | 说明                                     | 示例值                                       |
| ------------------- | ---------------------------------------- | -------------------------------------------- |
| `MONGODB_URI`       | MongoDB 连接字符串                       | `mongodb://127.0.0.1:27017`                  |
| `MONGODB_DB`        | 数据库名                                 | `micro_grad_app19`（与 `.env.example` 一致） |
| `PORT`              | 后端 HTTP 端口                           | `5019`                                       |
| `BIND_HOST`         | 绑定地址                                 | `127.0.0.1`（局域网访问时可改为 `0.0.0.0`）  |
| `PORT_RETRY_COUNT`  | 端口占用时递增重试次数                   | `20`                                         |
| `ADMIN_CLEAR_TOKEN` | 可选；非空时清空库须带头 `X-Admin-Token` | 强随机字符串                                 |

**⚠️ 重要提示**：
- **切勿**将包含真实连接信息的 `.env` 文件提交到 Git
- **权威模板**：以仓库根目录 **`.env.example`** 为准；若下文其它章节出现历史占位变量（如 JWT / 会话密钥），视为扩展备忘，**当前后端不以其为必需**
- MongoDB Atlas 连接串需包含用户名、密码、`tls=true` 等完整参数

#### 3. 安装项目依赖

```powershell
# 安装根目录依赖（后端）
npm install

# 安装前端依赖（新设备必做；与上面一步独立，不可省略）
npm install --prefix web
# 等价：cd web → npm install → cd ..
```

**安装验证**：
```powershell
# 检查后端依赖是否正确安装
npm list --depth=0

# 检查前端依赖是否正确安装
npm list --prefix web --depth=0
```

#### 4. 启动服务验证

```powershell
# 终端 1：启动后端服务
npm run dev

# 终端 2：启动前端服务（新开终端窗口）
npm run dev:web
```

**验证步骤**：

1. **后端验证**：浏览器访问 `http://127.0.0.1:5019/`（根路由返回服务信息与 API 索引；端口以控制台为准）
2. **前端验证**：访问 `http://127.0.0.1:5179`（见 `web/vite.config.ts`）
3. **数据库验证**：使用 MongoDB Compass 或 mongosh 查看是否创建了相应的数据库和集合

#### 5. 数据初始化（可选）

如需批量导入往年课程成绩（拆分 xlsx）：

```powershell
# 一键导入「数据/待导入/拆分结果」下全部成绩 xlsx；--clear 会清空相关业务集合
npm run import:test -- --clear

# 竞赛、往届名单等请用 Web「数据导入」或 API，见「HTTP API / 数据导入完整流程」
```

### 常见问题排查

| 问题现象             | 可能原因                   | 解决方案                                 |
| -------------------- | -------------------------- | ---------------------------------------- |
| `npm install` 报错   | Node.js 版本不匹配         | 升级或降级 Node.js 到 18.x 或 20.x       |
| MongoDB 连接失败     | MongoDB 未启动或端口被占用 | 检查 MongoDB 服务状态，确认端口配置      |
| 前端无法访问后端 API | 跨域配置问题               | 检查 Vite proxy 配置或后端 CORS 设置     |
| TypeScript 编译报错  | 依赖未正确安装             | 删除 `node_modules` 后重新 `npm install` |

### 端口配置说明

| 服务           | 默认端口 | 配置位置             | 冲突处理                                     |
| -------------- | -------- | -------------------- | -------------------------------------------- |
| 后端 API       | 5019     | `.env` 中的 `PORT`   | 自动递增尝试 `PORT+1…`（`PORT_RETRY_COUNT`） |
| 前端 DevServer | 5179     | `web/vite.config.ts` | 修改 `server.port` 配置                      |
| MongoDB        | 27017    | MongoDB 配置文件     | 修改 MongoDB 配置或使用非默认端口            |

---

## 数据导入完整流程

### 支持的数据类型

系统支持以下类型的数据导入（**Web 与 API 统一走** **`POST /api/v1/import/xlsx`**，字段 `documentType` 区分语义；详见上文「HTTP API」表）：

| 数据类型                                 | 文件格式      | 导入方式                                                     | 典型 `documentType`               | 存储集合                                                        |
| ---------------------------------------- | ------------- | ------------------------------------------------------------ | --------------------------------- | --------------------------------------------------------------- |
| 课程成绩（单课 / 多课工作簿）            | Excel (.xlsx) | Web「数据导入」或 API                                        | `COURSE_GRADEBOOK_SINGLE` 等      | `students`、`course_offerings`、`import_batches`                |
| 竞赛获奖（全校大表）                     | Excel (.xlsx) | Web「数据导入」或 API                                        | `COMPETITION_AWARDS_SCHOOL_WIDE`  | `students`、`import_batches`                                    |
| 已结业学生名单                           | Excel (.xlsx) | Web「数据导入」或 API                                        | `GRADUATED_STUDENTS_PROJECT_LIST` | `students`（写结业相关字段）                                    |
| 往年课程成绩（**仅**拆分后的单课目录树） | Excel (.xlsx) | **`npm run import:test`**（递归 **`数据/待导入/拆分结果`**） | （内部按单课表导入）              | `students`、`course_offerings`、`import_batches` 等（不含竞赛） |

### 导入前准备

#### 1. 文件格式检查

确保 Excel 文件符合以下要求：

- **文件格式**：`.xlsx`（不支持 `.xls`）
- **文件编码**：UTF-8（文件名建议使用英文或拼音）
- **数据完整性**：无合并单元格、无隐藏行列、无空行

#### 2. 数据模板对照

根据数据类型准备对应的列名：

**学生基本信息**：
- 学号（必填）
- 姓名
- 班级
- 学院
- ...

**课程成绩单**：
- 学号（必填）
- 课程编号
- 课程名称
- 学分
- 成绩
- 学期
- ...

### 导入操作步骤

#### 方式一：Web 界面导入（推荐）

1. **登录系统**：使用管理员账号登录
2. **进入导入页面**：导航至「数据导入」页面
3. **选择数据类型**：从下拉菜单选择导入的数据类型
4. **上传文件**：点击上传区域或拖拽文件
5. **确认导入**：检查预览信息，点击确认开始导入
6. **查看结果**：导入完成后查看导入统计和错误信息

#### 方式二：API 直接调用

```powershell
# 使用 curl 导入一门课程成绩单（示例：单课 xlsx + 学期；端口以 .env 为准）
curl -X POST http://127.0.0.1:5019/api/v1/import/xlsx `
  -H "X-Actor-Username: admin" `
  -H "X-Actor-Role: admin" `
  -F "file=@D:\sy-v5\数据\待导入\拆分结果\某目录\某课程.xlsx" `
  -F "documentType=COURSE_GRADEBOOK_SINGLE" `
  -F "semester=2024秋季"
```

#### 方式三：命令行一键导入往年课程成绩

```powershell
# 清空相关业务集后，递归导入「数据/待导入/拆分结果」下全部拆分成绩 xlsx
npm run import:test -- --clear

# 不清空，追加导入（同上目录）
npm run import:test
```

### 导入后验证

#### 1. 检查导入批次记录

```javascript
// MongoDB Compass 或 mongosh 执行
db.import_batches.find().sort({ importedAt: -1 }).limit(5)
```

#### 2. 检查数据统计

```javascript
// 学生总数
db.students.countDocuments()

// 按学院统计
db.students.aggregate([
  { $group: { _id: "$college", count: { $sum: 1 } } }
])

// 课程总数
db.course_offerings.countDocuments()

// 按学期统计课程
db.course_offerings.aggregate([
  { $group: { _id: "$semester", count: { $sum: 1 } } }
])
```

#### 3. 验证结业规则引擎

- 进入「结业管理」页面
- 选择或创建结业规则集
- 执行结业筛选
- 检查筛选结果是否符合预期

### 导入错误处理

#### 常见错误类型

| 错误类型                   | 错误描述       | 解决方案                 |
| -------------------------- | -------------- | ------------------------ |
| `FILE_FORMAT_ERROR`        | 文件格式不正确 | 确保为 `.xlsx` 格式      |
| `MISSING_REQUIRED_COLUMN`  | 缺少必填列     | 检查 Excel 列名是否匹配  |
| `DUPLICATE_STUDENT_ID`     | 学号重复       | 检查源数据，处理重复记录 |
| `INVALID_DATA_FORMAT`      | 数据格式错误   | 检查日期、数字等字段格式 |
| `MONGODB_CONNECTION_ERROR` | 数据库连接失败 | 检查 MongoDB 服务状态    |

#### 错误日志查询

```javascript
// 查询导入批次详情（包含错误信息）
db.import_batches.find({ parseErrors: { $exists: true, $ne: [] } })

// 查询审计日志中的导入记录
db.audit_logs.find({ action: "import" }).sort({ timestamp: -1 })
```

---

## 日常运维备忘

### 服务启动与停止

```powershell
# 启动后端服务（开发模式）
npm run dev

# 启动后端服务（生产模式）
npm start

# 启动前端开发服务器
npm run dev:web

# 构建前端（生产模式）
npm run build:web

# 预览生产构建
npm run preview:web
```

### 数据库备份与恢复

#### 备份

```powershell
# 使用 mongodump 备份整个数据库
mongodump --uri="mongodb://127.0.0.1:27017" --db=sy-v5 --out=D:\backup\sy-v5-backup-%Y%m%d

# 备份特定集合
mongodump --uri="mongodb://127.0.0.1:27017" --db=sy-v5 --collection=students --out=D:\backup
```

#### 恢复

```powershell
# 恢复整个数据库
mongorestore --uri="mongodb://127.0.0.1:27017" --db=sy-v5 D:\backup\sy-v5-backup-20260426

# 恢复特定集合
mongorestore --uri="mongodb://127.0.0.1:27017" --db=sy-v5 D:\backup\sy-v5-backup\students.bson
```

### 数据库维护

```javascript
// MongoDB Compass 或 mongosh 执行

// 1. 查看集合大小
db.students.stats()
db.course_offerings.stats()

// 2. 查看索引
db.students.getIndexes()

// 3. 重建索引（性能优化）
db.students.reIndex()

// 4. 清理孤儿文档（如有必要）
db.students.deleteMany({ name: { $exists: false } })

// 5. 删除旧批次数据（保留最近10个批次）
db.import_batches.deleteMany({
  _id: {
    $nin: db.import_batches.find().sort({ importedAt: -1 }).limit(10).toArray().map(d => d._id)
  }
})
```

### 日志查看

#### 后端日志

后端日志通常输出到控制台，可通过以下方式查看：

```powershell
# 使用 PowerShell 搜索日志
Get-Content server.log | Select-String "ERROR"

# 使用 grep（如已安装 Git Bash）
grep ERROR server.log
```

#### 审计日志查询

```javascript
// 查询所有操作
db.audit_logs.find().sort({ timestamp: -1 }).limit(100)

// 查询特定用户的操作
db.audit_logs.find({ actor: "admin" })

// 查询特定类型的操作
db.audit_logs.find({ action: { $in: ["import", "update", "delete"] } })

// 统计操作类型分布
db.audit_logs.aggregate([
  { $group: { _id: "$action", count: { $sum: 1 } } }
])
```

---

## 常见故障排查

### 后端服务无法启动

**现象**：执行 `npm run dev` 后服务立即退出

**排查步骤**：

1. **检查 Node.js 版本**
   ```powershell
   node --version
   # 应为 v18.x 或 v20.x
   ```

2. **检查端口占用**
   ```powershell
   netstat -ano | findstr :5019
   # 如有占用，记录 PID 后结束进程
   taskkill /PID <PID> /F
   ```

3. **检查 MongoDB 连接**
   ```powershell
   mongosh "mongodb://127.0.0.1:27017"
   # 确认能正常连接
   ```

4. **查看详细错误信息**
   ```powershell
   # 使用 debug 模式启动
   DEBUG=* npm run dev
   ```

### 前端构建失败

**现象**：执行 `npm run build:web` 报错

**排查步骤**：

1. **清除缓存重试**
   ```powershell
   Remove-Item -Recurse -Force web\node_modules
   Remove-Item -Recurse -Force web\dist
   Remove-Item -Force web\node_modules\.vite
   npm install --prefix web
   npm run build:web
   ```

2. **检查 TypeScript 类型错误**
   ```powershell
   npm run type-check:web
   ```

3. **检查依赖冲突**
   ```powershell
   npm ls --prefix web
   ```

### 数据导入失败

**现象**：上传文件后导入报错或无响应

**排查步骤**：

1. **检查文件格式**
   - 确认为 `.xlsx` 格式（非 `.xls`）
   - 尝试用 Excel 另存为重新保存

2. **检查文件大小**
   - 单文件不应超过约 **80MB**（与后端上传限制一致；过大仍建议拆分后分批导入）
   - 大文件建议拆分后分批导入

3. **查看导入批次记录**
   ```javascript
   db.import_batches.find().sort({ importedAt: -1 }).limit(1)
   // 检查 parseErrors 字段中的错误信息
   ```

4. **检查审计日志**
   ```javascript
   db.audit_logs.find({ action: "import" }).sort({ timestamp: -1 }).limit(1)
   ```

### 结业筛选结果不准确

**现象**：结业筛选结果与预期不符

**排查步骤**：

1. **检查规则配置**
   - 确认规则集名称、课程匹配模式等参数正确
   - 确认课程名称子串、竞赛名称等条件设置准确

2. **检查学生数据**
   ```javascript
   // 随机抽取几名学生检查数据完整性
   db.students.find().limit(5)
   ```

3. **检查课程数据**
   ```javascript
   // 查看课程名称分布
   db.course_offerings.aggregate([
     { $group: { _id: "$courseName", count: { $sum: 1 } } },
     { $sort: { count: -1 } }
   ])
   ```

4. **强制重新计算快照**
   - 进入「结业管理」页面
   - 点击「重新计算评估快照」按钮
   - 等待计算完成后再次筛选

### 性能问题

**现象**：页面加载缓慢、查询响应时间长

**排查步骤**：

1. **检查数据库索引**
   ```javascript
   // 查看各集合索引
   db.students.getIndexes()
   db.course_offerings.getIndexes()
   db.graduation_eval_snapshots.getIndexes()

   // 重建索引（如有损坏）
   db.students.reIndex()
   ```

2. **检查集合大小**
   ```javascript
   db.students.stats()
   db.course_offerings.stats()
   ```

3. **优化查询**
   - 避免全表扫描
   - 使用投影减少返回字段
   - 添加适当的分页

4. **清理旧数据**
   ```javascript
   // 删除超过1年的审计日志
   db.audit_logs.deleteMany({
     timestamp: { $lt: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000) }
   })
   ```

---

## 重要注意事项

### 安全相关

| 注意事项                | 说明                                                         |
| ----------------------- | ------------------------------------------------------------ |
| **环境变量管理**        | 永远不要将包含敏感信息的 `.env` 文件提交到 Git               |
| **`ADMIN_CLEAR_TOKEN`** | 若启用清空库保护：生产环境必须使用强随机串，且仅注入部署环境 |
| **MongoDB 认证**        | 生产环境建议启用 MongoDB 认证和授权                          |
| **HTTPS 部署**          | 生产环境必须使用 HTTPS                                       |
| **输入验证**            | 所有用户输入必须在后端进行严格验证                           |
| **SQL/NoSQL 注入**      | 使用参数化查询，避免字符串拼接                               |

### 数据完整性

| 注意事项         | 说明                                           |
| ---------------- | ---------------------------------------------- |
| **导入前备份**   | 重要数据导入前务必备份数据库                   |
| **测试环境验证** | 新功能或规则变更先在测试环境验证               |
| **批次管理**     | 使用 import_batch 追踪每次导入                 |
| **审计日志**     | 重要操作均记录在审计日志中，便于追溯           |
| **数据校验**     | 定期检查数据完整性（如学号唯一性、成绩范围等） |

### 版本控制

| 注意事项     | 说明                                       |
| ------------ | ------------------------------------------ |
| **提交规范** | 遵循约定式提交规范（Conventional Commits） |
| **分支策略** | 使用 Git Flow 或 GitHub Flow 分支模型      |
| **代码审查** | 重要变更需经过代码审查                     |
| **标签管理** | 每次发布打版本标签（如 v1.0.0）            |

### 性能优化

| 注意事项     | 说明                       |
| ------------ | -------------------------- |
| **索引设计** | 为常用查询字段创建索引     |
| **查询优化** | 避免返回过多数据，使用分页 |
| **缓存策略** | 合理使用缓存减少数据库访问 |
| **前端优化** | 使用代码分割、懒加载等技术 |
| **定期维护** | 定期清理旧数据、重建索引   |

---

## 技术支持与资源

### 相关文档

- [MongoDB 官方文档](https://www.mongodb.com/docs/)
- [Express.js 官方文档](https://expressjs.com/)
- [React 官方文档](https://react.dev/)
- [Vite 官方文档](https://vitejs.dev/)
- [TypeScript 官方文档](https://www.typescriptlang.org/)

### 常用工具

| 工具            | 用途                   | 下载地址                                     |
| --------------- | ---------------------- | -------------------------------------------- |
| MongoDB Compass | MongoDB 图形化管理工具 | https://www.mongodb.com/try/download/compass |
| VS Code         | 代码编辑器             | https://code.visualstudio.com/               |
| Postman         | API 测试工具           | https://www.postman.com/                     |
| DBeaver         | 通用数据库工具         | https://dbeaver.io/                          |

### 快速命令参考卡

```powershell
# === 新设备安装依赖（根目录 + web）===
npm install
npm install --prefix web   # 或 cd web → npm install

# === 启动服务 ===
npm run dev              # 启动后端
npm run dev:web          # 启动前端

# === 构建 ===
npm run build:web        # 构建前端
npm run build            # 后端类型检查

# === 数据导入 ===
npm run import:test      # 从「数据/待导入/拆分结果」导入课程成绩

# === 数据库 ===
mongodump               # 备份数据库
mongorestore            # 恢复数据库
mongosh                 # 连接数据库

# === Git ===
git status              # 查看状态
git pull                # 拉取更新
git add .               # 添加所有更改
git commit -m "msg"     # 提交更改
git push                # 推送到远程
```

---

## 📋 部署与使用备忘录

### 首次部署检查清单

在新环境（新电脑/新服务器）首次部署时，请按以下步骤逐一检查：

#### 1. 环境准备
- [ ] **Node.js 版本检查**
  ```powershell
  node --version  # 应显示 ≥ 18，推荐 20.x LTS
  ```
  如果版本不符，请从 [Node.js 官网](https://nodejs.org/) 下载安装 LTS 版本

- [ ] **MongoDB 服务状态检查**
  ```powershell
  # Windows 服务管理器中确认 MongoDB 服务已启动
  # 或使用命令检查
  mongod --version  # 确认已安装
  ```
  连接测试：`mongodb://127.0.0.1:27017`

#### 2. 配置文件设置
- [ ] **复制环境变量模板**
  ```powershell
  copy .env.example .env
  ```

- [ ] **编辑 `.env` 文件，设置以下关键参数**（与 `.env.example` 对齐）
  - `MONGODB_URI`、`MONGODB_DB`：数据库连接与库名
  - `PORT`、`BIND_HOST`、`PORT_RETRY_COUNT`：HTTP 监听与端口避让
  - `ADMIN_CLEAR_TOKEN`（可选）：限制「清空业务数据」等敏感操作

#### 3. 依赖安装
- [ ] **安装根目录依赖**
  ```powershell
  npm install
  ```

- [ ] **安装前端依赖**
  ```powershell
  npm install --prefix web
  ```

#### 4. 数据库初始化
- [ ] **创建必要的数据库索引**（首次运行后端时自动创建，也可手动触发）
  ```powershell
  # 启动后端后，访问索引创建接口（如已实现）
  ```

- [ ] **一键导入往年课程成绩（可选）**：确保 `数据/待导入/拆分结果/` 内已有拆分 xlsx
  ```powershell
  npm run import:test
  # 如需先清空业务数据再导入
  npm run import:test -- --clear
  ```

#### 5. 服务启动验证
- [ ] **启动后端服务**
  ```powershell
  npm run dev
  # 控制台应打印实际监听端口（默认多为 5019，占用时可能递增）
  ```

- [ ] **新开终端，启动前端服务**
  ```powershell
  npm run dev:web
  # 应显示 Local: http://127.0.0.1:5179（见 web/vite.config.ts）
  ```

- [ ] **访问系统**
  - 打开浏览器访问 `http://127.0.0.1:5179`
  - 使用演示账号登录（前端为 localStorage 会话演示；非生产级认证）

### 日常运维备忘

#### 数据导入注意事项
- **Excel 文件格式**：
  - 支持 `.xlsx` 格式
  - 文件名尽量使用 UTF-8 编码，避免特殊字符
  - 必需字段：学号、姓名、课程、成绩等（具体见需求文档）

- **导入前检查**：
  - 确认 Excel 文件无密码保护
  - 确认数据完整性（无空行、缺失关键字段）
  - 建议先备份当前数据库

- **导入后验证**：
  - 检查导入日志（`import_batches` 集合）
  - 随机抽样验证数据准确性
  - 运行结业筛选规则，确认结果符合预期

#### 结业规则配置
- **规则版本管理**：
  - 每次修改规则后，系统会自动创建新版本
  - 历史规则保留，不会影响已结业学生的评估结果
  - 建议：规则变更前先在测试环境验证

- **规则生效时机**：
  - 规则发布后，系统会自动触发全量重算（异步任务）
  - 大量数据时，重算可能需要较长时间，请耐心等待
  - 可在「审计日志」中查看任务执行状态

#### 故障排查指南

**常见问题1：后端无法连接 MongoDB**
- 症状：启动后端时报错 `MongoNetworkError`
- 排查：
  1. 检查 MongoDB 服务是否启动
  2. 检查 `.env` 中的 `MONGODB_URI` 是否正确
  3. 检查防火墙是否阻止端口 27017
  4. 如使用 Atlas，确认 IP 白名单配置

**常见问题2：前端无法访问后端 API**
- 症状：浏览器控制台报错 `Network Error` 或 `404`
- 排查：
  1. 确认后端服务已启动（访问 `http://127.0.0.1:5019/`，以实际端口为准）
  2. 检查 `web/vite.config.ts` 中的代理配置
  3. 检查端口是否冲突（修改 `.env` 中的 `PORT`）

**常见问题3：数据导入后查询不到**
- 症状：导入成功，但查询列表为空
- 排查：
  1. 检查 `import_batches` 中是否有对应批次记录
  2. 检查 MongoDB 查询条件是否正确
  3. 查看后端日志，确认无错误信息
  4. 使用 MongoDB Compass 直接查询数据库验证

**常见问题4：结业筛选结果不符合预期**
- 症状：某些学生本应达标但显示不达标
- 排查：
  1. 检查规则配置是否正确（课程名称、竞赛名称等）
  2. 检查学生数据中的课程记录、获奖记录是否完整
  3. 查看 `graduation_eval_snapshots` 中的详细评估结果
  4. 确认规则已发布并触发重算

#### 数据备份与恢复

**备份策略**：
- 定期备份 MongoDB 数据（建议每周或每次重大操作前）
- 使用 `mongodump` 工具：
  ```powershell
  mongodump --host 127.0.0.1:27017 --out backup\%date:~0,10%
  ```

**恢复操作**：
- 使用 `mongorestore` 工具：
  ```powershell
  mongorestore --host 127.0.0.1:27017 backup\2026-04-26
  ```

**重要提醒**：
- 恢复前务必备份当前数据
- 恢复后需重新导入必要的索引

#### 性能优化建议

**数据库层面**：
- 确保 `students`、`course_offerings`、`graduation_eval_snapshots` 等集合的索引已创建
- 定期清理过期的 `import_batches` 和 `audit_logs` 数据
- 监控 MongoDB 慢查询日志

**应用层面**：
- 大规模数据导入时，建议分批导入（每次 ≤ 5000 条）
- 结业筛选使用「快照模式」，避免实时计算
- 前端列表查询添加分页参数，避免一次加载过多数据

#### 安全建议

- **定期更新依赖**：`npm update`（注意测试兼容性）
- **修改默认密码**：首次部署后立即修改管理员密码
- **限制访问 IP**：生产环境配置防火墙规则，仅允许内网访问
- **启用 HTTPS**：生产环境建议使用反向代理（Nginx/Apache）并配置 SSL
- **日志监控**：定期检查 `audit_logs`，发现异常操作及时处理

### 技术债务与改进计划

当前系统的已知限制与未来优化方向：

1. **异步任务队列**：目前使用简单异步函数，未来可引入 Redis + Bull 队列，提升大规模数据处理的可靠性
2. **缓存层**：热点数据（如规则配置）可增加 Redis 缓存，减少数据库查询
3. **批量导入优化**：当前单线程处理，未来可考虑多线程或流式处理
4. **前端状态管理**：目前使用 useState，复杂场景可引入 Redux 或 Zustand
5. **单元测试**：核心业务逻辑应补充单元测试，保障代码质量

### 关键配置说明

#### .env 环境变量详解

```bash
# 以下为与本仓库 .env.example 一致的「最小可用集」；其余变量若出现在旧版备忘中，请以此为准取舍。

PORT=5019
BIND_HOST=127.0.0.1
PORT_RETRY_COUNT=20
MONGODB_URI=mongodb://127.0.0.1:27017
MONGODB_DB=micro_grad_app19
ADMIN_CLEAR_TOKEN=

# 前端开发端口由 web/vite.config.ts 的 server.port 管理（默认 5179），不必写进根 .env。
```

#### 关键端口说明

| 端口  | 服务           | 说明                               |
| ----- | -------------- | ---------------------------------- |
| 5019  | 后端 API       | Express 服务器（占用时可自动递增） |
| 5179  | 前端开发服务器 | Vite（`web/vite.config.ts`）       |
| 27017 | MongoDB        | 数据库服务                         |

### 重要联系人信息

> **提示**：建议在此处记录相关负责人的联系方式，以便紧急情况下快速联系

- **技术负责人**：
- **业务负责人**：
- **系统管理员**：

---

## 快速参考

### 常用文件路径

| 功能       | 文件路径              |
| ---------- | --------------------- |
| 后端入口   | `server/index.ts`     |
| 前端入口   | `web/src/main.tsx`    |
| 环境配置   | `.env`                |
| 数据库连接 | `server/config/db.ts` |
| API 路由   | `server/routes/`      |
| 页面组件   | `web/src/pages/`      |

### 常用命令速查

```powershell
# 新设备首次：根目录与 web 都要安装依赖
npm install
npm install --prefix web   # 或 cd web → npm install

# 开发环境
npm run dev              # 启动后端（热更新）
npm run dev:web          # 启动前端（热更新）

# 构建与生产
npm run build:all        # 构建前端 + 后端类型检查
npm run build:web        # 仅构建前端

# 数据导入（仅 数据/待导入/拆分结果 下 xlsx）
npm run import:test
npm run import:test -- --clear

# 数据库操作
# （需先启动 MongoDB）
mongosh                 # 连接到 MongoDB shell
```

---

*Last updated: 2026-05-11*
