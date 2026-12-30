//! Multi-day intraday trend wheel-zoom state and pure slicing helpers.
//!
//! Extracted from `Mini.tsx` so layout files stay inside the 300-line budget
//! (AGENTS.md §11). Supports progressive 1..5 trading-day left-to-right
//! intraday stacking via mouse wheel (down = expand days, up = collapse to today).

import { createSignal, type Accessor } from 'solid-js'
import { getSavedTrendSubmode, STORAGE_KEY_TREND_SUBMODE } from '../components/FooterControls'
import type { DayTrend, KlinePeriod, MiniWheelMode, MultiDayTrend, Trend } from '../types'
import type { MiniMode } from './MiniBody'

export const MIN_TREND_DAYS = 1
export const MAX_TREND_DAYS = 5
export type TrendDayCount = 1 | 2 | 3 | 4 | 5

const DEFAULT_WHEEL_THROTTLE_MS = 120

export function normalizeTrendDate(date: string): string {
  return date.replace(/-/g, '').slice(0, 8)
}

export function clampTrendDays(days: number, maxDays: number = MAX_TREND_DAYS): TrendDayCount {
  const upper = Math.min(MAX_TREND_DAYS, Math.max(MIN_TREND_DAYS, Math.floor(maxDays)))
  const clamped = Math.min(upper, Math.max(MIN_TREND_DAYS, Math.round(days)))
  return clamped as TrendDayCount
}

export function stepTrendDays(
  current: TrendDayCount,
  deltaY: number,
  maxDays: number = MAX_TREND_DAYS
): TrendDayCount {
  if (deltaY > 0) return clampTrendDays(current + 1, maxDays)
  if (deltaY < 0) return clampTrendDays(current - 1, maxDays)
  return current
}

/**
 * Merge live today's intraday points (when fresher) and slice the trailing
 * `dayCount` trading days in chronological left-to-right order.
 */
export function sliceMultiDayTrend(
  multiTrend: MultiDayTrend | null | undefined,
  dayCount: number,
  liveTrend?: Trend | null
): MultiDayTrend | undefined {
  if (!multiTrend || multiTrend.days.length === 0) return undefined

  const merged: DayTrend[] = [...multiTrend.days].sort((a, b) =>
    normalizeTrendDate(a.date).localeCompare(normalizeTrendDate(b.date))
  )

  if (liveTrend && liveTrend.points.length > 0 && liveTrend.date) {
    const liveKey = normalizeTrendDate(liveTrend.date)
    const last = merged[merged.length - 1]
    const lastKey = normalizeTrendDate(last.date)

    if (liveKey === lastKey && liveTrend.points.length >= last.points.length) {
      merged[merged.length - 1] = {
        date: last.date,
        preClose: liveTrend.preClose > 0 ? liveTrend.preClose : last.preClose,
        points: liveTrend.points,
      }
    } else if (liveKey > lastKey) {
      merged.push({
        date: liveKey,
        preClose: liveTrend.preClose,
        points: liveTrend.points,
      })
    }
  }

  const count = clampTrendDays(dayCount, merged.length)
  return {
    code: multiTrend.code,
    days: merged.slice(-count),
  }
}

function persistTrendSubmode(submode: 'trend' | 'five_day'): void {
  try {
    localStorage.setItem(STORAGE_KEY_TREND_SUBMODE, submode)
  } catch {}
}

export interface UseMultiDayZoomParams {
  activeMode: Accessor<MiniMode>
  setManualMode: (mode: MiniMode) => void
  isDrilling: Accessor<boolean>
  availableDays: Accessor<number>
  onClearHover: () => void
  throttleMs?: number
  wheelMode?: Accessor<MiniWheelMode>
  klinePeriod?: Accessor<KlinePeriod>
  onSelectPeriod?: (p: KlinePeriod) => void
  onStepStock?: (delta: 1 | -1) => void
}

export function useMultiDayZoom(params: UseMultiDayZoomParams) {
  const initialDays: TrendDayCount = getSavedTrendSubmode() === 'five_day' ? MAX_TREND_DAYS : MIN_TREND_DAYS
  const [trendDays, setTrendDays] = createSignal<TrendDayCount>(initialDays)
  let lastWheelAt = 0

  const selectTrendDays = (days: TrendDayCount) => {
    const clamped = clampTrendDays(days)
    setTrendDays(clamped)
    params.onClearHover()
    if (clamped === MIN_TREND_DAYS) {
      persistTrendSubmode('trend')
      params.setManualMode('trend')
    } else {
      persistTrendSubmode('five_day')
      params.setManualMode('five_day')
    }
  }

  const selectMode = (mode: MiniMode) => {
    if (mode === 'trend') {
      selectTrendDays(MIN_TREND_DAYS)
    } else if (mode === 'five_day') {
      const target = params.activeMode() === 'kline' && trendDays() >= 2 ? trendDays() : MAX_TREND_DAYS
      selectTrendDays(target)
    } else {
      params.setManualMode(mode)
    }
  }

  const syncFromOverride = (mode: MiniMode) => {
    if (mode === 'trend') {
      setTrendDays(MIN_TREND_DAYS)
    } else if (mode === 'five_day') {
      setTrendDays((prev) => (prev >= 2 ? prev : MAX_TREND_DAYS))
    }
  }

  const handleChartWheel = (e: WheelEvent) => {
    // Yield to history drill-down navigation
    if (params.isDrilling()) return

    const mode: MiniWheelMode = params.wheelMode?.() ?? 'multiday'
    if (mode === 'off') return

    if (mode === 'multiday' && params.activeMode() === 'kline') return

    e.preventDefault()
    e.stopPropagation()

    const now = Date.now()
    const throttle = params.throttleMs ?? DEFAULT_WHEEL_THROTTLE_MS
    if (now - lastWheelAt < throttle) return

    if (mode === 'switch_stock') {
      if (e.deltaY === 0) return
      lastWheelAt = now
      params.onClearHover()
      params.onStepStock?.(e.deltaY > 0 ? 1 : -1)
      return
    }

    if (mode === 'trend_kline') {
      lastWheelAt = now
      params.onClearHover()
      if (params.activeMode() === 'kline') {
        selectTrendDays(MIN_TREND_DAYS)
      } else {
        params.onSelectPeriod?.('day')
        params.setManualMode('kline')
      }
      return
    }

    if (mode === 'cycle') {
      const stages = ['trend', 'five_day', 'kline:day', 'kline:week'] as const
      const curKey =
        params.activeMode() === 'kline'
          ? params.klinePeriod?.() === 'week'
            ? 'kline:week'
            : 'kline:day'
          : params.activeMode() === 'five_day'
            ? 'five_day'
            : 'trend'
      const curIdx = stages.indexOf(curKey)
      const nextIdx =
        e.deltaY > 0
          ? Math.min(stages.length - 1, curIdx + 1)
          : e.deltaY < 0
            ? Math.max(0, curIdx - 1)
            : curIdx
      if (nextIdx === curIdx) return
      lastWheelAt = now
      const target = stages[nextIdx]
      if (target === 'trend') {
        selectTrendDays(MIN_TREND_DAYS)
      } else if (target === 'five_day') {
        selectTrendDays(MAX_TREND_DAYS)
      } else if (target === 'kline:day') {
        params.onClearHover()
        params.onSelectPeriod?.('day')
        params.setManualMode('kline')
      } else {
        params.onClearHover()
        params.onSelectPeriod?.('week')
        params.setManualMode('kline')
      }
      return
    }

    const current: TrendDayCount = params.activeMode() === 'five_day' ? trendDays() : MIN_TREND_DAYS
    const maxDays = Math.min(MAX_TREND_DAYS, Math.max(MIN_TREND_DAYS, params.availableDays()))
    const next = stepTrendDays(current, e.deltaY, maxDays)
    if (next === current) return

    lastWheelAt = now
    selectTrendDays(next)
  }

  return {
    trendDays,
    selectTrendDays,
    selectMode,
    syncFromOverride,
    handleChartWheel,
  }
}
