# 恒建通 CRM · 一站式建材外贸私有化管理与经销商分成系统

面向 **20 人左右、主攻非洲市场的一站式建材（瓷砖、卫浴、灯具、定制柜/软装、门窗五金）外贸团队**，采用 **100% 本地独立私有化运行架构**（本地硬盘 `data/crm_db.json` 持久化存储 + 内置 6 类角色本地账号登录，无需任何第三方云或 Google 账号，断网/局域网均可直接运行）。

## 快速在 Mac / 本地运行

```bash
# 1. 拉取全部源码到本地目录
git clone https://github.com/bensir666/1221CRM.git /Users/ben/Documents/ben/crm
cd /Users/ben/Documents/ben/crm

# 2. 一键安装、构建并启动（自动打开 http://localhost:8080）
./start-mac.sh
```

> 或手动运行：
> ```bash
> npm install
> npm run build
> npm start
> # 运行全部单元 + 6 角色真实 HTTP 端到端测试（每角色 >= 10 条数据）
> npm test
> ```

## 预设 6 大角色本地测试账号（默认密码均为 `123456`）

| 角色 | 登录账号 | 权限与隔离说明 |
| :--- | :--- | :--- |
| **老板 / 超级管理员** | `boss` | 全量数据、后台规则配置、底表导出、全量备份、离职交接、一键切换 6 角色演练视角 |
| **销售主管** | `manager` | 线索导入/轮询分配、公海巡检、撞单仲裁（禁止导出客户底表） |
| **内部业务员** | `sales1` / `sales2` | 仅自己私海 + 脱敏公海池；5 维强查重录客、展厅核验、写跟进、发申诉（禁止导出） |
| **跟单 / 仓储专员** | `warehouse` | 已付订金订单、多品类备货齐套勾选、40HQ/20GP 订柜装柜与提单号追踪（隐藏底价） |
| **财务人员** | `finance` | 核销订金/尾款水单、审核打款经销商分成、导出财务对账单（禁止导出客户底表） |
| **外部经销商** | `dealer_ng` / `dealer_ke` | 严格隔离独立端：仅见自己名下客户进度与分成水单、报备锁客、专属 `?partner_id=` 留资页 |

## 交付文档、测试报告与演示视频

- **全角色图文操作手册（Markdown）**：[docs/恒建通CRM操作手册.md](docs/恒建通CRM操作手册.md)
- **全角色图文操作手册（可打印 PDF 网页版）**：[docs/恒建通CRM操作手册.html](docs/恒建通CRM操作手册.html)
- **高清全角色操作演示视频（MP4）**：[docs/恒建通CRM全角色操作演示视频.mp4](docs/恒建通CRM全角色操作演示视频.mp4)
- **6 角色全流程测试报告（每角色 ≥10 条数据）**：[docs/全角色全流程测试报告.md](docs/全角色全流程测试报告.md)
- **系统架构与私有化主机部署方案**：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) / [docs/SELF_HOSTED_DEPLOYMENT.md](docs/SELF_HOSTED_DEPLOYMENT.md)
