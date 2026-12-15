import { Show } from 'solid-js'
import { invoke } from '@tauri-apps/api/core'
import { showToast, snapshot } from '../../store'
import type { WatchItem } from '../../types'
import { WatchSwingSection } from './WatchSwingSection'
import './StrategyModal.css'

export interface StrategyModalProps {
  code: string
  onClose: () => void
}

export function StrategyModal(props: StrategyModalProps) {
  const s = () => snapshot()
  const quote = () => s()?.quotes.find((q) => q.code === props.code)
  const watchItem = () => s()?.config.watchlist.find((w) => w.code === props.code)

  const handleUpdate = (patch: Partial<WatchItem>) => {
    const snap = s()
    if (!snap) return
    const updatedWatchlist = snap.config.watchlist.map((item) =>
      item.code === props.code ? { ...item, ...patch } : item
    )
    const newCfg = { ...snap.config, watchlist: updatedWatchlist }
    void invoke('save_config', { cfg: newCfg }).catch((e) => {
      console.error(e)
      showToast(`保存策略设置失败: ${e}`)
    })
  }

  return (
    <div class="strategy-modal-backdrop" onClick={() => props.onClose()}>
      <div class="strategy-modal" onClick={(e) => e.stopPropagation()}>
        <div class="strategy-modal-head">
          <div>
            <span class="strategy-modal-title">
              🎯 策略设置 · {quote()?.name ?? props.code}
            </span>
            <span class="strategy-modal-code">{props.code}</span>
          </div>
          <button type="button" class="strategy-modal-close" onClick={() => props.onClose()}>
            ✕
          </button>
        </div>

        <div class="strategy-family-tabs">
          <button type="button" class="strategy-family-btn active">
            波段 / 做 T
          </button>
          <button
            type="button"
            class="strategy-family-btn disabled"
            disabled
            title="与波段逻辑互斥，后续将接入情绪龙头打板策略"
          >
            打板策略（即将支持）
          </button>
        </div>

        <Show
          when={watchItem()}
          fallback={<div class="strategy-modal-empty">未在自选列表中找到该标的</div>}
        >
          {(item) => (
            <WatchSwingSection
              item={item()}
              onUpdate={handleUpdate}
              onToast={(msg) => showToast(msg)}
            />
          )}
        </Show>

        <div class="strategy-modal-foot">
          <button type="button" class="strategy-modal-done" onClick={() => props.onClose()}>
            完成
          </button>
        </div>
      </div>
    </div>
  )
}
