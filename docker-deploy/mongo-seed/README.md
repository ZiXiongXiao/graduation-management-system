# MongoDB 种子数据（mongodump 输出）

将本机库 **`micro_grad_app19`** 导出到此目录后，Docker 首次启动会自动 `mongorestore`，无需在 Web 端手动导入。

## 导出（在**有数据**的旧机器上执行）

PowerShell（项目根目录）：

```powershell
.\scripts\docker-dump-db.ps1
```

或手动：

```powershell
mongodump --uri="mongodb://127.0.0.1:27017" --db=micro_grad_app19 --out=docker-deploy\mongo-seed
```

完成后应存在目录：`docker-deploy/mongo-seed/micro_grad_app19/`（内含 `*.bson` 与 `*.metadata.json`）。

## 说明

- 种子目录已加入 `.gitignore`（体积大），请自行备份 `mongo-seed` 文件夹。
- 若容器内已有学生数据，默认**不会**覆盖；需强制重导时：`MONGO_FORCE_RESTORE=1 docker compose up -d --build`（见 `docker-deploy/README.md`）。
