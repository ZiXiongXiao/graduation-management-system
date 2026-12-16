# Docker Compose 一键部署

`app`（Node + 已构建的前端）+ `mongo`（MongoDB 7）+ `mongo-init`（自动 `mongorestore` 种子库）。

---

## Win10 换机：要不要先清空？

有三种「数据/端口」，不要混在一起：

| 位置 | 是什么 | 会不会和 Docker 冲突 |
| ---- | ------ | -------------------- |
| **本机已装的 MongoDB**（Windows 服务，27017） | 宿主机上的库，例如也有 `micro_grad_app19` | **不会**被 Docker 应用自动读写；应用只连容器里的 `mongo`。可能**抢端口**（见下）。 |
| **Docker 卷 `mongo_data`** | 容器内 Mongo 的真实数据 | 和种子导入有关；**和本机 Mongo 无关**。 |
| **`docker-deploy/mongo-seed/`** | 从旧机拷过来的 `mongodump` 文件 | 仅在一次启动时由 `mongo-init` 导入到**容器库**。 |

结论：

- **不必**为了跑 Docker 去清空本机 MongoDB 里的数据（除非你非要释放 27017 端口）。
- **只有**下面两种情况才需要「清空」：
  1. **端口冲突**：新机也开着本机 Mongo，占用了 `27017` → 改 `MONGO_HOST_PORT=27018` 再启动，或停掉本机 Mongo 服务。
  2. **容器里已是旧/错数据**，你又想用种子**覆盖** → `docker compose down -v` 后重导，或设 `MONGO_FORCE_RESTORE=1`（见下文）。

---

## 两步走（推荐）

### 第 1 步：在有数据的旧机器导出库

库名 **`micro_grad_app19`**（与 `.env.example` 一致）。在项目根目录：

```powershell
npm run docker:dump
```

或：

```powershell
.\scripts\docker-dump-db.ps1
```

生成目录：`docker-deploy/mongo-seed/micro_grad_app19/`（含 `students.bson` 等）。  
把整个 **`docker-deploy/mongo-seed`** 文件夹拷到新机器（U 盘 / 网盘 / 和代码一起复制均可；勿提交公网 Git）。

需要带到新机的至少包括：

- 整个项目代码（或 `git clone` 后再拷入 `mongo-seed`）
- **`docker-deploy/mongo-seed/micro_grad_app19/`**（必须有 `*.bson`）
- 新机执行一次：`copy docker-deploy\.env.docker.example docker-deploy\.env.docker`

### 第 2 步：在新机器一条命令启动

```powershell
copy docker-deploy\.env.docker.example docker-deploy\.env.docker
npm run docker:up
```

等价于：

```powershell
docker compose up -d --build
```

浏览器访问：**http://127.0.0.1:6019**（账号以库里 `users` 为准；空库且配置了 `DEFAULT_ADMIN_PASSWORD` 时，系统会创建管理员 `admin`）。

---

## 服务说明

| 服务        | 说明 |
| ----------- | ---- |
| `mongo`     | MongoDB 7，数据卷 `mongo_data` |
| `mongo-init`| 一次性：若 `mongo-seed/micro_grad_app19` 存在且库内无学生，则 `mongorestore --drop` |
| `app`       | 等 `mongo-init` 完成后启动 Express，托管 `web/dist` |

`mongo-init` 完成后**不会**在 Web 端再导入 Excel；业务数据来自种子 dump。

### 新机第一次启动时，`mongo-init` 会怎样？

- 容器里 **`students` 数量为 0**（全新卷或空库）且种子目录存在 → **自动 `mongorestore --drop`**，无需 Web 导入。
- 容器里**已有学生数据**（例如你之前在这台机子上跑过 compose）→ **跳过导入**，避免误覆盖；日志里会看到 `skip restore`。
- 想**强制用种子覆盖**容器内已有库：  
  `MONGO_FORCE_RESTORE=1 docker compose up -d --build`  
  或先 `docker compose down -v`（删掉容器数据卷）再 `up -d --build`（更干净）。

---

## 配置（`docker-deploy/.env.docker`）

```env
PORT=6019
BIND_HOST=0.0.0.0
MONGODB_URI=mongodb://mongo:27017
MONGODB_DB=micro_grad_app19
ADMIN_CLEAR_TOKEN=change_me_to_a_strong_random_token
DEFAULT_ADMIN_PASSWORD=change_me_before_first_run
MONGO_FORCE_RESTORE=0
```

- **`MONGODB_URI`** 必须写服务名 **`mongo`**，不能写 `127.0.0.1`。
- 本机已有 Mongo 占用 27017 时，可在根目录 `.env` 或 compose 环境变量设 **`MONGO_HOST_PORT=27018`**。

---

## 常用命令

```powershell
# 启动（根目录）
docker compose up -d --build

# 状态 / 日志
docker compose ps
docker compose logs -f app
docker compose logs -f mongo-init

# 停止（保留数据库卷）
docker compose down

# 停止并清空库（危险）
docker compose down -v
```

### 强制用种子覆盖已有数据

```powershell
$env:MONGO_FORCE_RESTORE="1"
docker compose up -d --build
```

---

## 仅宿主机有 Mongo、未装 mongodump

```powershell
docker run --rm --network host -v "${PWD}/docker-deploy/mongo-seed:/out" mongo:7 mongodump --uri="mongodb://127.0.0.1:27017" --db=micro_grad_app19 --out=/out
```

---

## 文件一览

| 路径 | 作用 |
| ---- | ---- |
| `docker-compose.yml`（根目录） | 引用本目录 compose |
| `Dockerfile` | 多阶段：安装依赖 + `npm run build:web` |
| `mongo-init/restore.sh` | 自动还原脚本 |
| `mongo-seed/` | mongodump 输出（已 gitignore） |
| `.env.docker.example` | 环境变量模板 |

---

## 故障排查

1. **页面打不开**：`docker compose ps`，看 `app` 是否 Up；`docker compose logs -f app`。
2. **库是空的**：确认存在 `docker-deploy/mongo-seed/micro_grad_app19/*.bson`；看 `docker compose logs mongo-init`。
3. **已有数据未覆盖**：默认跳过；设 `MONGO_FORCE_RESTORE=1` 后重建，或 `docker compose down -v` 后重导。
4. **改代码未生效**：生产镜像需重新 `docker compose up -d --build`。
