//! Header right-side extra badges for MiniBody (PnL / quick trade / preview promote).
//!
//! Extracted from `MiniBody.tsx` to keep layout components comfortably under
//! the 300-line redline (AGENTS.md §11).

import { Show } from 'solid-js'
import { emit } from '@tauri-apps/api/event'
import { fmtMoney, fmtPct, profitPct, trendClass } from '../../types'

export interface MiniExtraInfoProps {
  code: string
  price: number
  cost: number | null
  shares: number | null
  pnl: number | null
  clearedPnl: number | null
  enablePortfolio: boolean
  isIndex: boolean
  isPreview: boolean
  onAddPreviewToWatchlist?: () => void
}

export function MiniExtraInfo(props: MiniExtraInfoProps) {
  return (
    <div class="mini-pnl-group">
      <Show when={props.isPreview}>
        <span class="mini-preview-badge" title="临时预览标的，未加入自选">预览</span>
        <Show when={props.onAddPreviewToWatchlist}>
          <button
            type="button"
            class="mini-add-watch-btn"
            title="将当前预览标的加入自选池"
            onClick={(e) => {
              e.stopPropagation()
              props.onAddPreviewToWatchlist?.()
            }}
          >
            ＋ 加自选
          </button>
        </Show>
      </Show>
      <Show when={!props.isPreview && props.cost != null}>
        {(_) => {
          const c = props.cost!
          const pct = profitPct(props.price, c)
          return pct !== null ? (
            <span class={`profit-badge ${trendClass(pct)}`}>浮盈 {fmtPct(pct)}</span>
          ) : (
            <span class="profit-badge flat" title="保本价/摊薄成本">成本 ¥{c.toFixed(2)}</span>
          )
        }}
      </Show>
      <Show when={!props.isPreview && props.pnl !== null}>
        <span class={`profit-badge ${trendClass(props.pnl!)}`}>{fmtMoney(props.pnl!)}</span>
      </Show>
      <Show when={!props.isPreview && props.clearedPnl !== null && props.shares == null}>
        <span class={`profit-badge ${trendClass(props.clearedPnl!)}`}>已结 {fmtMoney(props.clearedPnl!)}</span>
      </Show>
      <Show when={props.enablePortfolio && !props.isIndex}>
        <button
          type="button"
          class="mini-trade-badge-btn"
          title="模拟投资 / 快速买卖"
          onClick={(e) => {
            e.stopPropagation()
            void emit('trigger-open-trade', { code: props.code })
          }}
        >
          买卖
        </button>
      </Show>
    </div>
  )
}
