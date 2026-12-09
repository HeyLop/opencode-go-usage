import { Plugin } from "@opencode/plugin/tui"
import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js"

type Meter = {
  percent: number
  limited: boolean
  resetsAt: number
}

type GoUsage = {
  rolling: Meter
  weekly: Meter
  monthly: Meter
}

type UsageLimitsInfo = {
  workspace?: { id: string; name?: string }
  go?: GoUsage
  budgets?: ReadonlyArray<unknown>
}

type LocationRef = ReturnType<Plugin.Context["data"]["location"]["default"]>

// SDK 的 limits 接口在不同版本里可能返回 Info 本身，也可能包一层 { data }。
type LimitsResponse = UsageLimitsInfo | { data?: UsageLimitsInfo | null } | null | undefined

type UsageClient = {
  experimental?: {
    usage?: {
      limits: (input: { location: LocationRef }) => Promise<LimitsResponse>
    }
  }
}

// 旧版本的运行时缓存；仅在公开 SDK 接口不可用时兜底。
type UsageStore = {
  limits: (ref?: LocationRef) => UsageLimitsInfo | null | undefined
  sync: (ref?: LocationRef) => Promise<void>
  invalidate: (ref?: LocationRef) => void
}

type CredentialEntry = {
  integrationID?: string
  active?: boolean
  value?: { metadata?: { email?: string } }
}

type CredentialClient = {
  credential?: {
    list?: () => Promise<unknown>
  }
}

function usageStore(context: Plugin.Context): UsageStore | undefined {
  return (context.data.location as typeof context.data.location & { usage?: UsageStore }).usage
}

// 只取当前 OpenCode OAuth 凭据里的邮箱，不读取或使用 access/refresh token。
async function fetchAccount(context: Plugin.Context) {
  const client = context.client as unknown as CredentialClient
  try {
    const response = await client.credential?.list?.()
    const list = Array.isArray(response) ? response : (response as { data?: unknown })?.data
    if (!Array.isArray(list)) return undefined
    const entries = list as CredentialEntry[]
    const entry = entries.find(
      (item) => item.integrationID === "opencode" && item.active && item.value?.metadata?.email,
    )
    return entry?.value?.metadata?.email
  } catch {
    return undefined
  }
}

function unwrap(response: LimitsResponse): UsageLimitsInfo | undefined {
  if (!response) return undefined
  if ("data" in response) return response.data ?? undefined
  return response
}

async function fetchLimits(context: Plugin.Context, ref: LocationRef) {
  const client = context.client as unknown as UsageClient
  const limits = client?.experimental?.usage?.limits
  if (typeof limits === "function") {
    return unwrap(await limits.call(client.experimental!.usage, { location: ref }))
  }

  const store = usageStore(context)
  if (!store) return undefined
  store.invalidate(ref)
  await store.sync(ref)
  return store.limits(ref) ?? undefined
}

function formatReset(at: number) {
  if (!Number.isFinite(at) || at <= 0) return "unknown"
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return "unknown"
  const time = date
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace(/\u202f/g, " ")
  if (date.toDateString() === new Date().toDateString()) return time
  const day = date.toLocaleDateString("en-US", { month: "short", day: "numeric" })
  return date.getHours() === 0 && date.getMinutes() === 0 ? day : `${day} ${time}`
}

function truncate(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

// 10 格进度条，百分比四舍五入到格，避免窄侧栏里出现浮点宽度。
function progress(percent: number) {
  const filled = Math.max(0, Math.min(10, Math.round(percent / 10)))
  return `${"█".repeat(filled)}${"░".repeat(10 - filled)}`
}

function tone(context: Plugin.Context, meter: Meter) {
  if (meter.limited || meter.percent >= 100) return context.theme.text.feedback.error.base
  if (meter.percent >= 75) return context.theme.text.feedback.warning.base
  return context.theme.text.feedback.success.base
}

function GoUsageBlock(props: { context: Plugin.Context }) {
  const context = props.context
  const [info, setInfo] = createSignal<UsageLimitsInfo>()
  const [account, setAccount] = createSignal<string>()
  const [failed, setFailed] = createSignal(false)
  let lastRefresh = 0
  let inFlight = false

  const location = () => context.data.location.default()

  const refresh = async (force = false) => {
    if (inFlight) return
    const now = Date.now()
    if (!force && now - lastRefresh < 10_000) return
    lastRefresh = now
    inFlight = true
    try {
      const next = await fetchLimits(context, location())
      if (next) setInfo(next)
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      inFlight = false
    }
  }

  onMount(() => {
    void refresh(true)
    void fetchAccount(context).then(setAccount)
    const timer = setInterval(() => void refresh(true), 10_000)
    onCleanup(() => clearInterval(timer))
  })

  const accountLabel = createMemo(() => {
    const email = account()
    if (email) return `Account: ${truncate(email, 28)}`
    const name = info()?.workspace?.name
    return name ? `Workspace: ${truncate(name, 26)}` : undefined
  })
  const go = createMemo(() => info()?.go)
  const rows = createMemo(() => {
    const value = go()
    if (!value) return []
    return [
      { label: "5h", meter: value.rolling },
      { label: "Week", meter: value.weekly },
      { label: "Month", meter: value.monthly },
    ]
  })

  return (
    <Show
      when={go()}
      fallback={
        <Show when={failed()}>
          <text fg={context.theme.text.feedback.error.base}>Go usage unavailable</text>
        </Show>
      }
    >
      <box id="go-quota.usage">
        <Show when={accountLabel()}>{(label) => <text fg={context.theme.text.muted}>{label()}</text>}</Show>
        <box flexDirection="row" gap={1}>
          <text fg={context.theme.text.base}>
            <b>{"Go".padEnd(5)}</b>
          </text>
          <text fg={context.theme.text.base}>
            <b>{"Usage".padEnd(15)}</b>
          </text>
          <text fg={context.theme.text.base}>
            <b>Reset time</b>
          </text>
        </box>
        <For each={rows()}>
          {(row) => (
            <box flexDirection="row" gap={1}>
              <text fg={context.theme.text.muted}>{row.label.padEnd(5)}</text>
              <text fg={tone(context, row.meter)}>{progress(row.meter.percent)}</text>
              <text fg={tone(context, row.meter)}>{`${Math.round(row.meter.percent)}%`.padEnd(4)}</text>
              <text fg={context.theme.text.muted}>{formatReset(row.meter.resetsAt)}</text>
            </box>
          )}
        </For>
      </box>
    </Show>
  )
}

export default Plugin.define({
  id: "opencode-go-usage.sidebar",
  setup(context) {
    context.ui.slot({
      append: "sidebar.footer",
      render: () => <GoUsageBlock context={context} />,
    })
  },
})
