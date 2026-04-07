# vaultree 🌳

> 本地加密配置保险库 — 管理密码、API 密钥和环境变量，安全可靠

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Node](https://img.shields.io/badge/Node-%3E%3D16-green.svg)](https://nodejs.org/)
[![Platform](https://img.shields.io/badge/Platform-Linux%20%7C%20macOS-orange.svg)](https://nodejs.org/)

**vaultree** 是一个轻量级的本地加密密钥管理工具，以纯 Node.js 实现，支持多保险库（vault）、AES-256-GCM 端到端加密、按标签分类、TTL 过期、审计日志和环境变量导出。

---

## ✨ 特性

- 🔐 **AES-256-GCM 加密** — 端到端加密，PBKDF2 密钥派生（60 万次迭代），每次写入重新随机化 IV
- 🔑 **多保险库** — 在同一机器上创建和管理多个独立加密保险库
- 🏷️ **标签与 TTL** — 用标签组织密钥，支持 TTL 自动过期（7d / 24h / 30m）
- 📋 **审计日志** — 记录所有操作（解锁、读取、写入、删除），带时间戳和用户名
- 📤 **环境变量导出** — 一键导出为 `.env` 文件，适合 Docker / CI/CD
- 📎 **剪贴板安全** — `--clip` 复制到剪贴板，30 秒后自动清除
- 🎲 **密钥生成** — 内置随机密码生成器 (`--generate 32`)
- 🔄 **密钥轮换** — 安全更换主密码，保留所有密钥
- 💨 **纯 Node.js** — 无 native 依赖，跨平台 Linux / macOS 开箱即用

---

## 🏃 快速开始

### 安装

```bash
# 克隆项目
git clone https://github.com/yourname/vaultree.git
cd vaultree

# 安装依赖
npm install

# 安装到系统 PATH（可选）
sudo ln -s "$(pwd)/bin/vaultree" /usr/local/bin/vaultree
# 或添加到 ~/.bashrc / ~/.zshrc:
# export PATH="$PATH:$HOME/path/to/vaultree/bin"
```

### 创建第一个保险库

```bash
vaultree init myvault
# 输入并确认主密码

vaultree unlock myvault
# 输入主密码解锁
```

### 常用操作

```bash
# 存储密钥
vaultree set github-token ghp_xxxxxxxxxxxxxxxxxxxx -t github -n "GitHub Personal Access Token"
vaultree set db-password "S3cr3t!" --ttl 30d -t database

# 列出所有密钥（不显示值）
vaultree ls
vaultree ls --tags

# 读取密钥（显示值）
vaultree get github-token

# 复制到剪贴板（30 秒后自动清除）
vaultree get db-password --clip

# 导出为 .env 文件
vaultree export --env --file .env.production

# 删除密钥
vaultree del db-password

# 审计日志
vaultree audit
vaultree audit --vault myvault --lines 20

# 密钥轮换（更换主密码）
vaultree rotate myvault

# 锁定当前保险库
vaultree lock
```

---

## ⚙️ 配置说明

vaultree 支持以下环境变量（或在 `~/.config/vaultree/vaultree.conf` 中配置）：

| 环境变量              | 默认值                       | 说明                   |
|----------------------|-----------------------------|------------------------|
| `VAULTTREE_VAULT_DIR` | `~/.config/vaultree/vault` | 保险库存放目录         |
| `VAULTTREE_CONFIG_DIR`| `~/.config/vaultree`        | 配置和审计日志目录     |
| `VAULTTREE_AUDIT`     | `true`                      | 启用审计日志           |
| `VAULTTREE_CLIP_TTL`  | `30`                        | 剪贴板自动清除秒数     |

---

## 📋 命令行选项

### 全局命令

| 命令              | 说明                           | 示例                            |
|-------------------|-------------------------------|---------------------------------|
| `init <name>`     | 创建新保险库                   | `vaultree init prod`            |
| `unlock [name]`   | 解锁保险库（交互式密码提示）    | `vaultree unlock`               |
| `lock`            | 锁定当前保险库                  | `vaultree lock`                |
| `ls [--tags]`     | 列出所有密钥（不显示值）        | `vaultree ls --tags`           |
| `status`          | 显示保险库状态                  | `vaultree status`              |
| `audit [--lines]` | 查看审计日志                    | `vaultree audit --lines 100`   |

### 密钥操作

| 命令                          | 说明                     | 示例                                  |
|-------------------------------|--------------------------|---------------------------------------|
| `set <key> [value]`           | 创建或更新密钥           | `vaultree set api-key xxx`           |
| `set <key> --generate <len>` | 生成随机密钥             | `vaultree set token --generate 32`   |
| `set <key> --file <path>`    | 从文件读取值             | `vaultree set cert --file cert.pem`  |
| `set <key> --ttl <duration>`  | 设置 TTL 过期时间        | `vaultree set token --ttl 7d`        |
| `set <key> -t <tag>`          | 给密钥打标签             | `vaultree set key -t production`     |
| `get <key> [--clip]`          | 读取密钥（支持剪贴板）   | `vaultree get api-key --clip`        |
| `get <key> --env`            | 以 KEY=VALUE 格式输出     | `vaultree get api-key --env`         |
| `del <key>`                   | 删除密钥                  | `vaultree del old-token`             |
| `export [--env] [--file]`     | 导出所有密钥为 env 格式   | `vaultree export --env --file .env`  |
| `rotate [name]`               | 轮换主密码                | `vaultree rotate prod`               |
| `cp <key> <to-vault>`         | 复制密钥到另一保险库      | `vaultree cp api-key staging`         |

### TTL 格式

```
30d   — 30 天后过期
24h   — 24 小时后过期
5m    — 5 分钟后过期
```

### 标签过滤

```bash
# 查看所有密钥
vaultree ls

# 按标签筛选
vaultree ls production
vaultree ls github

# 存储时打标签
vaultree set api-key xxx -t production -t aws
```

---

## 📁 项目结构

```
vaultree/
├── README.md            # 本文件
├── CHANGELOG.md         # 变更日志
├── LICENSE             # MIT 许可证
├── package.json        # npm 包定义
├── bin/
│   ├── vaultree.js      # Node.js 主入口
│   └── vaultree        # Shell 包装器
├── lib/
│   ├── vault.js         # 核心加密保险库（AES-256-GCM / PBKDF2）
│   └── cli.js           # 命令行接口（yargs + inquirer）
├── config/
│   └── vaultree.conf    # 默认配置文件
├── docs/
│   └── schema.md        # 内部数据结构与格式说明
└── log/                 # 运行日志目录（可选）
```

---

## 🔐 安全设计

- **密钥派生**：PBKDF2-SHA512，60 万次迭代，32 字节盐
- **加密**：AES-256-GCM（对称加密 + 认证标签）
- **前向保密**：每次写入重新随机化 IV 和盐
- **内存安全**：解锁后密钥存于内存，锁定时用 `fill(0)` 覆写
- **文件权限**：`.vault` 文件和审计日志设为 `0600`
- **审计**：所有操作（CREATE/UNLOCK/SET/GET/DELETE）均写入审计日志

---

## 📝 CHANGELOG

### v1.0.0 (2026-04-07)

- ✨ 初始版本
- 🔐 AES-256-GCM 加密，PBKDF2 密钥派生
- 📋 完整 CRUD：set / get / del / list
- 🏷️ 标签系统与 TTL 过期
- 📤 .env 格式导出
- 📎 剪贴板复制 + 自动清除
- 🎲 随机密钥生成 (`--generate`)
- 🔄 密钥轮换 (`rotate`)
- 📋 审计日志 (`audit`)
- 🌐 跨平台 Linux / macOS

---

## 📄 许可证

MIT License — 详见 [LICENSE](LICENSE) 文件。
