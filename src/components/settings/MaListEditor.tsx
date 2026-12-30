//! Reusable dynamic MA / EXPMA list editor (1..8 lines, editable period & per-line color).
//!
//! Used by both global Settings (`IndicatorConfigCard`) and per-stock overrides
//! (`WatchIndicatorSection`). Theme-aware across dark & light modes (AGENTS.md §15).

import { For, Show } from 'solid-js'
import {
  COMMON_EXPMA_PERIODS,
  COMMON_MA_PERIODS,
  DEFAULT_EXPMA_COLORS,
  DEFAULT_MA_COLORS,
  MAX_MA_COUNT,
  MIN_MA_COUNT,
  nextSuggestedPeriod,
  resolveMaColors,
} from '../../utils/maPalette'
import './MaListEditor.css'

export interface MaListEditorProps {
  /** 'ma' (default) or 'expma'. Controls default periods, palette, prefix and labels. */
  kind?: 'ma' | 'expma'
  periods: number[]
  colors?: string[] | null
  onChange: (nextPeriods: number[], nextColors: string[]) => void
}

export function MaListEditor(props: MaListEditorProps) {
  const isExpma = () => props.kind === 'expma'
  const palette = () => (isExpma() ? DEFAULT_EXPMA_COLORS : DEFAULT_MA_COLORS)
  const fallbackPeriods = () => (isExpma() ? [12, 50] : [5, 10, 20])
  const suggestions = () => (isExpma() ? COMMON_EXPMA_PERIODS : COMMON_MA_PERIODS)
  const prefix = () => (isExpma() ? 'EXP' : 'MA')
  const unitName = () => (isExpma() ? 'EXPMA' : '均线')

  const safePeriods = () =>
    props.periods.length > 0 ? props.periods.slice(0, MAX_MA_COUNT) : fallbackPeriods()
  const safeColors = () => resolveMaColors(safePeriods().length, props.colors, palette())

  const handlePeriodInput = (idx: number, raw: string) => {
    const parsed = Math.round(Number(raw))
    if (!Number.isFinite(parsed) || parsed < 1) return
    const clamped = Math.max(1, Math.min(250, parsed))
    const nextPeriods = [...safePeriods()]
    nextPeriods[idx] = clamped
    props.onChange(nextPeriods, [...safeColors()])
  }

  const handleColorInput = (idx: number, hex: string) => {
    const nextColors = [...safeColors()]
    nextColors[idx] = hex.toLowerCase()
    props.onChange([...safePeriods()], nextColors)
  }

  const handleAddLine = () => {
    const cur = safePeriods()
    if (cur.length >= MAX_MA_COUNT) return
    const nextPeriod = nextSuggestedPeriod(cur, suggestions())
    const pal = palette()
    const nextColor = pal[cur.length % pal.length]
    props.onChange([...cur, nextPeriod], [...safeColors(), nextColor])
  }

  const handleRemoveLine = (idx: number) => {
    const cur = safePeriods()
    if (cur.length <= MIN_MA_COUNT) return
    const nextPeriods = cur.filter((_, i) => i !== idx)
    const nextColors = safeColors().filter((_, i) => i !== idx)
    props.onChange(nextPeriods, nextColors)
  }

  const handleResetColors = () => {
    const cur = safePeriods()
    props.onChange([...cur], resolveMaColors(cur.length, null, palette()))
  }

  const hasCustomColor = () => {
    const cur = safeColors()
    const pal = palette()
    return cur.some((c, i) => c.toLowerCase() !== pal[i % pal.length])
  }

  return (
    <div class="ma-list-editor">
      <div class="ma-list-header">
        <span class="custom-title">
          {isExpma() ? 'EXPMA 指数均线' : 'MA 均线'}（{safePeriods().length}/{MAX_MA_COUNT} 条，可调周期与颜色）:
        </span>
        <div class="ma-list-actions">
          <Show when={hasCustomColor()}>
            <button
              type="button"
              class="ma-action-btn subtle"
              title={`将所有${unitName()}颜色恢复为默认配色`}
              onClick={handleResetColors}
            >
              恢复默认色
            </button>
          </Show>
          <button
            type="button"
            class="ma-action-btn primary"
            disabled={safePeriods().length >= MAX_MA_COUNT}
            title={safePeriods().length >= MAX_MA_COUNT ? `最多支持 ${MAX_MA_COUNT} 条${unitName()}` : `新增一条自定义${unitName()}`}
            onClick={handleAddLine}
          >
            ＋ 添加{unitName()}
          </button>
        </div>
      </div>

      <div class="ma-chips-grid">
        <For each={safePeriods()}>
          {(period, i) => {
            const color = () => safeColors()[i()]
            return (
              <div class="ma-chip-item">
                <label class="ma-color-swatch" title={`点击修改 ${prefix()}${period} 线条颜色`}>
                  <span class="ma-color-dot" style={{ background: color() }} />
                  <input
                    type="color"
                    class="ma-color-input"
                    aria-label={`${prefix()}${period}颜色`}
                    value={color()}
                    onInput={(e) => handleColorInput(i(), e.currentTarget.value)}
                  />
                </label>
                <span class="ma-chip-prefix">{prefix()}</span>
                <input
                  type="number"
                  class="ma-period-input"
                  min="1"
                  max="250"
                  aria-label={`第${i() + 1}条${unitName()}周期`}
                  value={period}
                  onInput={(e) => handlePeriodInput(i(), e.currentTarget.value)}
                />
                <Show when={safePeriods().length > MIN_MA_COUNT}>
                  <button
                    type="button"
                    class="ma-chip-remove"
                    title={`删除 ${prefix()}${period}`}
                    aria-label={`删除第${i() + 1}条${unitName()}`}
                    onClick={() => handleRemoveLine(i())}
                  >
                    ×
                  </button>
                </Show>
              </div>
            )
          }}
        </For>
      </div>
    </div>
  )
}
