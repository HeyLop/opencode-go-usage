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
Go usage
5h    ░░░░░░░░░░ 1%
Week  ░░░░░░░░░░ 4%
Month ░░░░░░░░░░ 3%
Resets 9:42 PM today
```

额度数据来自当前 OpenCode 登录的 OpenCode Go 账户。没有 Go 数据时，插件会自动隐藏，不占用侧栏空间。

## 功能

- 在右侧栏底部显示 5 小时、每周、每月三个额度窗口。
- 显示最近一次重置时间。
- 每 10 秒自动刷新。
- 进度条和百分比按用量变色：低于 75% 为绿色，75% 到 99% 为橙色，100% 或额度受限时为红色。
- 不读取、不存储、不外发任何密钥或账号信息。
- 无配置文件，安装后自动生效。

## 环境要求

- OpenCode 2.4.x，当前在 2.4.5 上测试。
- 已登录 OpenCode Go 订阅。
- 右侧栏已打开，且终端宽度足够显示侧栏。

## 安装

### 全局安装

```bash
mkdir -p ~/.config/opencode/plugins/opencode-go-usage
cp tui.tsx ~/.config/opencode/plugins/opencode-go-usage/tui.tsx
```

安装后重启 OpenCode。

### 只对当前项目生效

```bash
mkdir -p .opencode/plugins/opencode-go-usage
cp tui.tsx .opencode/plugins/opencode-go-usage/tui.tsx
```

安装后重启 OpenCode。

### 从 Git 仓库安装

```bash
git clone https://github.com/HeyLop/opencode-go-usage.git \
  ~/.config/opencode/plugins/opencode-go-usage
```

## 使用

不需要额外配置。打开 OpenCode 会话后，右侧栏底部会出现 `Go usage` 区块。

侧栏默认快捷键是 `session.sidebar.toggle`，默认绑定为 `<leader>b`，其中 leader 默认为 `ctrl+x`。如果看不到侧栏，先确认侧栏已展开，并且终端宽度足够。

## 工作原理

插件通过 OpenCode 插件客户端调用公开接口：

```ts
context.client.experimental.usage.limits({
  location: context.data.location.ref(),
})
```

接口返回：

```ts
{ location, data: UsageLimitsInfo }
```

插件优先使用这个公开接口。只有在公开接口不可用时，才回退到 OpenCode 内部的 usage 缓存。刷新间隔为 10 秒，并使用请求节流避免重复请求。

## 常见问题

### 侧栏没有显示 Go usage

依次检查：

1. 右侧栏是否已经展开。
2. 终端宽度是否足够，侧栏过窄时 OpenCode 会隐藏侧栏。
3. 当前账户是否已登录 OpenCode Go。
4. 重启 OpenCode，确认插件只安装了一份。

### 显示 Go usage unavailable

表示额度接口请求失败。可以先在 OpenCode 里打开 `/usage`，确认是否能正常看到 Go 额度。如果 `/usage` 也失败，通常是登录状态或服务端问题，不是插件本身的问题。

### 出现两个 Go usage 区块

说明全局和项目目录各安装了一份。删除其中一份，然后重启 OpenCode：

```bash
rm -rf .opencode/plugins/opencode-go-usage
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
