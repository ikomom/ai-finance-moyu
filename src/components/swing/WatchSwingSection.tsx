import { createSignal, Show } from 'solid-js'
import { invoke } from '@tauri-apps/api/core'
import './WatchSwingSection.css'
import type { WatchItem } from '../../types'
import type { SettlementOverride, SizingMode, SwingConfig, SwingMode } from '../../types/swing'
import { defaultSwingConfig, settlementBadgeText } from './swingHelpers'

export interface WatchSwingSectionProps {
  item: WatchItem
  onUpdate: (patch: Partial<WatchItem>) => void
  onToast?: (msg: string, kind?: '' | 'ok' | 'bad') => void
}

const MODES: Array<{ value: SwingMode; label: string }> = [
  { value: 'off', label: '关' },
  { value: 'swing', label: '波段' },
  { value: 'intraday_t', label: '做T' },
  { value: 'both', label: '波段+做T' },
]

export function WatchSwingSection(props: WatchSwingSectionProps) {
  const [moreOpen, setMoreOpen] = createSignal(false)
  const cfg = (): SwingConfig => ({ ...defaultSwingConfig(), ...(props.item.swing ?? {}) })

  const updateSwing = (patch: Partial<SwingConfig>) => {
    const next = { ...cfg(), ...patch }
    props.onUpdate({ swing: next })
    if (patch.autoTrade === true) {
      void invoke('ensure_swing_broker').catch((e) => {
        console.error('ensure_swing_broker failed:', e)
      })
      props.onToast?.('已开启自动模拟跟单（独立账户「自动跟单」）', 'ok')
    }
  }

  const cycleSettlement = () => {
    const order: SettlementOverride[] = ['auto', 't0', 't1']
    const idx = order.indexOf(cfg().settlement)
    const next = order[(idx + 1) % order.length]
    updateSwing({ settlement: next })
  }

  return (
    <div class="watch-swing-box">
      <div class="watch-swing-head">
        <span class="watch-swing-title">波段与做 T</span>
        <button
          type="button"
          class="swing-t-pill"
          title="点击切换交收制度（默认按代码自动识别）"
          onClick={cycleSettlement}
        >
          {settlementBadgeText(props.item.code, cfg().settlement)}
        </button>
      </div>

      <div class="watch-swing-row">
        <div>
          <div class="watch-swing-label">1. 买卖提醒</div>
          <div class="watch-swing-hint">大盘/期货 → 板块 → 个股 120m/60m 与历史位置</div>
        </div>
        <div class="swing-seg">
          {MODES.map((m) => (
            <button
              type="button"
              class={cfg().mode === m.value ? 'active' : ''}
              onClick={() => updateSwing({ mode: m.value })}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div class="watch-swing-row">
        <div>
          <div class="watch-swing-label">2. 自动模拟跟单</div>
          <div class="watch-swing-hint">出强信号自动记入独立账户「自动跟单」，对比躺平收益</div>
        </div>
        <div class="swing-seg">
          <button
            type="button"
            class={!cfg().autoTrade ? 'active' : ''}
            onClick={() => updateSwing({ autoTrade: false })}
          >
            关
          </button>
          <button
            type="button"
            class={cfg().autoTrade ? 'active' : ''}
            onClick={() => updateSwing({ autoTrade: true })}
          >
            开
          </button>
        </div>
      </div>

      <button
        type="button"
        class="swing-more-btn"
        onClick={() => setMoreOpen((v) => !v)}
      >
        {moreOpen() ? '收起更多设置 ▴' : '更多设置（默认不用改） ▾'}
      </button>

      <Show when={moreOpen()}>
        <div class="swing-more-panel">
          <div class="watch-swing-row">
            <div>
              <div class="watch-swing-label">每次买卖份数</div>
              <div class="watch-swing-hint">技术定方向；选 Jev 时在 20%~100% 五档调轻重</div>
            </div>
            <select
              value={cfg().sizingMode}
              onChange={(e) =>
                updateSwing({ sizingMode: e.currentTarget.value as SizingMode })
              }
            >
              <option value="jev_dynamic">由 Jev 按 5 档建议（20%~100%）</option>
              <option value="fixed_three_batch">固定 3 批建仓（30%/30%/40%）</option>
            </select>
          </div>

          <div class="watch-swing-row">
            <div>
              <div class="watch-swing-label">单票最高投入（元）</div>
              <div class="watch-swing-hint">这只票的总持仓上限，不是一次买满；按 100 股取整</div>
            </div>
            <input
              type="number"
              min="5000"
              step="5000"
              value={cfg().maxBudget}
              onInput={(e) => {
                const v = Number(e.currentTarget.value)
                if (Number.isFinite(v) && v >= 1000) updateSwing({ maxBudget: v })
              }}
            />
          </div>

          <div class="watch-swing-row">
            <div>
              <div class="watch-swing-label">Windows 系统桌面弹窗</div>
              <div class="watch-swing-hint">出买卖点必弹窗（没开自动跟单或未下单也提醒）</div>
            </div>
            <select
              value={cfg().winNotify ? 'on' : 'off'}
              onChange={(e) =>
                updateSwing({ winNotify: e.currentTarget.value === 'on' })
              }
            >
              <option value="on">开启（出信号必弹）</option>
              <option value="off">仅挂件微标不弹窗</option>
            </select>
          </div>

          <div class="watch-swing-row">
            <div>
              <div class="watch-swing-label">波段硬止损线</div>
              <div class="watch-swing-hint">亏损达此幅度强制提醒/平仓，防拖成股东</div>
            </div>
            <select
              value={String(cfg().stopLossPct)}
              onChange={(e) =>
                updateSwing({ stopLossPct: Number(e.currentTarget.value) })
              }
            >
              <option value="5">-5%</option>
              <option value="6">-6%（默认）</option>
              <option value="8">-8%</option>
              <option value="0">仅提醒不自动止损</option>
            </select>
          </div>
        </div>
      </Show>
    </div>
  )
}
