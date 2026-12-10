# opencode-go-usage

在 OpenCode TUI 右侧栏显示 OpenCode Go 额度用量的非官方插件。

> 本项目与 OpenCode 官方团队无关，不使用 OpenCode 官方标识。

## 为什么做这个插件

OpenCode Go 的额度按 5 小时、每周、每月三个窗口计算。额度变化会直接影响还能不能继续调用模型，但在 OpenCode 2.4.x 的默认侧栏里看不到 Go 额度，需要主动打开 `/usage` 才能确认当前用量。

这带来两个实际问题：

- 写代码时需要频繁切换面板或执行命令查看额度，打断工作节奏。
- 接近限额时没有持续可见的提示，长任务容易在不知情的情况下被限流。

这个插件的目的，是把最需要持续关注的 Go 额度信息放到右侧栏底部，让用户在写代码时能顺手看到 5 小时、每周、每月的用量和重置时间，而不必反复打开 `/usage`。

它不替代 `/usage`，也不修改任何额度或账户状态，只是把只读的额度信息提前展示出来。

设计上做了几个取舍：

- 只读：不提供切换账户、重置额度等操作，降低误操作风险。
- 自动隐藏：没有 Go 数据时不占用侧栏空间。
- 全局安装：一次安装，所有项目都能使用。
- 优先公开接口：优先调用 `experimental.usage.limits`，减少 OpenCode 升级带来的破坏；公开接口不可用时才回退到内部缓存。
- 10 秒刷新：额度不会秒级变化，避免无意义的重复请求。

## 显示效果

```text
Account: you@example.com
Go    Usage           Reset time
5h    ░░░░░░░░░░ 1%   9:42 PM
Week  ░░░░░░░░░░ 4%   Dec 14 8:00 AM
Month ░░░░░░░░░░ 3%   Jan 6 5:31 PM
```

第一行显示当前登录账号；账号取不到时退化为工作区名称，两者都没有则隐藏这一行。`Go`、`Usage`、`Reset time` 是表头，分别对齐窗口、进度条和重置时间三列。

每行末尾是该额度窗口自己的重置时间。当天重置只显示时间，跨天显示日期和时间，按本机时区显示；重置时间正好是午夜时只显示日期。

额度数据来自当前 OpenCode 登录的 OpenCode Go 账户。没有 Go 数据时，插件会自动隐藏，不占用侧栏空间。

## 进度颜色

进度条和百分比使用同一种颜色，按原始用量百分比判断：

| 用量 | 颜色 | 含义 |
| --- | --- | --- |
| 低于 75% | 绿色 | 额度充足 |
| 75% 到 99% | 橙色 | 接近上限，需要留意 |
| 100% 或已受限 | 红色 | 当前窗口已无法继续使用 |

颜色只影响展示，不会改变额度或请求行为。额度已经被标记为受限时，即使百分比尚未到 100%，也会显示红色。

## 功能

- 在右侧栏底部显示 5 小时、每周、每月三个额度窗口。
- 表头 `Go`、`Usage`、`Reset time` 与下面的窗口、进度条、重置时间逐列对齐。
- 显示当前登录账号邮箱；账号不可用时退化为工作区名称。
- 分别显示 5 小时、每周、每月三个窗口各自的重置时间。
- 每 10 秒自动刷新。
- 进度条和百分比按用量变色：低于 75% 为绿色，75% 到 99% 为橙色，100% 或额度受限时为红色。
- 不读取、不存储、不外发任何密钥；账号邮箱只在本机侧栏显示。
- 无配置文件，安装后自动生效。

## 环境要求

- OpenCode 2.4.x，当前在 2.4.5 上测试。
- 已登录 OpenCode Go 订阅。
- 右侧栏已打开，且终端宽度足够显示侧栏。

## 安装

### 全局安装

```bash
mkdir -p ~/.config/opencode/plugins/go-quota
cp tui.tsx ~/.config/opencode/plugins/go-quota/tui.tsx
```

安装后重启 OpenCode。

### 只对当前项目生效

```bash
mkdir -p .opencode/plugins/go-quota
cp tui.tsx .opencode/plugins/go-quota/tui.tsx
```

安装后重启 OpenCode。

### 从 Git 仓库安装

```bash
git clone https://github.com/HeyLop/opencode-go-usage.git \
  ~/.config/opencode/plugins/go-quota
```

## 使用

不需要额外配置。打开 OpenCode 会话后，右侧栏底部会出现账号和 `Go / Usage / Reset time` 表头。

侧栏默认快捷键是 `session.sidebar.toggle`，默认绑定为 `<leader>b`，其中 leader 默认为 `ctrl+x`。如果看不到侧栏，先确认侧栏已展开，并且终端宽度足够。

## 工作原理

### 数据链路

```mermaid
flowchart TD
    A[OpenCode TUI] --> B[插件 setup 注册 sidebar.footer]
    B --> C[GoUsageBlock 挂载]
    C --> D[location.default 取得当前 location]
    C --> Q["client.credential.list()<br/>只取 active opencode 凭据的 metadata.email"]
    D --> E["context.client.experimental.usage.limits({ location })"]
    E -->|HTTP| F[当前连接的 OpenCode 服务端]
    F --> G[服务端读取当前登录凭据]
    G --> H["GET /api/policies/current-budgets"]
    G --> I["GET https://opencode.ai/zen/go/v1/usage<br/>x-opencode-org-id: orgID"]
    H --> J[workspace + budgets]
    I --> K["go: rolling / weekly / monthly<br/>percent, limited, resetsAt"]
    J --> L[合并为 UsageLimitsInfo]
    K --> L
    L --> M["响应 { location, data }"]
    M --> N[unwrap 取出 data]
    N --> O[渲染账号、进度条、百分比、重置时间]
    Q --> O
    O --> P[每 10 秒重复 D 到 O；账号只在挂载时读取]
```

### 每一步做了什么

1. 插件加载时，`setup` 把 `GoUsageBlock` 注册到右侧栏底部的 `sidebar.footer` 插槽。
2. `GoUsageBlock` 挂载后立即刷新一次，之后每 10 秒刷新一次；账号只在挂载时读取一次。
3. 插件通过 SDK 的 `client.credential.list()` 读取当前 active 的 `opencode` OAuth 凭据，只取 `metadata.email` 用于第一行账号；不读取、不使用 `access`、`refresh` 等 token 字段。
4. `location.default()` 取得当前项目或会话对应的 location，作为额度查询的上下文。
5. 插件调用公开插件接口 `context.client.experimental.usage.limits({ location })`。这是一个只读查询，不会修改额度或账户状态。
6. 请求发到当前连接的 OpenCode 服务端，由服务端读取当前 OpenCode 登录凭据，再访问上游额度接口：
   - `/api/policies/current-budgets`：返回工作区信息和预算列表。
   - `https://opencode.ai/zen/go/v1/usage`：返回 Go 的 5 小时、每周、每月三个额度窗口，请求头带 `x-opencode-org-id`。
7. 服务端把两部分结果合并成 `UsageLimitsInfo`，以 `{ location, data }` 的形式返回。部分版本可能直接返回 `UsageLimitsInfo`，插件的 `unwrap` 同时兼容两种形式。
8. 插件只取 `data.go` 渲染；没有 `go` 数据时整个区块自动隐藏。请求失败且没有历史数据时显示 `Go usage unavailable`。

### 返回的数据结构

```ts
type UsageLimitsInfo = {
  workspace?: { id: string; name?: string }
  budgets?: readonly unknown[]
  go?: {
    rolling: { percent: number; limited: boolean; resetsAt: number }
    weekly:  { percent: number; limited: boolean; resetsAt: number }
    monthly: { percent: number; limited: boolean; resetsAt: number }
  }
}
```

- `percent`：已用百分比，范围 0 到 100。
- `limited`：当前窗口是否已经受限。
- `resetsAt`：重置时间，Unix 毫秒时间戳；插件在每一行显示对应窗口的重置时间。

### 凭据与隐私

- 插件通过 `client.credential.list()` 读取当前 active 的 `opencode` OAuth 凭据，只使用 `metadata.email` 显示账号；不读取、不使用、不记录 `access`、`refresh` 等 token 字段。
- 插件本身不读取 `auth.json`，也不直接访问 `opencode.ai`。
- 账号邮箱只在本机侧栏显示，不落盘、不发送。
- 插件只向当前 OpenCode 服务端发起查询；登录凭据和 `x-opencode-org-id` 由服务端处理。
- 插件不写配置文件，不缓存额度到磁盘，也不向第三方发送数据。

### 刷新与降级

- 挂载时立即请求一次，之后每 10 秒请求一次；账号只在挂载时读取一次。
- 用 `inFlight` 防止请求重叠，用 `lastRefresh` 做 10 秒节流。
- 优先调用公开接口 `experimental.usage.limits`。
- 如果公开接口不存在，才回退到 OpenCode 内部缓存 `context.data.location.usage`，依次调用 `invalidate`、`sync`、`limits`。这是内部接口，OpenCode 升级后可能失效。
- 公开接口返回空数据时保留上一次成功结果；请求抛错时标记失败，但不会清空已经显示的数据。

## 常见问题

### 侧栏没有显示额度

依次检查：

1. 右侧栏是否已经展开。
2. 终端宽度是否足够，侧栏过窄时 OpenCode 会隐藏侧栏。
3. 当前账户是否已登录 OpenCode Go。
4. 重启 OpenCode，确认插件只安装了一份。

### 显示 Go usage unavailable

表示额度接口请求失败。可以先在 OpenCode 里打开 `/usage`，确认是否能正常看到 Go 额度。如果 `/usage` 也失败，通常是登录状态或服务端问题，不是插件本身的问题。

### 出现两个额度区块

说明全局和项目目录各安装了一份。删除其中一份，然后重启 OpenCode：

```bash
rm -rf .opencode/plugins/go-quota
```

## 兼容性

插件依赖 OpenCode 的 `experimental.usage.limits` 接口。该接口属于实验接口，OpenCode 升级后可能发生变化。

当前适配版本：OpenCode 2.4.x。升级 OpenCode 后如果插件失效，请先查看 OpenCode 日志，再检查该接口是否仍然存在。

## 开发

插件是单文件 SolidJS 组件，不需要构建步骤。修改 `tui.tsx` 后重启 OpenCode 即可测试。

本地验证时，可以用伪终端设置较大的窗口尺寸，例如 170x48，避免侧栏因为终端过窄被隐藏。

## 许可证

MIT License。

## 免责声明

OpenCode 是其各自权利人的商标或项目名称。本项目是非官方社区插件，与 OpenCode 官方团队没有隶属或背书关系。使用本插件产生的任何问题由使用者自行承担。
