# 客户端单文件 EXE 发布与更新

> 版本**控制原理、策略与完整维护步骤**见 **[VerCtl.md](./VerCtl.md)**。本文侧重目录约定与接口速查。

智灵 / 翼飞客户端登录进入主界面后，会请求服务端最新版本；若服务器版本更高，弹窗询问是否立即更新（可跳过）。设置页「检查更新」可手动触发。选「是」则下载 EXE、校验 SHA256，退出进程后由临时脚本覆盖本机 EXE 并重启。

---

## 1. 目录约定

在服务端项目根目录（与 `package.json`、`client_settings.zip` 同级）：

```text
releases/
  zhiling/
    version.json    # 必填：版本元数据
    app.exe         # 必填：最新单文件 EXE
  yifei/
    version.json
    app.exe
```

仓库内提供 `version.json.example` 与空目录占位；**不要**把真实 EXE 提交进 Git。

`docker-compose.yml` 已挂载：

```yaml
- ./releases:/app/releases:ro
```

因此替换宿主机 `releases/` 下文件后，一般**无需** `docker compose build`；若遇目录挂载异常，可执行：

```bash
docker compose up -d --force-recreate app
```

---

## 2. `version.json` 字段

```json
{
  "version": "1.0.8",
  "fileName": "yifei.exe",
  "sha256": "abcdef0123...",
  "notes": "修复说明，将显示在客户端弹窗"
}
```

| 字段 | 说明 |
|------|------|
| `version` | 语义化版本 `major.minor.patch`，**不要**带 `v` 前缀 |
| `fileName` | 下载时使用的文件名（展示用） |
| `sha256` | 对同目录 `app.exe` 的 SHA256（小写 hex）；客户端下载后校验 |
| `notes` | 可选更新说明 |

客户端本地版本来自 `appsettings.json` 的 `AppVersion`（如 `"v 1.0.7"`）；比较时会去掉 `v` 与空格。

**发给用户的 EXE 包内 `AppVersion` 必须与本次 `version.json` 的 `version` 一致**，否则更新后仍可能再次提示有新版本。

---

## 3. 发布新版本步骤

以翼飞为例（智灵将 `yifei` 换成 `zhiling`，`fileName` 换成智灵 EXE 名）：

```bash
cd /opt/ips_autobot_svr   # 按实际路径调整

# 1) 放入新 EXE
mkdir -p ./releases/yifei
cp /path/to/published/yifei.exe ./releases/yifei/app.exe

# 2) 计算哈希
sha256sum ./releases/yifei/app.exe
# Windows PowerShell:
# Get-FileHash .\releases\yifei\app.exe -Algorithm SHA256

# 3) 编写 / 更新 version.json
cat > ./releases/yifei/version.json <<'EOF'
{
  "version": "1.0.8",
  "fileName": "yifei.exe",
  "sha256": "上一步算出的哈希（小写）",
  "notes": "本次更新说明"
}
EOF

# 4) 若首次创建 releases 目录或挂载异常，重建 app 容器
docker compose up -d --force-recreate app
```

智灵同理：`./releases/zhiling/app.exe` + `./releases/zhiling/version.json`。

---

## 4. 接口说明

均需**用户 JWT**（`Authorization: Bearer …`），管理员 token 不可用。

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/client-releases/{app}/latest` | 返回 `version.json` 元数据（含 `size`） |
| GET | `/api/client-releases/{app}/download` | 流式下载 `app.exe` |

`{app}` 仅为 `zhiling` 或 `yifei`。

未放置 `version.json` / `app.exe` 时返回 404；客户端会静默忽略（不弹窗）。

---

## 5. 冒烟测试

```bash
# 先登录拿到用户 token，再：
curl -s -H "Authorization: Bearer <USER_TOKEN>" \
  http://127.0.0.1:3000/api/client-releases/yifei/latest

curl -s -OJ -H "Authorization: Bearer <USER_TOKEN>" \
  http://127.0.0.1:3000/api/client-releases/yifei/download
```

生产经 Nginx 反代时，把 URL 换成公网域名即可。

---

## 6. 与配置包更新的区别

| 类型 | 路径 | 用途 |
|------|------|------|
| 配置 ZIP | `client_settings.zip` / `client_settings_yifei.zip` | 自动化配置，不是程序本体 |
| 程序 EXE | `releases/{app}/app.exe` + `version.json` | 客户端程序版本升级 |

二者独立维护，互不影响。
