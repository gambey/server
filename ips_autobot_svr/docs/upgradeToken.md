# Token 升级操作文档（Access + Refresh Token）

本次改造把「单个 7 天 JWT」升级为 **短效 Access Token（12 小时）+ 可轮换 Refresh Token（30 天，绑定设备 MAC）**，实现「既安全又让用户无感」。客户端在 Access 过期时自动用 Refresh 续期，用户无感；改密 / 禁用 / 解绑 MAC 时服务端会撤销 Refresh，安全可控。

> 适用范围：服务端 `ips_autobot_svr` + 客户端 `client`（智灵）+ `client_yifei`（翼飞）。

---

## 1. 本次改了什么

### 1.1 服务端 `ips_autobot_svr`

| 项 | 内容 |
|----|------|
| 新表 | `user_refresh_tokens`（存 refresh 的 sha256、app、绑定 MAC、过期时间、是否撤销） |
| 迁移脚本 | `scripts/migrate-add-refresh-tokens.js`（`npm run db:migrate-refresh-tokens`） |
| 新服务 | `src/services/refreshTokenService.js`（签发 / 轮换 / 撤销） |
| 登录 | `POST /api/users/login` 支持传 `app` 和 `mac_addr`，返回体新增 `refreshToken` |
| 新接口 | `POST /api/users/token/refresh` 用 refresh 换新 access（轮换 refresh，校验 MAC） |
| 新接口 | `POST /api/users/logout` 按 refresh 撤销（access 过期也可用） |
| 撤销联动 | 改密码、禁用用户、解绑 MAC 时撤销对应 refresh |
| 配置 | `JWT_EXPIRES_IN` 默认 `12h`；新增 `REFRESH_TOKEN_EXPIRES_DAYS` 默认 `30` |
| 文档 | 重新生成了 `api.md` / `docs/openapi.json` |

### 1.2 客户端（智灵 + 翼飞）

- 登录携带本机 MAC 与 `app`，保存 access + refresh（均 DPAPI 加密存 `auth.json`）
- 任意接口返回 `401` 时，自动调用 `token/refresh` 换新 token 并重试一次（并发去重，用户无感）
- refresh 也失败时触发 `SessionExpired`，自动回到登录界面
- 退出登录会调用 `logout` 撤销服务端 refresh

---

## 2. 关键决策（已确认）

| 项 | 值 |
|----|-----|
| Access Token 有效期 | **12 小时** |
| Refresh Token 有效期 | 30 天 |
| Refresh 轮换 | **开启**（每次刷新作废旧 refresh、下发新 refresh） |
| 设备 MAC 绑定校验 | **开启**（登录带 MAC 后，刷新必须 MAC 一致） |

---

## 3. 部署操作步骤（服务器）

> 以下命令在服务器项目目录（含 `docker-compose.yml`）执行。假设目录为 `/opt/ips_autobot_svr`，请按实际调整。

### 步骤 1：拉取最新代码

```bash
cd /opt/ips_autobot_svr
git pull        # 或用你现有的部署方式同步最新代码
```

### 步骤 2：确认环境变量

编辑服务器上的 `.env`，确保包含（没有则新增）：

```bash
JWT_EXPIRES_IN=12h
REFRESH_TOKEN_EXPIRES_DAYS=30
```

> `JWT_SECRET` 保持不变即可；若本次顺便更换了 `JWT_SECRET`，所有旧 access 会立即失效（用户需重新登录一次），属正常。

### 步骤 3：重建并启动应用容器

开发/一般环境：

```bash
docker compose up -d --build app
```

生产环境（叠加 prod 覆盖）：

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build app
```

### 步骤 4：执行数据库迁移（创建 `user_refresh_tokens` 表）

一般环境：

```bash
docker compose exec app npm run db:migrate-refresh-tokens
```

生产环境：

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T app npm run db:migrate-refresh-tokens
```

成功输出：`Table user_refresh_tokens ready.`

> 该脚本使用 `CREATE TABLE IF NOT EXISTS`，可重复执行、幂等安全。

### 步骤 5：验证表已创建

```bash
docker compose exec mysql mysql -uroot -p -e "USE ips_autobot; SHOW TABLES LIKE 'user_refresh_tokens'; DESC ips_autobot.user_refresh_tokens;"
```

### 步骤 6：冒烟测试（可选但推荐）

```bash
# 1. 登录（带 app 才会返回 refreshToken）
curl -s -X POST http://127.0.0.1:3000/api/users/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"测试账号","passwordEncrypted":"<RSA密文>","app":"yifei","mac_addr":"AA:BB:CC:DD:EE:FF"}'

# 返回 data.token 与 data.refreshToken

# 2. 用 refreshToken 换新 access（MAC 要与登录时一致）
curl -s -X POST http://127.0.0.1:3000/api/users/token/refresh \
  -H 'Content-Type: application/json' \
  -d '{"refreshToken":"<上一步的refreshToken>","app":"yifei","mac_addr":"AA:BB:CC:DD:EE:FF"}'

# 3. 登出撤销
curl -s -X POST http://127.0.0.1:3000/api/users/logout \
  -H 'Content-Type: application/json' \
  -d '{"refreshToken":"<refreshToken>"}'
```

---

## 4. 客户端发布

两个客户端已改造并本地构建通过。发布流程与以往一致：

```powershell
# 智灵
cd E:\workspace\ipspool\client\IpspoolAutomation
dotnet build IpspoolAutomation.csproj -c Release
# 或按现有 publish 脚本打包

# 翼飞
cd E:\workspace\ipspool\client_yifei\yifei
dotnet build -c Release
```

注意事项：

- 客户端 `appsettings.json` 的 `ApiBaseUrl` 需指向已升级的服务端。
- 旧版客户端仍可登录（服务端兼容不传 `app` 的登录，只是拿不到 refreshToken、不具备无感续期）。**建议同步升级客户端**才能获得无感体验。
- 用户首次用新客户端登录后，`auth.json` 会保存加密后的 access + refresh；旧的明文 token 会被自动迁移为 DPAPI 加密。

---

## 5. 升级顺序建议

1. 先升级并重启**服务端**、执行迁移（步骤 1–5）。此时旧客户端照常工作。
2. 再灰度/全量发布**客户端**。新客户端即可享受 12 小时 access + 自动续期。

> 服务端向后兼容，先后顺序不会导致老用户掉线。

---

## 6. 回滚方案

若需回滚：

1. 客户端：回退到上一个客户端版本（旧版只用单 JWT，正常工作）。
2. 服务端：回退代码并重启；可把 `.env` 的 `JWT_EXPIRES_IN` 改回 `7d`。
3. `user_refresh_tokens` 表可保留（不影响旧逻辑），也可手动 `DROP TABLE user_refresh_tokens;`。

---

## 7. 常见问题

| 现象 | 原因 / 处理 |
|------|-------------|
| `npm error Missing script: db:migrate-refresh-tokens` | 服务端代码未更新，先 `git pull` 再重建容器 |
| 刷新返回 401 `MAC does not match refresh token binding` | 换了网卡/设备。让用户重新登录一次即可重新绑定 |
| 刷新返回 403 `User disabled` | 用户被禁用，属预期；需管理员启用后重新登录 |
| 改密后客户端掉线 | 预期行为：改密会撤销所有 refresh，需重新登录 |
| 登录不返回 refreshToken | 登录请求未带 `app` 字段（旧客户端或调试直连）。新客户端会自动带上 |
| 用户频繁要重新登录 | 检查服务端 `.env` 是否漏配或误设了很短的 `JWT_EXPIRES_IN` / `REFRESH_TOKEN_EXPIRES_DAYS`；并确认客户端版本已包含「仅 401/403 续期失败才踢登录」的修复（网络超时不得 `SessionExpired`） |
| 改绑 MAC 后续期失败 | 新服务端 `PUT /api/users/mac` 会同步更新该用户该 app 下未撤销 refresh 行的 `mac_addr`；客户端续期应发送绑定 MAC（`BoundMac`），不要每次取本机第一块网卡 |

### 客户端续期约定（防误掉线）

- **仅当** `POST /api/users/token/refresh` 返回 **401/403**（或本地无 refresh）时，才触发 `SessionExpired` → 登出并撤销。
- 超时、网络错误、5xx 等瞬时失败：**保留** access/refresh，不登出、不调用 logout 撤销。
- 续期请求优先使用已持久化的绑定 MAC（`BoundMac`），避免 VPN/网卡顺序变化导致 MAC mismatch。
- 客户端可在 access 剩余不足约 1 小时时主动续期；主动续期同样遵守上述鉴权/瞬时区分。
- `putMac` 改绑 MAC 后服务端会同步 refresh 表绑定；**不要**在每次登录时撤销该用户全部 refresh（保留多设备）。同一台机多开并共用同一 `auth.json` 仍是轮换 refresh 的已知限制。

---

## 8. 相关文件索引

服务端：

- `scripts/migrate-add-refresh-tokens.js`
- `src/services/refreshTokenService.js`（issue / rotate / revoke / `updateMacForUserApp`）
- `src/controllers/userController.js`（login / refreshAccessToken / logout / putMac 同步 MAC / 撤销联动）
- `src/routes/user.js`（新增路由与 OpenAPI 注释）
- `src/config/index.js`、`.env` / `.env.example` / `.env.production`
- `api.md`、`docs/openapi.json`

客户端（智灵 `client/IpspoolAutomation`、翼飞 `client_yifei/yifei` 结构一致）：

- `Services/ApiClient.cs`（401 自动续期、鉴权失败门控、BoundMac、主动续期 / logout）
- `Services/AuthService.cs`（access + refresh 持久化、BoundMac 同步、SessionExpired）
- `Services/TokenProtector.cs`（DPAPI 加密）
- `Models/Auth/`（LoginRequest / LoginResult / UserLoginRequest / UserLoginResponse / TokenRefreshResult）
- `App.xaml.cs`（注入 MAC 提供者、主动续期定时器、SessionExpired 跳登录）
