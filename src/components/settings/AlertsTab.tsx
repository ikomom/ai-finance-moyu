import { For, Show } from 'solid-js'
import { useSettings } from './SettingsContext'

const KDJ_PERIOD_OPTIONS = [
  { id: '30m', label: '30m' },
  { id: '60m', label: '60m' },
  { id: '120m', label: '120m' },
  { id: 'day', label: '日K' },
  { id: 'week', label: '周K' },
] as const

const DEFAULT_KDJ_PERIODS = ['120m', 'day']

export function AlertsTab() {
  const { form, setForm, hasNewBadge } = useSettings()

  const activeKdjPeriods = () => {
    const list = form.anomalyAlerts?.kdjPeriods
    return Array.isArray(list) && list.length > 0 ? list : DEFAULT_KDJ_PERIODS
  }

  const toggleKdjPeriod = (id: string) => {
    const cur = activeKdjPeriods()
    const has = cur.includes(id)
    if (has && cur.length <= 1) return
    const next = has ? cur.filter((p) => p !== id) : [...cur, id]
    const ordered = KDJ_PERIOD_OPTIONS.map((o) => o.id).filter((p) => next.includes(p))
    setForm('anomalyAlerts', 'kdjPeriods', ordered)
  }

  const toggle = (
    checked: boolean,
    label: string,
    onToggle: () => void
  ) => (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      class="seq-switch"
      classList={{ on: checked }}
      onClick={onToggle}
    />
  )

  return (
    <div class="tab-pane">
      <div class="seq-pane-head">
        <h2 class="seq-pane-title">提醒刷新</h2>
      </div>

      {/* 1. 刷新与基准阈值 */}
      <div class="seq-inset-label">
        <span>刷新与阈值</span>
      </div>
      <div class="seq-inset-group">
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">报价刷新间隔</div>
            <div class="seq-row-desc">休市时段自动停用轮询。</div>
          </div>
          <div class="seq-inline-unit">
            <input
              id="poll-quotes"
              class="seq-input-num"
              type="number"
              min="1000"
              max="60000"
              step="500"
              value={form.pollQuotesMs}
              onInput={(e) => setForm('pollQuotesMs', Number(e.currentTarget.value))}
            />
            <span>ms</span>
          </div>
        </div>
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">分时刷新间隔</div>
          </div>
          <div class="seq-inline-unit">
            <input
              id="poll-trend"
              class="seq-input-num"
              type="number"
              min="5000"
              max="600000"
              step="1000"
              value={form.pollTrendMs}
              onInput={(e) => setForm('pollTrendMs', Number(e.currentTarget.value))}
            />
            <span>ms</span>
          </div>
        </div>
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">全局涨跌阈值</div>
          </div>
          <div class="seq-inline-unit">
            <input
              id="alert-pct"
              class="seq-input-num"
              type="number"
              min="0.1"
              max="50"
              step="0.1"
              value={form.alertPct}
              onInput={(e) => setForm('alertPct', Number(e.currentTarget.value))}
            />
            <span>±%</span>
          </div>
        </div>
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">桌面系统通知</div>
            <div class="seq-row-desc">关闭后仅边框轻闪；集合竞价时段默认静默。</div>
          </div>
          {toggle(form.notifications, '桌面系统通知', () =>
            setForm('notifications', !form.notifications)
          )}
        </div>
      </div>

      {/* 2. 盘口即时异动 */}
      <div class="seq-inset-label">
        <span>盘口与指标异动</span>
      </div>
      <div class="seq-inset-group">
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">急速拉升 / 跳水</div>
            <div class="seq-row-desc">短线 1~2 分钟涨跌速超 ±1.5%。</div>
          </div>
          {toggle(form.anomalyAlerts?.rapidChange ?? true, '急速拉升 / 跳水', () =>
            setForm('anomalyAlerts', 'rapidChange', !(form.anomalyAlerts?.rapidChange ?? true))
          )}
        </div>
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">日内新高 / 新低</div>
          </div>
          {toggle(form.anomalyAlerts?.intradayExtremes ?? true, '日内新高 / 新低', () =>
            setForm(
              'anomalyAlerts',
              'intradayExtremes',
              !(form.anomalyAlerts?.intradayExtremes ?? true)
            )
          )}
        </div>
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">盘口扫盘 / 砸盘</div>
            <div class="seq-row-desc">短时爆量 3x 以上且有价格推升打压。</div>
          </div>
          {toggle(form.anomalyAlerts?.volumeBurst ?? true, '盘口扫盘 / 砸盘', () =>
            setForm('anomalyAlerts', 'volumeBurst', !(form.anomalyAlerts?.volumeBurst ?? true))
          )}
        </div>
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">涨跌停监控</div>
            <div class="seq-row-desc">逼近、封板、封单骤降、炸板与翘板。</div>
          </div>
          {toggle(form.anomalyAlerts?.limitBoard ?? true, '涨跌停监控', () =>
            setForm('anomalyAlerts', 'limitBoard', !(form.anomalyAlerts?.limitBoard ?? true))
          )}
        </div>
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">指数整数关口</div>
          </div>
          {toggle(form.anomalyAlerts?.indexMilestones ?? true, '指数整数关口', () =>
            setForm(
              'anomalyAlerts',
              'indexMilestones',
              !(form.anomalyAlerts?.indexMilestones ?? true)
            )
          )}
        </div>
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">分时 MACD 低位金叉 / 高位死叉</div>
            <div class="seq-row-desc">同向冷却 30 分钟。</div>
          </div>
          {toggle(
            form.anomalyAlerts?.intradayMacdCross ?? true,
            '分时 MACD 低位金叉 / 高位死叉',
            () =>
              setForm(
                'anomalyAlerts',
                'intradayMacdCross',
                !(form.anomalyAlerts?.intradayMacdCross ?? true)
              )
          )}
        </div>
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">
              KDJ 低位金叉 / 高位死叉
              <Show when={hasNewBadge('alerts')}>
                <span class="new-pill">新</span>
              </Show>
            </div>
            <div class="seq-row-desc">同根 K 线去重，排除指数与跌停封死。</div>
          </div>
          {toggle(form.anomalyAlerts?.kdjCross ?? true, 'KDJ 低位金叉 / 高位死叉', () =>
            setForm('anomalyAlerts', 'kdjCross', !(form.anomalyAlerts?.kdjCross ?? true))
          )}
        </div>
        <Show when={form.anomalyAlerts?.kdjCross ?? true}>
          <div class="seq-row stack-narrow" style={{ background: 'var(--seq-group-sub)' }}>
            <div class="kdj-period-row" style={{ 'margin-left': '0', 'margin-top': '0' }}>
              <For each={KDJ_PERIOD_OPTIONS}>
                {(opt) => {
                  const selected = () => activeKdjPeriods().includes(opt.id)
                  return (
                    <button
                      type="button"
                      class="kdj-period-pill"
                      classList={{ active: selected() }}
                      aria-pressed={selected()}
                      onClick={() => toggleKdjPeriod(opt.id)}
                    >
                      {opt.label}
                    </button>
                  )
                }}
              </For>
            </div>
            <div class="kdj-threshold-row" style={{ 'margin-left': '0', 'margin-top': '0' }}>
              <label class="kdj-threshold-item">
                <span>D ≤</span>
                <input
                  type="number"
                  class="kdj-threshold-input"
                  min="5"
                  max="50"
                  step="5"
                  value={form.anomalyAlerts?.kdjLowD ?? 30}
                  onInput={(e) => {
                    const v = Number(e.currentTarget.value)
                    if (Number.isFinite(v)) {
                      setForm('anomalyAlerts', 'kdjLowD', Math.min(50, Math.max(5, v)))
                    }
                  }}
                />
              </label>
              <label class="kdj-threshold-item">
                <span>D ≥</span>
                <input
                  type="number"
                  class="kdj-threshold-input"
                  min="50"
                  max="95"
                  step="5"
                  value={form.anomalyAlerts?.kdjHighD ?? 70}
                  onInput={(e) => {
                    const v = Number(e.currentTarget.value)
                    if (Number.isFinite(v)) {
                      setForm('anomalyAlerts', 'kdjHighD', Math.min(95, Math.max(50, v)))
                    }
                  }}
                />
              </label>
            </div>
          </div>
        </Show>
      </div>

      {/* 3. 走势判断引擎 */}
      <div class="seq-inset-label">
        <span>走势诊断</span>
      </div>
      <div class="seq-inset-group">
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">启用本地走势判断引擎</div>
          </div>
          {toggle(form.trendEngine, '启用本地走势判断引擎', () =>
            setForm('trendEngine', !form.trendEngine)
          )}
        </div>
      </div>
    </div>
  )
}
