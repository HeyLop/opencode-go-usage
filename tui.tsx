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

function usageStore(context: Plugin.Context): UsageStore | undefined {
  return (context.data.location as typeof context.data.location & { usage?: UsageStore }).usage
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
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return "unknown"
  const time = date
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace(/\u202f/g, " ")
  if (date.toDateString() === new Date().toDateString()) return `${time} today`
  const day = date.toLocaleDateString("en-US", { month: "short", day: "numeric" })
  return date.getHours() === 0 && date.getMinutes() === 0 ? day : `${day}, ${time}`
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
    const timer = setInterval(() => void refresh(true), 10_000)
    onCleanup(() => clearInterval(timer))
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
  const reset = createMemo(() => {
    const value = go()
    if (!value) return undefined
    return Math.min(value.rolling.resetsAt, value.weekly.resetsAt, value.monthly.resetsAt)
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
        <text fg={context.theme.text.base}>
          <b>Go usage</b>
        </text>
        <For each={rows()}>
          {(row) => (
            <box flexDirection="row" gap={1}>
              <text fg={context.theme.text.muted}>{row.label.padEnd(5)}</text>
              <text fg={tone(context, row.meter)}>{progress(row.meter.percent)}</text>
              <text fg={tone(context, row.meter)}>{Math.round(row.meter.percent)}%</text>
            </box>
          )}
        </For>
        <Show when={reset()}>{(at) => <text fg={context.theme.text.muted}>Resets {formatReset(at())}</text>}</Show>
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
