# 公司内网单机部署示例

**已有 0.2.2 服务先看 [原地升级说明](已有服务升级.md)，跳过首次初始化。** 本次未连接服务器。 没有域名时先用 [公司试用清单](../docs/公司试用.md)，用 IP 和 HTTP 测模拟数据或通过 SSH 转发。此文适用于使用正式身份的单机服务，不支持明文内网直连。

以下针对公司 Linux 内网主机，假设由管理员批准使用内部域名、内网证书、Nginx、systemd 和 Node 24.22.3 或 26.13.1 以上。示例使用保留域名，切换成实际域名和获准网段后才可访问。先用虚构资料验收。还需核对哪些研发资料允许随工具结果进入公司批准的模型服务。

## 1　准备共享服务

由管理员在服务器上用机构批准的方式放入本项目代码。服务端只需根目录的 `server.mjs`、`accounts.mjs`、`store.mjs`、`paths.mjs`、`seed.mjs`、`package.json`、`web/`、`harness-plugin/transport.js`、`scripts/admin.mjs` 和 `deploy/`。无需安装 Harness 或 npm 包。不要复制工作站 runtime。以下在项目副本根目录执行，命令适用于首次安装。

```sh
node -v
command -v node
sudo useradd --system --user-group --home-dir /var/lib/team-board --shell /usr/sbin/nologin teamboard
sudo install -d -m 755 /opt/team-board /opt/team-board/scripts /opt/team-board/harness-plugin
sudo install -d -m 750 -o root -g teamboard /etc/team-board
sudo install -d -m 700 -o teamboard -g teamboard /var/lib/team-board /var/lib/team-board/backup
sudo install -m 644 server.mjs accounts.mjs store.mjs paths.mjs seed.mjs package.json /opt/team-board/
sudo install -m 644 scripts/admin.mjs /opt/team-board/scripts/
sudo install -m 644 harness-plugin/transport.js /opt/team-board/harness-plugin/
sudo cp -R web /opt/team-board/
sudo install -m 640 -o root -g teamboard deploy/config.example.json /etc/team-board/config.json
sudo install -m 640 -o root -g teamboard deploy/team.example.json /etc/team-board/team.json
sudoedit /etc/team-board/config.json /etc/team-board/team.json
```

如公司允许使用逐人 SSH 转发，可将 origin 设为 `http://127.0.0.1:4317`。这条路径仍使用正式的名单和空库，由管理员配置并核对 SSH 权限，服务与成员电脑的回环端口保持一致。用 `curl -fsS http://127.0.0.1:4317/healthz` 检查，按试用清单 A 设置转发，跳过 Nginx 及域名证书步骤。禁止将试用名单、密钥和数据库带入正式环境。

HTTPS 方案的 `origin` 是唯一的 HTTPS 公共来源，不加尾斜杠。服务固定监听 Linux 的 127.0.0.1，`port` 与反向代理一致。浏览器和各成员 Web Host 都需能访问 HTTPS 地址。`parents` 填允许嵌入的 Harness Web 来源，协议、主机和端口须精确匹配。只列实际使用的来源。建议每人本机独立 Host，不共享 Harness 登录。

成员数组按 ID、姓名、角色、职责排列。ID 从小写字母开始，最多 32 位，仅小写字母、数字、连字符和下划线。至少一个 lead。每人独立 ID，老板可用 viewer。修改后只初始化一次。

```sh
sudo -u teamboard /usr/bin/node /opt/team-board/scripts/admin.mjs init /etc/team-board/config.json /etc/team-board/team.json
sudo install -m 644 deploy/team-board.service /etc/systemd/system/team-board.service
sudo systemctl daemon-reload
sudo systemctl enable --now team-board
sudo systemctl status team-board
curl -fsS -H 'Host: tasks.example.org' http://127.0.0.1:4317/healthz
```

若 Node 位于其他路径，替换命令与 unit 中的 `/usr/bin/node`。健康检查期望 `{"ok":true}`，这只说明服务和 SQLite 可读。生产配置缺少身份文件时会启动失败，不会注入演示账号。切勿在生产机器裸跑 `node server.mjs`，它默认创建演示数据。

## 2　入口与身份

使用 HTTPS 时，把内网证书放到示例指定位置，私钥仅限管理员读取。检查 [Nginx 示例](nginx.conf.example) 的域名、上游 Host、端口和访问白名单。默认只放行回环，按批准的办公网或 VPN 网段替换。只开放内网 HTTPS，不把 4317、成员 Harness、数据库目录或登录文件暴露到网络。

```sh
sudo install -m 644 deploy/nginx.conf.example /etc/nginx/conf.d/team-board.conf
sudoedit /etc/nginx/conf.d/team-board.conf
sudo nginx -t && sudo systemctl reload nginx
curl -fsS https://tasks.example.org/healthz
```

`identities.json` 存身份和密钥摘要。初始化还会在 `/var/lib/team-board/members/` 生成每人的明文 `<id>.local.json`。用批准的秘密分发渠道逐人交付，严禁打包给全组。成员将自己的文件放入个人 Harness home，按 [README](../README.md) 一次安装。只读管理者只需文件中的 web 值登录独立网页。先验证三种角色、首条需求与 Agent 审批，再开放试用。

个人文件同时包含网页和 Agent 凭据，置于工作区之外，系统权限限本人，禁止放进聊天或交给模型。服务端将明文副本转入受控密码库后移出运行目录。撤权需停止服务，备份 identities.json，将对应行的 web、agent 改成 null，保留姓名与 ID 供历史记录显示并移交任务。重启会清空所有浏览器会话。若需新增或换发，可用另一空目录的临时配置初始化同 ID 的新名单，人工核对后只合并对应摘要行，保留其余历史 ID，并重新单独发放。尚无 SSO、在线轮换或管理后台。

## 3　备份、恢复和升级

仅启动一个服务进程，SQLite 放主机本地磁盘。使用在线备份 API，避免运行中只复制主库而遗漏 WAL。以下可由管理员按批准的计划执行。

```sh
sudo -u teamboard /usr/bin/node /opt/team-board/scripts/admin.mjs backup /etc/team-board/config.json "/var/lib/team-board/backup/tasks-$(date +%Y%m%d-%H%M%S).sqlite"
```

该脚本校验完整性，拒绝覆盖旧副本。备份还应包括身份摘要、配置和代码版本。备份含内部任务和草稿，按公司策略加密异机保存并限制访问。个人明文配置单独托管。

恢复时停止服务，先保留原数据库和配套的 WAL、SHM，选新空数据目录放入备份并改名为 `tasks.sqlite`，放回匹配的 identities.json，设置所有者与访问权限，更新配置和 unit 的可写路径。先在隔离端口演练健康检查、任务版本、贡献与登录，再切回。升级前保留旧代码、配置和备份。当前版本没有自动迁移。先在测试目录验证新版本可读取原数据。

**待实机验证**　发行版与 Node 路径、内网 DNS、证书链与浏览器信任、访问白名单、反向代理、systemd 启停、跨主机协作、恢复演练、模型合规与并发规模。本轮在 Windows 用模拟名单检查空库初始化和 SQLite 备份读取，也用回环临时代理验证了 HTTPS。实际 Nginx 和 SSH 通道尚未现场验证。
