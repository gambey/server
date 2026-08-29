# 客户端版本更新控制（VerCtl）

本文说明智灵 / 翼飞客户端的**版本更新控制原理、策略与维护步骤**。  
发布落盘细节（目录、`version.json` 字段示例）亦可对照 [client-release.md](./client-release.md)。

---

## 1. 控制目标


| 目标       | 做法                                                  |
| -------- | --------------------------------------------------- |
| 用户可收到新版本 | 服务端维护「线上最新版」元数据与 EXE                                |
| 用户不被强制打断 | **可选更新**：可「立即更新」或「稍后」                               |
| 更新包可信    | 下载后校验 **SHA256**，失败不覆盖本机 EXE                        |
| 运维简单     | 不改数据库；替换磁盘文件即可切换线上版本                                |
| 两端独立     | `zhiling` / `yifei` 各自一套 `version.json` + `app.exe` |


---

## 2. 控制原理

### 2.1 谁决定「线上版本」

**服务器磁盘**上的发布目录是唯一真相来源（Source of Truth）：

```text
releases/
  zhiling/version.json + app.exe
  yifei/version.json   + app.exe
```

- `version.json.version` = 当前对外宣布的最新版本号  
- `app.exe` = 对应该版本的单文件安装包  
- 客户端**不**从 Git / 数据库读版本号

Docker 将 `./releases` 只读挂载到容器 `/app/releases`。换宿主机文件即可切换线上版本，通常无需重建镜像。

### 2.2 谁决定「本机版本」

客户端安装目录下 `appsettings.json` 的 `AppVersion`（如 `"v 1.0.7"`）表示本机版本。

比较前统一规范化：

1. 去空白
2. 去掉前缀 `v` / `V`
3. 按 `major.minor.patch` 三段数字比较

例：`"v 1.0.7"` → `1.0.7`，与服务器 `"1.0.8"` 比较后判定服务器更新。

### 2.3 交互与接口

```text
客户端                          服务端
   |  GET /api/client-releases/{app}/latest   (用户 JWT)
   |----------------------------------------->|
   |  { version, fileName, sha256, notes, size }
   |<-----------------------------------------|
   |  比较 AppVersion 与 version
   |  若远端更高 → 弹窗询问
   |  用户选「是」
   |  GET /api/client-releases/{app}/download
   |----------------------------------------->|
   |  流式 EXE
   |<-----------------------------------------|
   |  校验 sha256 → 写临时文件 → bat 替换并重启
```


| 接口                                        | 作用                    |
| ----------------------------------------- | --------------------- |
| `GET /api/client-releases/{app}/latest`   | 读 `version.json`，不下载体 |
| `GET /api/client-releases/{app}/download` | 下载 `app.exe`          |


`{app}` 仅为 `zhiling` 或 `yifei`。均需**用户 JWT**（与配置 ZIP 下载一致；管理员 token 不可用）。

### 2.4 为何不能直接覆盖正在运行的 EXE

Windows 下单文件自包含 EXE 被占用时无法覆盖自身。流程为：

1. 下载到 `%TEMP%\ipspool-update-{app}\`
2. SHA256 校验
3. 启动临时 `.bat`：等待当前进程退出 → `copy /Y` 覆盖原 EXE → `start` 新进程 → 清理临时文件
4. 主程序 `Shutdown()`

---



## 3. 策略说明



### 3.1 触发时机


| 触发                  | 行为                            |
| ------------------- | ----------------------------- |
| 登录后进入主界面（首次 Loaded） | **静默检查**：有新版本才弹窗；无包 / 网络失败不打扰 |
| 设置页按钮「检查更新」         | **主动检查**：已是最新、无包、失败都会给出明确提示   |




### 3.2 更新策略（当前实现）

- **可选**：用户可跳过，跳过后仍可正常使用主功能  
- **非强制**：服务端暂无 `force` 标记；不更新不会锁死客户端  
- **按端隔离**：只更新当前 app 对应目录；智灵与翼飞互不影响  
- **完整性优先**：`sha256` 不匹配则提示失败，**不覆盖**原文件  
- **软失败**：服务器未配置 `releases/{app}`（404）时，启动检查静默跳过



### 3.3 版本号策略（建议）


| 规则      | 说明                                                                 |
| ------- | ------------------------------------------------------------------ |
| 使用语义化版本 | `1.2.3`，服务器 JSON **不要**写 `v 1.2.3`                                 |
| 单调递增    | 新包 `version` 必须 **大于** 已发给用户的各本机 `AppVersion`                      |
| 双端对齐    | 发布给用户的 EXE 内 `AppVersion`（可带 `v` ）规范化后须等于本次 `version.json.version` |
| 说明文案    | `notes` 写清变更要点，会出现在「是否立即更新」弹窗中                                     |


若发布时忘记改客户端 `AppVersion`，用户更新后本机仍显示旧号，会**反复提示有新版本**。

### 3.4 与「更新设置」的区别


| 能力          | 控制对象                              | 设置页按钮    |
| ----------- | --------------------------------- | -------- |
| 检查更新 / 程序更新 | 客户端 **EXE 本体**                    | **检查更新** |
| 更新设置        | 自动化配置 ZIP（`client_settings*.zip`） | **更新设置** |


两者独立，不要用配置 ZIP 冒充程序升级。

### 3.5 兼容性

- **旧客户端**（无检查逻辑）：不调用上述接口，不受影响  
- **新客户端 + 服务器未放包**：启动不弹窗；手动「检查更新」会提示未配置发布包  
- 仅升级服务端、暂不发新客户端：安全

---



## 4. 维护步骤



### 4.1 首次部署

```bash
cd /opt/ips_autobot_svr   # 按实际路径

mkdir -p releases/zhiling releases/yifei
# 确认 docker-compose.yml 含：./releases:/app/releases:ro
docker compose up -d --build
# 或生产：
# docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

首次可先不放 EXE；放好后再让用户使用「检查更新」。

### 4.2 发布一版新客户端（标准流程）

以**翼飞**为例（智灵把路径与 `fileName` 换成 `zhiling` / 智灵 EXE 名）：

**A. 打客户端包**

1. 修改客户端 `appsettings.json`：`"AppVersion": "v 1.0.8"`（与即将上线的服务器版本一致）
2. `dotnet publish` 得到单文件 EXE

**B. 上架到服务器**

```bash
cd /opt/ips_autobot_svr

cp /path/to/yifei.exe ./releases/yifei/app.exe

# Linux
sha256sum ./releases/yifei/app.exe

# Windows PowerShell
# Get-FileHash .\releases\yifei\app.exe -Algorithm SHA256
```

编辑 `./releases/yifei/version.json`：

```json
{
  "version": "1.0.8",
  "fileName": "yifei.exe",
  "sha256": "<上一步哈希，建议小写 hex>",
  "notes": "本次更新说明"
}
```

**C. 使容器读到最新文件（如有需要）**

```bash
docker compose up -d --force-recreate app
```

目录挂载一般即时可见；若复制方式导致 inode 问题，用 `--force-recreate`。

**D. 校验**

```bash
# 需用户 JWT
curl -s -H "Authorization: Bearer <USER_TOKEN>" \
  https://你的域名/api/client-releases/yifei/latest
```

确认返回的 `version`、`sha256` 正确。再用一台装有旧版客户端的机器：设置 → **检查更新** → 应提示 `1.0.8`。

### 4.3 回滚线上版本

1. 将上一版 EXE 拷回 `releases/{app}/app.exe`
2. 将 `version.json` 的 `version` / `sha256` / `notes` 改回上一版
3. 必要时 `--force-recreate app`

注意：已升到新版本的用户本机已是新 EXE；回滚只影响**尚未更新**或之后再次检查的用户。无法远程强制已更新用户降级。

### 4.4 下线自动更新（临时）

任选其一：

- 删除或移走 `releases/{app}/version.json`（或整个目录）→ `latest` 返回 404，客户端静默/提示无包  
- 或把 `version` 改成不高于当前广泛使用的本机版本



### 4.5 日常检查清单

- [ ] `app.exe` 与 `version.json` 同目录、同一次发布一起更新  
- [ ] `sha256` 与当前 `app.exe` 一致  
- [ ] `version` 高于已放出的客户端 `AppVersion`  
- [ ] 新 EXE 内 `AppVersion` 与 `version.json.version` 对齐  
- [ ] `notes` 对用户可读  
- [ ] 用测试账号打 `latest` 接口确认  

---



## 5. 故障排查


| 现象            | 可能原因                         | 处理                                  |
| ------------- | ---------------------------- | ----------------------------------- |
| 检查更新提示未配置发布包  | 无 `version.json` 或路径不对 / 未挂载 | 检查 `releases/{app}/` 与 compose 挂载   |
| 有新版本但下载失败     | 无 `app.exe` 或权限问题            | 补齐文件，看容器内 `/app/releases/...`       |
| 提示 SHA256 不匹配 | JSON 哈希与文件不一致，或下坏了           | 重算哈希并更新 JSON；重试下载                   |
| 更新后仍提示有新版本    | EXE 内 `AppVersion` 未改高       | 重新 publish 并替换 `app.exe`            |
| 点更新后程序退出但未起来  | bat 复制失败（路径权限/杀软）            | 查 `%TEMP%\ipspool-update-*`；以管理员试一次 |
| 旧客户端无任何提示     | 旧版无更新逻辑                      | 预期；需人工分发新安装包一次                      |


---



## 6. 相关文件索引


| 位置                                       | 说明                       |
| ---------------------------------------- | ------------------------ |
| `releases/{app}/version.json`            | 线上版本元数据                  |
| `releases/{app}/app.exe`                 | 线上安装包                    |
| `src/routes/downloads.js`                | `latest` / `download` 接口 |
| `docker-compose.yml`                     | `./releases` 挂载          |
| 客户端 `ClientUpdateService`                | 比较、弹窗、下载、替换重启            |
| 客户端设置页「检查更新」                             | 手动触发                     |
| [client-release.md](./client-release.md) | 发布目录与接口速查                |
| [DEPLOYMENT.md](./DEPLOYMENT.md)         | 部署文档中的入口说明               |


---



## 7. 策略演进（可选后续）

当前未实现、若业务需要可再扩展：

- `force: true`：强制更新，拒绝进入主功能  
- 灰度：按用户 / 比例推送不同 `version`  
- 管理后台上传 EXE 并自动写 `version.json`

在未改代码前，一律以本文第 3、4 节的**可选更新 + 磁盘双文件**为准。