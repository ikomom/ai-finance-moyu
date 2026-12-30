import { For, Show, createSignal, onCleanup, onMount } from 'solid-js'
import { hasSubchart, type SubchartIndicator, type SubchartMode } from '../hooks/useSubchartMode'
import { useBackInterceptor } from '../services/backInterceptor'
import type { KlinePeriod } from '../types'
import './FooterControls.css'

export type ViewMode = 'trend' | 'five_day' | 'kline' | 'auction'

export const KLINE_PERIODS: { id: KlinePeriod; label: string }[] = [
  { id: '15m', label: '15分' },
  { id: '30m', label: '30分' },
  { id: '60m', label: '60分' },
  { id: '120m', label: '120分' },
  { id: 'day', label: '日K' },
  { id: 'week', label: '周K' },
]

export const TREND_DAY_OPTIONS: Array<{ days: 1 | 2 | 3 | 4 | 5; label: string }> = [
  { days: 1, label: '当日' },
  { days: 2, label: '2日' },
  { days: 3, label: '3日' },
  { days: 4, label: '4日' },
  { days: 5, label: '5日' },
]

export interface FooterControlsProps {
  subchartMode?: SubchartMode
  onToggleSubchart?: (indicator: SubchartIndicator) => void
  viewMode?: ViewMode
  onToggleView?: (mode: ViewMode) => void
  trendDays?: number
  onSelectTrendDays?: (days: 1 | 2 | 3 | 4 | 5) => void
  showSubchart?: boolean
  showAuction?: boolean
  klinePeriod?: KlinePeriod
  onSelectPeriod?: (period: KlinePeriod) => void
}

export const STORAGE_KEY_TREND_SUBMODE = 'trend_view_submode'
export const getSavedTrendSubmode = (): 'trend' | 'five_day' => {
  try {
    const val = localStorage.getItem(STORAGE_KEY_TREND_SUBMODE)
    if (val === 'five_day' || val === 'trend') return val
  } catch {}
  return 'trend'
}

/**
 * 迷你/看板通用的底栏副图与走势模式切换胶囊控制组 (分时 / 多周期K线).
 */
export function FooterControls(props: FooterControlsProps) {
  const [klinePopoverOpen, setKlinePopoverOpen] = createSignal(false)
  const [trendPopoverOpen, setTrendPopoverOpen] = createSignal(false)
  let klinePopoverRef: HTMLDivElement | undefined
  let klineArrowBtnRef: HTMLButtonElement | undefined
  let trendPopoverRef: HTMLDivElement | undefined
  let trendArrowBtnRef: HTMLButtonElement | undefined

  useBackInterceptor(
    () => klinePopoverOpen() || trendPopoverOpen(),
    () => {
      setKlinePopoverOpen(false)
      setTrendPopoverOpen(false)
    }
  )

  const showSubchart = () => props.showSubchart ?? true
  const currentPeriod = () => props.klinePeriod ?? 'day'
  const currentPeriodLabel = () =>
    KLINE_PERIODS.find((p) => p.id === currentPeriod())?.label ?? '日K'
  const multiDayCount = () => Math.max(2, Math.min(5, Math.round(props.trendDays ?? 5)))
  const currentTrendLabel = () => {
    if (props.viewMode === 'five_day') return `${multiDayCount()}日`
    if (props.viewMode === 'kline' && getSavedTrendSubmode() === 'five_day') return `${multiDayCount()}日`
    return '分时'
  }

  onMount(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node | null
      if (
        klinePopoverOpen() &&
        target &&
        !klinePopoverRef?.contains(target) &&
        !klineArrowBtnRef?.contains(target)
      ) {
        setKlinePopoverOpen(false)
      }
      if (
        trendPopoverOpen() &&
        target &&
        !trendPopoverRef?.contains(target) &&
        !trendArrowBtnRef?.contains(target)
      ) {
        setTrendPopoverOpen(false)
      }
    }
    window.addEventListener('pointerdown', handleOutsideClick)
    onCleanup(() => window.removeEventListener('pointerdown', handleOutsideClick))
  })

  return (
    <div class="mini-footer-actions">
      {/* 副图多选胶囊: 量 / MACD (支持单独、同时显示或全部隐藏) */}
      <Show when={showSubchart() && props.subchartMode !== undefined && props.onToggleSubchart}>
        <div class="mode-pill-group subchart-multi-group" role="group" aria-label="副图指标多选">
          <button
            type="button"
            class="mode-pill"
            classList={{ active: hasSubchart(props.subchartMode, 'vol') }}
            aria-pressed={hasSubchart(props.subchartMode, 'vol')}
            onClick={() => props.onToggleSubchart!('vol')}
            title="显示/隐藏成交量副图（可与 MACD 同时多选）"
          >
            量
          </button>
          <button
            type="button"
            class="mode-pill"
            classList={{ active: hasSubchart(props.subchartMode, 'macd') }}
            aria-pressed={hasSubchart(props.subchartMode, 'macd')}
            onClick={() => props.onToggleSubchart!('macd')}
            title="显示/隐藏 MACD 副图（可与成交量同时多选）"
          >
            MACD
          </button>
        </div>
      </Show>

      {/* 视图形态切换胶囊: 分时 / 周期K (分离式按钮) */}
      <Show when={props.viewMode && props.onToggleView}>
        <div class="mode-pill-group">
          {/* 分时 / 5日 分离式按钮 */}
          <div class="split-pill-container">
            <button
              type="button"
              class="mode-pill trend-main-pill"
              classList={{ active: props.viewMode === 'trend' || props.viewMode === 'five_day' || props.viewMode === 'auction' }}
              onClick={() => {
                setKlinePopoverOpen(false)
                setTrendPopoverOpen(false)
                if (props.viewMode === 'trend') {
                  try { localStorage.setItem(STORAGE_KEY_TREND_SUBMODE, 'five_day') } catch {}
                  props.onToggleView!('five_day')
                } else if (props.viewMode === 'five_day') {
                  try { localStorage.setItem(STORAGE_KEY_TREND_SUBMODE, 'trend') } catch {}
                  props.onToggleView!('trend')
                } else {
                  props.onToggleView!(getSavedTrendSubmode())
                }
              }}
              title={props.viewMode === 'five_day'
                ? `当前：${multiDayCount()}日分时走势 (图表区滚轮可调 1~5 日，点击切回当日)`
                : '当前：当日分时走势 (图表区向下滚轮可逐步叠加 2~5 日分时)'}
            >
              {currentTrendLabel()}
            </button>
            <button
              ref={trendArrowBtnRef}
              type="button"
              class="mode-pill trend-arrow-pill"
              classList={{ active: trendPopoverOpen() || props.viewMode === 'trend' || props.viewMode === 'five_day' }}
              onClick={(e) => {
                e.stopPropagation()
                setKlinePopoverOpen(false)
                setTrendPopoverOpen(!trendPopoverOpen())
              }}
              title="选择当日或 2~5 日分时"
            >
              ▾
            </button>

            {/* 上浮分时菜单 */}
            <Show when={trendPopoverOpen()}>
              <div ref={trendPopoverRef} class="kline-period-popover trend-period-popover" onClick={(e) => e.stopPropagation()}>
                <Show
                  when={props.onSelectTrendDays}
                  fallback={
                    <>
                      <button
                        type="button"
                        class="period-item"
                        classList={{ active: props.viewMode === 'trend' || props.viewMode === 'auction' }}
                        onClick={() => {
                          try { localStorage.setItem(STORAGE_KEY_TREND_SUBMODE, 'trend') } catch {}
                          props.onToggleView?.('trend')
                          setTrendPopoverOpen(false)
                        }}
                      >
                        当日
                      </button>
                      <button
                        type="button"
                        class="period-item"
                        classList={{ active: props.viewMode === 'five_day' }}
                        onClick={() => {
                          try { localStorage.setItem(STORAGE_KEY_TREND_SUBMODE, 'five_day') } catch {}
                          props.onToggleView?.('five_day')
                          setTrendPopoverOpen(false)
                        }}
                      >
                        5日
                      </button>
                    </>
                  }
                >
                  {(selectDays) => (
                    <For each={TREND_DAY_OPTIONS}>
                      {(opt) => (
                        <button
                          type="button"
                          class="period-item"
                          classList={{
                            active:
                              opt.days === 1
                                ? props.viewMode === 'trend' || props.viewMode === 'auction'
                                : props.viewMode === 'five_day' && multiDayCount() === opt.days,
                          }}
                          onClick={() => {
                            selectDays()(opt.days)
                            setTrendPopoverOpen(false)
                          }}
                        >
                          {opt.label}
                        </button>
                      )}
                    </For>
                  )}
                </Show>
              </div>
            </Show>
          </div>

          <div class="split-pill-container">
            <button
              type="button"
              class="mode-pill kline-main-pill"
              classList={{ active: props.viewMode === 'kline' }}
              onClick={() => {
                setKlinePopoverOpen(false)
                setTrendPopoverOpen(false)
                props.onToggleView!('kline')
              }}
              title={`${currentPeriodLabel()}线及均线系统`}
            >
              {currentPeriodLabel()}
            </button>
            <button
              ref={klineArrowBtnRef}
              type="button"
              class="mode-pill kline-arrow-pill"
              classList={{ active: klinePopoverOpen() || props.viewMode === 'kline' }}
              onClick={(e) => {
                e.stopPropagation()
                setTrendPopoverOpen(false)
                setKlinePopoverOpen(!klinePopoverOpen())
              }}
              title="选择K线周期 (15分/30分/60分/120分/日K/周K)"
            >
              ▾
            </button>

            {/* 上浮K线周期菜单 */}
            <Show when={klinePopoverOpen()}>
              <div ref={klinePopoverRef} class="kline-period-popover" onClick={(e) => e.stopPropagation()}>
                <For each={KLINE_PERIODS}>
                  {(p) => (
                    <button
                      type="button"
                      class="period-item"
                      classList={{ active: currentPeriod() === p.id }}
                      onClick={() => {
                        props.onSelectPeriod?.(p.id)
                        props.onToggleView?.('kline')
                        setKlinePopoverOpen(false)
                      }}
                    >
                      {p.label}
                    </button>
                  )}
                </For>
              </div>
            </Show>
          </div>
        </div>
      </Show>
    </div>
  )
}
