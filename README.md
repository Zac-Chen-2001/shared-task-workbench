# 共享任务工作台 · 0.3.0

给 3–4 人 AI 研发组使用的 DeepSeek Harness Web 原生插件。平时在对话里查任务、派活、同步进度和交付。左栏「团队任务」默认显示本人工作；全组和管理者可直接查看共享看板与周报。

**已有 Linux 服务请先看 [从 0.2.2 升级](deploy/已有服务升级.md)。** 升级原服务后，在原来的根地址后加路径即可。老板只需要浏览器和个人只读身份。链接可以收藏、发在团队聊天里，或放在其他客户端的普通网页入口。

| 用途 | 地址示例 | 打开后 |
| --- | --- | --- |
| 老板常看 | [本机团队总览](http://127.0.0.1:4317/dashboard) | 进行中、阻塞、待验收、本周交付，点数字看对应任务，点成员看其负责的任务 |
| 直接定位任务 | [本机示例 #11](http://127.0.0.1:4317/tasks/11) | 查看负责人、进展、贡献与验收记录，按当前身份操作 |
| 开发者使用 | `/`、`/mine`、`/report` | 团队看板、我的工作、产出周报 |

内网用实际服务地址替换本机地址。不要把本机回环地址发给没有相同 SSH 转发的同事。总览和详情可复制固定网址，周报也附任务链接。网址不提供登录权限。默认会话限当前标签页，最长 8 小时。独立 HTTPS 页面登录时可勾选保留只读登录，限 viewer 且最长 8 小时，仅在本人设备使用。成员和组长不保留跨标签登录。服务重启或退出后需重新登录。

![团队总览，使用虚构研发任务](docs/团队总览.png)

**到公司先看 [无域名试用清单](docs/公司试用.md)。** 一台 Linux 主机可以用 SSH 转发或指定内网 IP 的 HTTP 模拟试用。明文模式限批准的测试网与虚构数据。每台成员电脑只需一个插件和本人的配置文件。

![新版 Harness Web 中的 AI 研发组团队看板](docs/Web团队看板.png)

## 本机试用

可在根目录运行 `node scripts/check.mjs` 检查本机环境。未准备好 Harness 时，双击 **只试网页.cmd** 或运行 `node scripts/trial.mjs --board-only`，即可先试多身份看板。需要切换模式时先停止上次试用。完整模式准备失败时会尽量保留独立网页。

本机使用已构建的上游源码和 Node 26.13.1。工作台服务只用 Node 内置模块和 SQLite。插件由官方 CLI 通过 pnpm 离线安装到隔离配置。默认在本项目同级 `deepseekharness/deepseek-harness` 寻找源码。其他机器请先设置 `HARNESS_SOURCE`。本机 Windows 的 .NET 10 在源码目录上两级的 dotnet10 下，试用脚本会识别；其他路径可设置 `BOARD_DOTNET_ROOT`。

1. 双击 **启动试用.cmd**，或在项目目录执行 `node scripts/trial.mjs`。保持窗口运行。若已启动，直接打开 `runtime/试用入口.html`。
2. 入口中点 **打开 Harness Web · 林川**，首次弹出预览版说明时点「继续」，再点左栏「团队任务」。个人视图按负责人、协助请求和私有草稿组织，还可切到团队总览、团队看板和产出周报。
3. 点 **老板总览** 可直接用模拟只读身份进入。也可从同一入口另开周岚（组长）、陈宁、许嘉或管理视角（只读）。独立网页位于 [本机看板](http://127.0.0.1:4317/)，直接访问需输入对应 `runtime/demo-dev/members/<id>.local.json` 的 web 值。Harness 端口为 4318，需通过入口中带认证的链接访问。入口文件和 runtime 含模拟登录权限，勿转发。
4. 从周岚的页面录入需求，指派林川。用林川账号发起「阻塞中」，请陈宁做代码评审。陈宁在个人页提交协助，林川恢复、交付，周报选择对应贡献人核对。其他页约 3 秒同步。停止可按 Ctrl+C 或双击 **停止试用.cmd**。数据保存在 `runtime/demo-dev/tasks.sqlite`，重启不会清空。

试用 Host 不带个人模型、密钥和聊天，关闭官方模型调用和会话上传。可先体验网页操作，也可执行文末无模型验收。真实对话使用下方单人接入方式。

## 每人一次接入自己的 Web

一人一套 Harness Host。不要共享同一 Host 的登录链接。公司内网先按 [无域名试用清单](docs/公司试用.md) 或 [正式部署说明](deploy/README.md) 启动服务。每名成员收到一个仅供本人使用的 `<id>.local.json`，其中包含服务 origin 和分用途凭据。保存在本人私有目录，限制该操作系统账号访问。**无需配置 MCP**。独立看板只读用户可以跳过插件安装。

下面使用 PowerShell，当前目录为本项目根目录。使用自己的源码 checkout 和既有 Web profile 会实际安装组合包。首次安装前留存 profile，以下命令只在你要启用插件时运行。本轮仅在隔离 profile 中执行过安装。

```powershell
$src = if ($env:HARNESS_SOURCE) { $env:HARNESS_SOURCE } else { (Resolve-Path ..\deepseekharness\deepseek-harness).Path }
$bin = Join-Path $src 'apps\cli\lib\bin.js'
$plugin = (Resolve-Path .\harness-plugin).Path
node $bin plugin --profile web add "link:$plugin" --offline
```

把个人配置文件命名为 `team-board.local.json`，放在该 Host 的 DSH_HOME（默认用户主目录的 .dsh）根目录。也可只在启动进程环境设置 `TEAM_BOARD_CONFIG` 指向该文件。已有同名文件时先备份。此配置无需写入 Harness 的模型凭据库。保持插件目录不移动。按原来的方式运行 Web。若本机默认 dotnet 只识别 .NET 9，先为本次终端指定 .NET 10，再启动。

```powershell
$dotnet = Join-Path $src '..\..\dotnet10'
if (Test-Path (Join-Path $dotnet 'dotnet.exe')) {
  $env:DOTNET_ROOT = (Resolve-Path $dotnet).Path
  $env:Path = "$env:DOTNET_ROOT;$env:Path"
}
node $bin web --host 127.0.0.1 --port 3080
```

服务端允许嵌入的来源必须与浏览器中的 Harness 地址一致。只想单独运行共享服务时用 `node server.mjs`，它默认是本机演示。单独运行试用 Host 可用 `node scripts/web.mjs lin 4318`，第二位用 `node scripts/web.mjs chen 4319`。切勿把不同人的文件放进同一个日常工作区。

## 可以直接对 Agent 说

- “查一下研发组共享看板里分给我的需求，还有谁在等我评审？附上任务链接和总览网址，先别修改。”
- “录入知识库引用修复，优先级加急，先由我负责。列出我的其他任务和受影响的计划。”
- “把 #11 标为阻塞，请陈宁评审跨文档引用的修复，等评审回来再继续。”
- “给 #11 提交代码评审意见，附这个 PR 链接。” 或 “记录交付，固定 200 条问答错误引用从 18 降到 5，附回归报告，等待人工验收。”
- “汇总本周全组产出，按需求去重，保留每位贡献者、证据和当前验证状态。”

默认写入会显示操作人、需求和关键变更。在对话卡选择「确认共享」或「仅留草稿」后还要点击「提交」。选择仅留草稿或没有可用的审批入口时，回到「我的工作」处理。负责人可在任务详情单独开启常规进度直发，仅允许短文本的进行中更新，其他变更仍要确认。授权仅限当前任务从待开始或进行中更新到进行中，最多 180 字。转派或交付自动撤销。阻塞求助、附链接、提交交付等仍需本人确认共享。

**交付后还需人工验收。** 在「已交付」中打开卡片，负责人或组长本人点击「人工验收」，填写依据并选「验收通过」才算完成。也可以填写退回原因，任务回到进行中，保留原交付，重新提交后需重新验收。Agent、其他同事和只读账号无验收权。合并、上线另记，周报分别列出交付数与已验收数。模拟数据的 #2 已合并但待验收，#1 已验收。

链接仅作引用，工作台不自动读取仓库、执行任务文字或上传会话和文件。调用模型时工具结果会进入所用模型的上下文，接入公司数据之前需核实公司许可。

## 交接和测试

- [产品范围和主验收用例](docs/需求与验收.md) · [工程决策、Flash 证据及边界](docs/工程与验证.md) · [Linux 内网部署与备份](deploy/README.md)
- `node --test tests/board.test.mjs` 验证权限、并发和持久化。使用 4337、4338 回环端口。
- `python tests/dashboard.py` 用新建模拟库验证总览、移动布局、任务直达、同步、复制和后退。使用 4357 回环端口，需 Python Playwright 和 Chromium。
- `node tests/verify.mjs` 通过官方 CLI 在隔离目录安装本插件并启动构建版 Web，使用 4347、4348，需本机 Python Playwright 和 Chromium。用测试应答器模拟对话审批，不调用模型。
- `node tests/verify.mjs --chat` 在隔离环境使用固定的本地回复，走真实 Web 聊天输入框和审批卡，检查批准与仅留草稿。不消耗模型额度。
- `node tests/verify.mjs --https` 使用本机临时 TLS 代理测试 HTTPS 和来源限制，需要 OpenSSL，路径可用 OPENSSL 指定。
- `python tests/capture.py` 检查当前试用入口和截图。要求全新演示数据。带真实模型的测试单独显式开关，详见工程记录，日常回归无需运行。

卸载组合包可执行 `node $bin plugin --profile web remove @local/dsh-team-board` 并重启 Web。未连接真实公司环境，未适配桌面版与 Hermes。
