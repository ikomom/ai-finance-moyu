import { Show } from 'solid-js'
import type { StockIndicatorMode, WatchItem } from '../../types'
import { resolveExpmaColors, resolveMaColors } from '../../utils/maPalette'
import { MaListEditor } from '../settings/MaListEditor'

export interface WatchIndicatorSectionProps {
  item: WatchItem
  onUpdate: (patch: Partial<WatchItem>) => void
  onToast?: (msg: string, kind?: '' | 'ok' | 'bad') => void
}

export function WatchIndicatorSection(props: WatchIndicatorSectionProps) {
  return (
    <div class="drawer-section">
      <div class="drawer-section-title">指标策略覆盖 (MA均线与MACD)</div>
      <div class="drawer-row">
        <label class="drawer-label">策略档位：</label>
        <select
          class="indicator-select"
          value={props.item.indicatorMode ?? 'inherit'}
          onChange={(e) => {
            const val = e.currentTarget.value as StockIndicatorMode
            props.onUpdate({ indicatorMode: val === 'inherit' ? null : val })
          }}
        >
          <option value="inherit">跟随全局设置 (默认)</option>
          <option value="ultra_short">极速超短 (MA 3/5/10 · EXP 5/20 · MACD 6/13/5)</option>
          <option value="classic">经典短线 (MA 5/10/20 · EXP 12/50 · MACD 12/26/9)</option>
          <option value="swing">中线波段 (MA 10/30/60 · EXP 12/60 · MACD 19/39/9)</option>
          <option value="custom">自定义参数</option>
        </select>
      </div>

      <Show when={props.item.indicatorMode === 'custom'}>
        <div class="custom-indicator-inputs">
          <div class="quick-fill-row" style="margin-bottom: 6px;">
            <span class="quick-fill-label">快捷填入档位：</span>
            <button
              type="button"
              class="quick-fill-chip"
              onClick={() => {
                props.onUpdate({
                  customMa: [3, 5, 10],
                  customExpma: [5, 20],
                  customMacd: [6, 13, 5],
                })
                props.onToast?.('已填入「极速超短」参数', 'ok')
              }}
            >
              ⚡ 极速超短 (3/5/10 · EXP 5/20 · 6/13/5)
            </button>
            <button
              type="button"
              class="quick-fill-chip"
              onClick={() => {
                props.onUpdate({
                  customMa: [5, 10, 20],
                  customExpma: [12, 50],
                  customMacd: [12, 26, 9],
                })
                props.onToast?.('已填入「经典短线」参数', 'ok')
              }}
            >
              🎯 经典短线 (5/10/20 · EXP 12/50 · 12/26/9)
            </button>
            <button
              type="button"
              class="quick-fill-chip"
              onClick={() => {
                props.onUpdate({
                  customMa: [10, 30, 60],
                  customExpma: [12, 60],
                  customMacd: [19, 39, 9],
                })
                props.onToast?.('已填入「中线波段」参数', 'ok')
              }}
            >
              🌊 中线波段 (10/30/60 · EXP 12/60 · 19/39/9)
            </button>
            <button
              type="button"
              class="quick-fill-chip"
              onClick={() => {
                props.onUpdate({
                  customMa: [5, 10, 20, 60, 120],
                  customMaColors: resolveMaColors(5, props.item.customMaColors),
                })
                props.onToast?.('已填入「经典五线 (5/10/20/60/120)」MA 均线', 'ok')
              }}
            >
              📈 经典五线MA (5/10/20/60/120)
            </button>
            <button
              type="button"
              class="quick-fill-chip"
              onClick={() => {
                props.onUpdate({
                  customExpma: [5, 10, 20, 60],
                  customExpmaColors: resolveExpmaColors(4, props.item.customExpmaColors),
                })
                props.onToast?.('已填入「四线 EXPMA (5/10/20/60)」', 'ok')
              }}
            >
              ✨ 四线EXP (5/10/20/60)
            </button>
          </div>
          <MaListEditor
            kind="ma"
            periods={props.item.customMa?.length ? props.item.customMa : [5, 10, 20]}
            colors={props.item.customMaColors}
            onChange={(nextPeriods, nextColors) => {
              props.onUpdate({ customMa: nextPeriods, customMaColors: nextColors })
            }}
          />
          <MaListEditor
            kind="expma"
            periods={props.item.customExpma?.length ? props.item.customExpma : [12, 50]}
            colors={props.item.customExpmaColors}
            onChange={(nextPeriods, nextColors) => {
              props.onUpdate({ customExpma: nextPeriods, customExpmaColors: nextColors })
            }}
          />
          <div class="custom-group">
            <span class="custom-title">MACD (快/慢/信号):</span>
            <input
              type="number"
              min="1"
              max="250"
              value={props.item.customMacd?.[0] ?? 12}
              onInput={(e) => {
                const v = Math.max(1, Math.min(250, Number(e.currentTarget.value) || 12))
                const macd = props.item.customMacd ? [...props.item.customMacd] : [12, 26, 9]
                macd[0] = v
                props.onUpdate({ customMacd: macd as [number, number, number] })
              }}
            />
            <input
              type="number"
              min="1"
              max="250"
              value={props.item.customMacd?.[1] ?? 26}
              onInput={(e) => {
                const v = Math.max(1, Math.min(250, Number(e.currentTarget.value) || 26))
                const macd = props.item.customMacd ? [...props.item.customMacd] : [12, 26, 9]
                macd[1] = v
                props.onUpdate({ customMacd: macd as [number, number, number] })
              }}
            />
            <input
              type="number"
              min="1"
              max="250"
              value={props.item.customMacd?.[2] ?? 9}
              onInput={(e) => {
                const v = Math.max(1, Math.min(250, Number(e.currentTarget.value) || 9))
                const macd = props.item.customMacd ? [...props.item.customMacd] : [12, 26, 9]
                macd[2] = v
                props.onUpdate({ customMacd: macd as [number, number, number] })
              }}
            />
          </div>
        </div>
      </Show>
    </div>
  )
}
