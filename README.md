# DSH Prompt Prefix (附加指令) · V2.7

**English**

Message Directive (`dsh-prompt-prefix`) attaches a supplemental instruction to the current conversation. It is sent only to the model with that conversation's model requests and is never written into chat bubbles. Toggle it beside the composer, edit with autosave, and configure the default switch and default text for new and untouched chats. When the final text is empty while the directive is enabled, a built-in fallback is sent: “Please answer briefly.” in English and “请简要回答问题” in Chinese. Settings and directive content stay on this device.

Examples: “Always answer in Chinese.” · “Be brief and lead with the conclusion.” · “Explain your plan before editing code.”

**中文翻译**

「附加指令」（`dsh-prompt-prefix`）为当前对话附加一条补充要求。它只随该对话的模型请求发送给模型，不写入聊天气泡。可在聊天输入框旁一键开关，编辑内容自动保存；也可在设置中为新聊天和未手动修改过的对话配置默认开关与默认内容。开启但最终文字为空时，会发送内置兜底：英文界面为 “Please answer briefly.”，中文界面为「请简要回答问题」。设置与指令内容只保存在本机。

例如：“请始终用中文回答。” · “回答尽量简短，先给结论。” · “修改代码前先说明你的方案。”

> 发行名是 **V2.7**。DSH 与 npm 的 `package.json` 要求合法 SemVer，所以包内 `version` 为 `2.7.0`，并用 `displayVersion: "V2.7"` 记录发行名；DSH 插件页会自动显示为 `v2.7.0`。发行包文件名、桌面文件夹与本文档统一使用 V2.7。

## 功能概览

- **工具条一键开关**：聊天输入框右侧的「附加指令」旁只有一个 DSH 原生风格开关，直接点击即可开启/关闭当前会话，立即自动保存。旁边的文字/箭头按钮用于展开编辑面板。
- **无感自动保存**：在面板或设置里输入/修改后约 0.45 秒自动保存；失焦、关闭面板、按 `Esc`、点击面板外或离开页面时也会提交。正常保存过程**不显示**「正在读取… / 正在保存… / 已自动保存」等会跳动的状态文字，只显示错误和重试。设置页右下角有「确认」按钮：点击立即提交待保存内容并显示「已确认」、按钮禁用；再次编辑后恢复为可用的「确认」。
- **逐会话独立**：每个会话的开关和文字互不影响，不改全局默认，也不影响其他会话。
- **全局默认**：设置 →「附加指令」里可设置「新聊天默认开启」和「默认内容」。默认值作用于所有**未手动改过对应字段**的会话（不只新会话）。
- **默认内容不是空壳**：未手动修改过的会话会把默认内容显示为灰色占位提示（placeholder，真实输入值为空），同时仍会把它真实附加到模型请求；只有手动输入、粘贴或修改后，才变成深色正文并固定为该会话内容。
- **内置兜底指令**：默认内容留空（含仅空白）时，只要当前会话开关开启，最终没有文字就发送内置兜底——中文界面发送「请简要回答问题」，英文界面发送 “Please answer briefly.”（其他非中文界面使用英文）。默认内容或本会话自定义的非空文字优先；兜底不写入设置、不写进状态文件，只以灰色占位显示。即使本会话手动清空，只要开关开启也使用兜底。
- **覆盖语义**：按“这个字段是否被用户改过”判断是否属于本会话覆盖，不按值是否等于默认判断。即使手动输入的内容恰好与默认相同，也固定为本会话内容。
- **恢复默认 / 撤销**：「恢复默认」清除本会话的开关与文字覆盖，重新跟随设置默认值；刚恢复后可用「撤销」恢复原本确实存在的覆盖。
- **安全落盘**：状态保存在本地，只有显式修改才会写盘；重复读取、打开面板、计算提示词不产生状态文件。
- **DSH 原生风格**：半透明菜单材质、DSH 主题 token、原生尺寸的 `Switch`、对齐 `GeneralSection` 的设置卡片，自动跟随浅色/深色主题。
- **可分享**：零第三方依赖、无安装脚本、无构建步骤，不包含作者本机路径、profile 链接或个人状态；解压或从 GitHub 安装即可。

## 安装

### 运行要求

- DSH **0.4.x**（`engines.dsh = "^0.4.0-rc.1"`）。已在 **DSH 0.4.0-rc.1 / Windows Desktop** 实际安装、重载和运行验证；V2.6 是最后一个支持 DSH 0.3.x 的版本。
- 更旧或不兼容的 DSH 会在安装时返回 `incompatible-version`，不会带着未知 API 静默失效。
- 接收方不需要安装 Node.js 或 npm；DSH 自带运行时。插件没有第三方依赖、安装脚本或原生模块。
- 按设计同时支持 DSH Desktop 与 DSH Web（客户端使用与原生 Connection RPC 相同的文档相对路径）；尚未在 macOS、Linux 或真实 DSH Web 浏览器逐项实机验证。

### 方式 A：ZIP / 本地文件夹（推荐给普通用户）

1. 把 `dsh-prompt-prefix-V2.7.zip` 发给对方。
2. 对方解压，得到一个 **`dsh-prompt-prefix` 文件夹**，点进去应直接看到 `package.json`、`index.js`、`client.js` 等文件。
3. 打开 DSH → **插件** 页面 → 添加/安装本地插件，选择这个 `dsh-prompt-prefix` 文件夹。
4. 在插件列表中启用「附加指令」。打开或新建聊天，输入框工具条出现「附加指令」按钮与唯一开关；设置页出现「附加指令」分区。
5. 若通过命令行安装（需把示例路径换成实际绝对路径）：

   ```text
   plugin_manager install_bundle { target: "<绝对路径>/dsh-prompt-prefix" }
   ```

> 请只发送插件目录或发行 ZIP，不要发送 `$DSH_HOME/prompt-prefix/state.json`、`.dsh/profiles` 或任何 junction/symlink。对方的设置只存在对方电脑上。

### 方式 B：GitHub

仓库地址：<https://github.com/MuMuMortis/dsh-prompt-prefix>。仓库根目录即插件目录（`package.json` 在第一层）。DSH 0.4.0-rc.1 的插件安装规格支持 GitHub 短写（安装器源码 `parseInstallSpec` 识别 `github:` 前缀）：

```text
plugin_manager install_bundle { target: "github:MuMuMortis/dsh-prompt-prefix" }
```

- 在插件页的安装入口粘贴 `github:MuMuMortis/dsh-prompt-prefix` 规格即可；也可以使用完整仓库 URL `https://github.com/MuMuMortis/dsh-prompt-prefix`。
- 需要本机能够访问 GitHub。使用 `main` 分支最新提交；如需固定版本，建议在 GitHub 打标签并在 Release 中上传发行 ZIP，然后在稳定提交上验证后发布。
- 仓库根目录已提供 `.gitignore`（忽略 `node_modules/`、`*.tgz`、`*.zip`、`*.log`、`*.tmp`、`state.json`、系统临时文件）和 MIT `LICENSE`。
- 出于安全考虑，`package.json` 保留 `private: true`，避免误发到 npm registry；这不影响从本地文件夹或 GitHub 安装。

### 更新、重载、卸载

- **本地文件夹更新**：用新版本替换 `dsh-prompt-prefix` 目录里的运行文件；然后在插件页重新启用/重载，或在 DSH 中执行 `plugin_manager set_bundle { target: "dsh-prompt-prefix", enabled: true }`，必要时重启 DSH。Client 热重载由宿主提供。
- **更新不会清除设置**：偏好保存在 `$DSH_HOME/prompt-prefix/state.json`，更新/重装/禁用插件不会删除它。
- **卸载**：在插件页停用或移除「附加指令」，或执行 `plugin_manager remove_bundle { target: "dsh-prompt-prefix" }`。
- **彻底清除设置**：先停用插件，再删除 `$DSH_HOME/prompt-prefix/` 目录（默认 `%USERPROFILE%\.dsh\prompt-prefix`，Linux/macOS 为 `~/.dsh/prompt-prefix`）。不删除就会保留并继续用于下次安装或升级。

### 从源码运行测试

有 Node.js（Node 24 已验证；DSH Desktop 自带的 Electron 可设 `ELECTRON_RUN_AS_NODE=1` 后使用 `$env:DSH_NODE_EXECUTABLE` 代替 `node`）：

```powershell
node --test test/store.test.mjs test/host.test.mjs test/client.test.mjs
```

共 **42 项自动测试**，详见文末「测试与验证」。

## 怎么用

### 工具条与编辑面板

- 点 **开关**：直接切换当前对话是否启用附加指令，立即自动保存；不需要打开面板。加载中或读取失败时开关暂时禁用，避免误操作。
- 点 **「附加指令」文字或箭头**：展开编辑面板；在里面输入/修改文字，自动保存。面板标题栏只有标题和关闭按钮。
- 关闭面板：点右上角关闭、「完成」、按 `Esc` 或点击面板外。用中文输入法组字时按 `Esc` 只取消候选词，不会关闭面板。
- 关闭开关不会删除文字；文字仍保留在当前会话，下次打开开关继续使用。开关开着但最终没有文字（默认内容留空或本会话清空/只有空白）时，自动发送内置兜底指令。
- 面板和设置页都不显示「已自动保存 / 正在保存… / 正在读取…」等正常状态文字；自动保存仍在后台运行，只有读取/保存失败才显示错误与「重试」。
- 收起态不再显示「已开启 / 已关闭 / 已自定义」胶囊标签或小圆点；是否启用只看唯一的开关。悬停提示与读屏名称仍会说明状态，并在本会话有非空自定义内容时补充「已自定义」。
- 窗口较窄时（宿主 `data-model-compact`）文字收起为带箭头的对话气泡图标，开关仍可点击。

### 设置 →「附加指令」

标题下有一行简介：「为当前对话附加一条只发给模型、不写入聊天气泡的补充要求。」下面只有两项：

- **新聊天默认开启**：默认开关值。打开后，新会话默认启用；未手动切换过的已有会话也会跟随这个默认值（不只新会话）。
- **默认内容**：未手动修改过的会话使用的默认文字。默认开启时，它会以灰色占位提示显示在面板文本域里，真实 `value` 为空，不需要重新输入；同时它会真实进入模型提示词。手动输入、粘贴或修改后变成深色正文并固定为这个会话自己的内容。**留空时**输入框占位说明显示「留空时默认发送：请简要回答问题」，开启的会话在最终没有文字时发送对应语言的兜底指令。

修改会在后台自动保存，并实时作用于未手动覆盖对应字段的已打开会话与之后的新会话。页面不显示保存状态文字；右下角「确认」按钮可立即提交待保存内容，点击后显示「已确认」并禁用，直到再次编辑才恢复为「确认」。若某个会话显示“本会话文字已清空，开启时会发送内置默认指令；点「恢复默认」可使用默认内容”，说明它有一条显式空文本覆盖：开关开启时仍会发送内置兜底，而不是原本的默认内容。

### 默认值与会话覆盖规则

| 操作 | 效果 |
| --- | --- |
| 改设置里的「新聊天默认开启 / 默认内容」 | 保存后立即影响所有**未手动改过对应字段**的会话（已有的和之后的），不影响已手动改过的字段。 |
| 在某会话里改文字或切换开关 | 只保存该字段的会话覆盖（`text` / `enabled`），不修改全局默认，不影响其他会话。 |
| 手动输入与默认完全相同的值（如默认 `1234`，又手动输入 `1234`） | 视为该会话的显式覆盖并固定；之后再改设置默认也不会变。 |
| 手动清空文字（包括只输入空白） | 保存显式的空文本覆盖；只要开关开启，就发送内置兜底指令（不再发送原默认内容或自定义内容），面板占位显示兜底并明确提示；点「恢复默认」才重新跟随默认内容。开关关闭时不发送。 |
| 点「恢复默认」 | 清除本会话 `enabled` 与 `text` 两个覆盖，重新跟随设置默认值（API 里传 `null` 才表示清除覆盖）。刚恢复后的「撤销」只恢复原本确实存在的覆盖。 |
| 开关开着但最终文字为空/只有空白 | 发送内置兜底：中文界面为「请简要回答问题」，英文/其他非中文界面为 “Please answer briefly.”。 |
| 开关关闭但文字非空 | 不向模型附加内容，文字仍保留。 |

「附加指令」是**会话级**设置，不是给某一条消息加标签：开关打开期间，该会话的每次模型请求（包括工具调用后的后续步骤）都会带上它。打开面板、读取状态、计算提示词都不会写入状态文件。

## 它如何到达模型

- 每个用户会话在 `agent/created` 时注册一个 **agent 作用域 `systemPrompt` section**：`name: 'prompt-prefix'`、`order: 400`、`interpolate: false`，文本 provider 在**每次装配请求时动态读取当前状态**。因此修改立即对后续模型请求生效，无需重新注册或重发消息。
- 注入形式为独立区块，避免和用户正文粘连：

  ```text
  <附加指令>
  请简单回答问题
  </附加指令>
  ```

- 附加指令只在 system prompt 中，不改写 `user/message`，不出现在聊天气泡或会话消息正文里；`interpolate: false` 保证内容按字面发送，不会被模板变量替换。
- 最终文字为空但开关开启时，发送内置兜底：中文界面为「请简要回答问题」，英文与其他非中文界面为 “Please answer briefly.”。界面语言由客户端随状态请求同步到 Host 内存（不写偏好文件）；没有同步过时默认中文。兜底不会写入 `settings.defaultText` 或会话覆盖。
- 内部 `subagent` 与 `side` 会话不继承用户指令。插件卸载、agent 销毁或插件禁用时对应 section 释放。
- 它仍然会随模型请求发送给**当前配置的模型提供商**；这不是“只留在本机、不发给模型”的私密内容。请勿在附加指令里填写不希望发送给模型提供商的敏感信息。

## 状态、隐私与限制

- 状态文件：`$DSH_HOME/prompt-prefix/state.json`；未设置 `DSH_HOME` 时默认 `%USERPROFILE%\.dsh\prompt-prefix\state.json`（Linux/macOS 为 `~/.dsh/prompt-prefix/state.json`）。没有云同步、遥测、外部服务或插件自建服务器；浏览器只请求当前 DSH 的同源受认证接口（包括启动/切换语言时同步界面语言的只读请求）。
- 设置与指令内容属于个人数据：接收方不会收到作者的状态；分享插件时不要附带 `state.json`，也不要公开自己含有个人文字的 `state.json`。
- 当前格式（`version: 2`）：

  ```json
  {
    "version": 2,
    "settings": { "defaultOn": true, "defaultText": "请简单回答问题" },
    "sessions": {
      "session-xxx": { "enabled": false, "text": "本会话单独使用的内容" }
    }
  }
  ```

  `sessions` **只保存显式覆盖**；没有记录的字段由 `settings` 动态计算。只有 `null`（界面上的「恢复默认」）才清除覆盖；空字符串 `text: ""` 是有效的显式空覆盖，不是恢复默认。`enabled` 与 `text` 可独立覆盖。
- 从旧版 `1.0.x` 首次读取时在内存中迁移：`defaultOnNewSession → settings.defaultOn`、`defaultPrefix → settings.defaultText`；旧会话里非空且不同于旧默认值的文本保留为 `sessions[id].text`；旧版空文本与 `enabled` 默认快照（旧版分不清是否手动关闭）不保留为覆盖。迁移不主动改写旧文件，首次显式修改才按 v2 落盘。
- 写入：先写同目录临时文件再原子替换；Windows 目标文件被占用时备份旧文件后替换，失败则恢复旧文件并保留内存中已确认的状态不变。状态文件损坏时会改名为 `state.json.invalid-<时间戳>` 保留证据，再以空状态继续，不会静默覆盖损坏文件。POSIX 下状态文件权限为 `0600`。
- 限制：每条指令最多 **4000 字符**（UI + Host 双向校验）；最多保留 **500 个会话覆盖**，超出时淘汰最早写入/最久未改的覆盖（不影响聊天记录）；请求体上限 32 KiB。多窗口同时改同一字段按最后写入为准，不合并文本、不做乐观锁冲突提示。
- 修改默认内容不会强行覆盖已手动修改、已手动清空或已显式切换过的字段（这是会话覆盖语义，不是缓存问题）。
- 内置兜底不是状态：`settings.defaultText` 可以保持空字符串、`sessions` 可以保持空覆盖，提示词仍按当前界面语言发送兜底；清除所有状态后行为仍可预测。

## 故障排查

- **设置了默认内容，但某个会话仍显示/发送内置兜底而不是默认内容**：该会话可能已手动清空或只留下空白（`text` 覆盖为空）；在该会话面板点「恢复默认」，或新建会话。设置页已无「已自动保存」文字，可点右下角「确认」立即提交并看到「已确认」。
- **填了默认内容但当前会话的开关是关的**：默认内容不等于默认开启；检查「新聊天默认开启」和当前会话开关。
- **插件页显示的版本是 `v2.7.0` 而不是 V2.7**：这是 DSH/npm SemVer 要求与插件页自动加 `v` 前缀所致；对外发行名以 V2.7 为准。
- **安装时提示 `incompatible-version`**：V2.7 只声明支持 DSH 0.4.x（`^0.4.0-rc.1`）；请升级/使用 DSH 0.4.x。仍在 DSH 0.3.x 的用户可安装 V2.6。不要申请版本豁免来强行加载未验证 API 的版本。
- **面板提示读取/保存失败**：点面板里的「重试」；保存失败会保留草稿，不会丢输入，也不会用坏数据覆盖上次成功状态。若仍失败，检查 `$DSH_HOME/prompt-prefix/state.json` 是否可写、磁盘是否已满。损坏文件会被改名保留。
- **API 返回 401/403**：说明当前 DSH 会话未认证或来源校验失败；插件路由由 DSH Connection 的 `/api` 统一认证，不是匿名端口。
- **想重置全部偏好**：停用插件后删除 `$DSH_HOME/prompt-prefix/` 目录，再启用。
- **浏览器页面没更新到新版本**：确认插件重载完成；Client 代码由宿主 HMR/刷新交付，必要时重启 DSH。插件页仍沿用旧版时，核对安装目录里 `package.json` 的版本和文件是否为新包。

## 接口（供本地 UI 与自动化）

通过 DSH Connection 的 `ctx.connection.fetch.register` 注册在 `GET/POST /api/dsh-prompt-prefix/state`；走 `/api` 的同一套认证、Host/Origin 校验和所有者检查，不是匿名自注册 HTTP 路由。浏览器端使用与 DSH 原生 Connection RPC 相同的**文档相对路径** `api/dsh-prompt-prefix/state`，兼容 Desktop、Web 与子路径部署；Host 路由仍为 `/api/dsh-prompt-prefix/state`。

- `GET /api/dsh-prompt-prefix/state?sessionId=…` → `{ settings: { defaultOn, defaultText }, session: { enabled, text, customized, override } }`
- 客户端会附加 `locale=<当前界面语言>` 查询参数（如 `en-US`），Host 只把它保存在内存中，用于选择内置兜底指令的语言，不会写盘；不传时默认中文。
- `POST`（`Content-Type: application/json`），字段都可选：
  - `defaultOn: boolean`、`defaultText: string` 修改全局默认；
  - `sessionId: string` + `enabled: boolean | null`、`text: string | null` 修改本会话；`null` 表示清除对应覆盖、跟随默认；空字符串是有效覆盖；
  - 一次请求可同时提交默认设置与本会话字段，单次原子落盘。
- 错误：`400` 参数无效/缺少 `sessionId`/未知字段；`413` 过长或请求过大；`415` 非 JSON 类型；`405` 方法不允许；`500` 保存失败。响应均为 `Cache-Control: no-store`。

## 文件与开发

```text
package.json         包清单（engines.dsh、dsh.bundle.patch、dsh.client、exports、files、displayVersion）
cordis.patch.yml     Loader 插入行
index.js             Host：认证路由、状态 IO、每个 agent 的动态 systemPrompt section
store.js             纯状态模型、校验与旧版迁移（无宿主依赖，可单测）
client.js            Client：工具条开关与入口、编辑面板、设置页、HTTP 传输
locale/zh.json|en.json  插件显示元数据（标题/描述）
icon.svg             原创建图标（对话气泡+小齿轮）
LICENSE              MIT 许可证
.gitignore           源码仓库忽略项（不会打进发行包）
README.md            本说明
test/                node:test 自动测试与辅助（源码仓库有，发行包不含）
```

- 安装后如需开发调试：修改源码后执行 `plugin_manager set_bundle { target: "dsh-prompt-prefix", enabled: true }` 触发重载，宿主与 Client HMR 会加载新代码。
- 运行时无依赖、无构建产物；发布包只包含清单、Host/Client、patch、语言文件、图标、README 与 LICENSE。测试不随发行包分发。

## 测试与验证

- **自动测试 42 项全部通过**（Node.js 24，普通 Node 与 DSH 自带 Electron-as-Node 均跑过）。覆盖：旧状态迁移、默认内容从设置到占位再到真实模型提示词（12345 完整链路）、空内容/手动清空时的中英文内置兜底与不落盘、开关关闭不发送、手动修改/恢复默认与撤销、自定义内容读屏状态、工具条唯一开关与弹层无重复开关结构、设置页简介与插件管理页中英文案、设置页确认按钮与已确认状态静态结构、正常保存状态文案已从源码移除、自动保存防抖与串行化、在途输入不丢、失败重试、设置读取失败后的恢复、超长保护、Host 路由校验/认证注册、locale 同步、section 动态注入与卸载清理、损坏文件与写入失败回滚、HTTP 传输。
- **打包验证**：用 `pnpm pack` 生成正式归档，解压到独立干净目录后仅用包内文件运行完整 42 项测试通过；包内无作者绝对路径或本机状态，运行时不依赖作者 Electron 包装。
- **实机**：DSH 0.4.0-rc.1 / Windows Desktop 上安装、重载与运行；插件包状态为 `enabled` 且无 `error`，Host 行 `include:dsh-prompt-prefix` 已挂载；Client 的 `prompt-prefix-seat` 与 `prompt-prefix` 设置页 slot 均为 `active`；29 个 DSH 主题 token 在新版中全部存在。**未在 macOS、Linux、真实 DSH Web、浅色主题、窄屏真机逐项截图验收**；这些属于已知验证边界。没有模拟点击或截图自动化测试。
- 覆盖率供参考：状态层行覆盖率 100%；Host 约 90%（Windows 替换回退分支由人工审查，未在单测中注入文件锁）；Client 的 DOM 交互不在 Node 单测环境内。

## 版本历史

- **V2.7**（包内 SemVer `2.7.0`）：适配 DSH **0.4.0-rc.1**，`engines.dsh` 从 `^0.3.0-rc.5` 更新为 `^0.4.0-rc.1`；按 0.4 升级指南核对并实机重载，Host 行与 Client 工具条/设置页 slot 均 active，主题 token 全部存在。补齐 GitHub 仓库元数据与 MIT 版权人 `MuMuMortis`；README 顶部与 GitHub About 改为英文简介后附中文翻译，仓库地址与 GitHub 安装命令写入文档。
- **V2.6**（包内 SemVer `2.6.0`）：删除两侧「正在读取… / 正在保存… / 已自动保存」等正常状态文字与渲染代码，保留后台自动保存和错误重试；设置页右下角新增「确认」主按钮，点击立即提交并显示「已确认」且禁用，再次编辑恢复；默认内容留空时启用内置兜底指令（中文「请简要回答问题」，英文/非中文界面 “Please answer briefly.”），手动清空且开关开启同样使用兜底，兜底不写入状态；设置页默认内容留空说明与 README 同步更新。
- **V2.5**（包内 SemVer `2.5.0`）：最终 UI 收口——工具条只保留一个真实可用的原生开关，移除「已开启 / 已关闭 / 已自定义」胶囊与小圆点，移除弹层右上角重复开关；设置页标题下加入一行简介，插件管理描述页使用较完整的中英文介绍；补充手动清空后的明确提示与设置说明；新增 12345 默认内容到真实模型提示词的端到端测试；清理废弃 CSS/标记与文案；对外发行名统一 V2.5。
- **2.4.0**：客户端状态接口改为与 DSH Connection 一致的文档相对路径，兼容子路径/Web；增加 `engines.dsh`；独立打包并用普通 Node 验证。
- **2.3.x**：清理旧 409/`changed` 冲突分支与未用消息/导出；修复设置读取失败后错误标记残留、超长内容误显示“正在保存”、弹层动态变高后未重新定位；保存失败重试不再空跑 busy。
- **2.2.0 / 2.3.0**：曾加入「已自定义」「已开启/已关闭」可见徽标（已在 V2.5 按最终 UI 要求移除）。
- **2.0.0–2.0.2**：重写会话覆盖状态模型、默认内容灰色占位、4000 字符上限、认证路由、动态 systemPrompt section；修复首次点击无反应、IME Esc 误关面板、恢复默认后撤销误存默认值。
- **1.0.x**：旧版全局前缀与首版会话状态；v2 可变迁移见上文。

## License

MIT，见 [LICENSE](LICENSE)。`Copyright (c) 2026 MuMuMortis`。图标与代码为本项目原创/衍生部分；如再分发请保留许可证与版权声明。
