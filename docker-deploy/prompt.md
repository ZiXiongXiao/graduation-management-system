已为项目配好 **Docker Compose 一键部署**，并支持 **mongodump → 启动时自动 mongorestore**（不必在 Web 里再导 Excel）。

当前仓库里已从本机导出 **`micro_grad_app19`**（7713 名学生 + 各集合），种子在 `docker-deploy/mongo-seed/micro_grad_app19/`。

---

## 你在 `D:\sy-v5-mode1-2-0520` 上的操作

### 1. 在有数据的机器导出库（只需做一次）

```powershell
cd D:\sy-v5-mode1-2-0520   # 或本仓库 sy-v5-2modes-docker
npm run docker:dump
```

等价于：

```powershell
mongodump --uri="mongodb://127.0.0.1:27017" --db=micro_grad_app19 --out=docker-deploy\mongo-seed
```

会得到：`docker-deploy\mongo-seed\micro_grad_app19\*.bson`  
换机时把整个 **`docker-deploy\mongo-seed`** 文件夹拷过去（体积较大，未进 Git）。

### 2. 一条命令 build + 启动

```powershell
copy docker-deploy\.env.docker.example docker-deploy\.env.docker
docker compose up -d --build
```

或：

```powershell
npm run docker:up
```

### 3. 访问

浏览器打开：**http://127.0.0.1:6019**  
（前后端一体：Express 托管 `web/dist`，API 同源 `/api`）

登录账号来自库里 **`users`**；空库且配置 `DEFAULT_ADMIN_PASSWORD` 时才会自动创建 `admin`。

---

## 架构说明

| 服务 | 作用 |
|------|------|
| **mongo** | MongoDB 7，数据卷持久化 |
| **mongo-init** | 启动后若种子存在且 `students` 为空 → `mongorestore --drop` |
| **app** | Node 20 镜像：`npm ci` + `build:web` + `npm run start` |

`MONGODB_DB` 已与本地开发一致：**`micro_grad_app19`**（不是以前的 `_docker` 后缀）。

---

## 常用命令

```powershell
docker compose ps
docker compose logs -f mongo-init   # 看是否还原成功
docker compose logs -f app
docker compose down                 # 停服务，保留数据卷
docker compose down -v              # 清空容器内数据库（危险）
```

**强制用种子覆盖已有数据：**

```powershell
$env:MONGO_FORCE_RESTORE="1"
docker compose up -d --build
```

**本机 27017 已被 Windows Mongo 占用时**，在启动前设：

```powershell
$env:MONGO_HOST_PORT="27018"
docker compose up -d --build
```

---

## 文档位置

- 详细说明：`docker-deploy/README.md`
- 主 README 已增加「Docker 一键部署」章节

---

## 说明

本环境构建 **app** 镜像时拉取 `node:20-alpine` 因网络超时失败；你本机 Docker 能正常访问 Docker Hub 时，`docker compose up -d --build` 应可完成。若仍失败，可配置镜像加速或先 `docker pull node:20-alpine` 再重试。

更完整的步骤与排错见 **`docker-deploy/README.md`**。若你希望把 `docker-deploy/.env.docker` 也自动生成进 `docker-up.ps1` 且默认改端口，可以说一下你的 27017 是否常被占用。