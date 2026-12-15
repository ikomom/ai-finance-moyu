import { createEffect, createSignal, For, Show } from 'solid-js'
import { invoke } from '@tauri-apps/api/core'
import './SwingReportPanel.css'
import type { SwingAutoLog, SwingReportSummary } from '../../types/swing'
import { filterSwingLogs, type SwingLogFilter } from './swingHelpers'

const LOG_FILTERS: Array<{ id: SwingLogFilter; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'filled', label: '成交' },
  { id: 'alert', label: '提醒' },
  { id: 'blocked', label: '拦截' },
]

export function SwingReportPanel() {
  const [report, setReport] = createSignal<SwingReportSummary | null>(null)
  const [expandedId, setExpandedId] = createSignal<string | null>(null)
  const [filter, setFilter] = createSignal<SwingLogFilter>('all')

  const load = async () => {
    try {
      const res = await invoke<SwingReportSummary>('get_swing_report')
      setReport(res)
    } catch (e) {
      console.error('get_swing_report failed:', e)
    }
  }

  createEffect(() => {
    void load()
  })

  const fmtPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`
  const pctClass = (v: number) => (v > 0 ? 'up' : v < 0 ? 'down' : 'muted')
  const catLabel = (log: SwingAutoLog) => {
    const c = log.category ?? (log.status === 'skipped' ? 'skipped' : 'filled')
    if (c === 'alert') return '提醒'
    if (c === 'blocked') return '拦截'
    if (c === 'skipped') return '跳过'
    return '成交'
  }
  const filteredLogs = () => filterSwingLogs(report()?.logs ?? [], filter())

  return (
    <div class="swing-report-panel">
      <Show when={report()} fallback={<div class="swing-report-empty">正在加载自动跟单战绩…</div>}>
        {(r) => (
          <>
            <div class="swing-verdict">
              <div>
                <strong>【战绩结论】</strong>
                自动买卖 {r().totalTrades} 笔（本金 ¥{r().totalCapital.toLocaleString()}，占用 ¥{r().usedCapital.toLocaleString()}）：
                单票平均收益 <span class={pctClass(r().avgStrategyPct)}>{fmtPct(r().avgStrategyPct)}</span>
                （同期拿着不动 <span class={pctClass(r().avgHoldPct)}>{fmtPct(r().avgHoldPct)}</span>，
                超额 <span class={pctClass(r().excessPct)}>{fmtPct(r().excessPct)}</span>）
              </div>
              <button type="button" class="swing-refresh-btn" onClick={() => void load()}>
                刷新战绩
              </button>
            </div>

            <div class="swing-filter-bar">
              <For each={LOG_FILTERS}>
                {(f) => (
                  <button
                    type="button"
                    class={`swing-filter-btn ${filter() === f.id ? 'active' : ''}`}
                    onClick={() => setFilter(f.id)}
                  >
                    {f.label}
                  </button>
                )}
              </For>
            </div>

            <Show
              when={filteredLogs().length > 0}
              fallback={
                <div class="swing-report-empty">
                  暂无符合当前筛选条件的留痕记录。
                </div>
              }
            >
              <div class="swing-log-list">
                <For each={filteredLogs()}>
                  {(log) => {
                    const isOpen = () => expandedId() === log.id
                    const isWarn = () => log.category === 'blocked' || log.status === 'skipped'
                    return (
                      <div class="swing-log-item">
                        <div class="swing-log-main">
                          <span class="swing-log-time">{log.timestamp}</span>
                          <span class={`swing-cat-tag cat-${log.category ?? 'filled'}`}>{catLabel(log)}</span>
                          <span class="swing-log-name">
                            {log.name} · {log.isT0 ? 'T+0' : 'T+1'}
                          </span>
                          <span class={`swing-log-act ${isWarn() ? 'skipped' : ''}`}>
                            {log.actionLabel}
                          </span>
                          <span class="swing-log-px">
                            {log.price.toFixed(2)}{log.shares > 0 ? ` / ${log.shares}股` : ''}
                          </span>
                          <span class="swing-log-res">
                            {isWarn()
                              ? log.skipReason ?? '已拦截'
                              : log.pnl !== undefined && log.pnl !== null
                                ? `${log.pnl >= 0 ? '+' : ''}${log.pnl.toFixed(2)}`
                                : log.category === 'alert'
                                  ? '仅提醒'
                                  : '已成交'}
                          </span>
                          <button
                            type="button"
                            class="swing-snap-btn"
                            onClick={() => setExpandedId(isOpen() ? null : log.id)}
                          >
                            {isOpen() ? '收起 ▴' : '现场 ▾'}
                          </button>
                        </div>
                        <Show when={isOpen()}>
                          <div class="swing-log-detail">
                            <Show when={log.snapshot}>
                              {(snap) => (
                                <div class="swing-snap-metrics">
                                  评分 {snap().score} · 120日分位 {snap().histPct120.toFixed(0)}% · 60m J={snap().k60J.toFixed(1)} · MACD={snap().k60Macd.toFixed(3)} · 建议 {snap().suggestedPct}%({snap().sizingSource === 'jev' ? 'Jev' : '固定'})
                                  {snap().blockReason ? ` · 拦截: ${snap().blockReason}` : ''}
                                </div>
                              )}
                            </Show>
                            <For each={log.reasonLines}>
                              {(line) => <div>{line}</div>}
                            </For>
                          </div>
                        </Show>
                      </div>
                    )
                  }}
                </For>
              </div>
            </Show>
          </>
        )}
      </Show>
    </div>
  )
}
