//! Lazy on-demand data loaders for Mini layout (K-line, 5-day trend, disk history dates).
//!
//! Extracted from `Mini.tsx` to keep every layout file comfortably inside the
//! 300-line budget (AGENTS.md §11).

import { createEffect, createSignal, type Accessor } from 'solid-js'
import { fetchAvailableHistoryDates, fetchKLine, fetchMultiDayTrend } from '../tauri'
import type { KLineData, KlinePeriod, MultiDayTrend } from '../types'
import type { MiniMode } from './MiniBody'

const STORAGE_KEY_KLINE_PERIOD = 'kline_period'

function getSavedKlinePeriod(): KlinePeriod {
  try {
    const p = localStorage.getItem(STORAGE_KEY_KLINE_PERIOD) as KlinePeriod
    if (p && ['15m', '30m', '60m', '120m', 'day', 'week'].includes(p)) return p
  } catch {}
  return 'day'
}

export function useMiniDataLoaders(params: {
  quoteCode: Accessor<string | undefined>
  activeMode: Accessor<MiniMode>
  isDrilling: Accessor<boolean>
  onClearHistoryDrill: () => void
}) {
  const [klineCache, setKlineCache] = createSignal<Record<string, KLineData | null>>({})
  const [klineLoading, setKlineLoading] = createSignal(false)
  const [klinePeriod, setKlinePeriod] = createSignal<KlinePeriod>(getSavedKlinePeriod())
  const [multiTrendCache, setMultiTrendCache] = createSignal<Record<string, MultiDayTrend | null>>({})
  const [multiTrendLoading, setMultiTrendLoading] = createSignal(false)
  const [diskDatesCache, setDiskDatesCache] = createSignal<Record<string, string[]>>({})

  const selectPeriod = (p: KlinePeriod) => {
    params.onClearHistoryDrill()
    setKlinePeriod(p)
    try { localStorage.setItem(STORAGE_KEY_KLINE_PERIOD, p) } catch {}
  }

  const kline = () => {
    const c = params.quoteCode()
    const k = c ? `${c}:${klinePeriod()}` : undefined
    return (k ? klineCache()[k] : undefined) ?? undefined
  }

  const allDrillableDates = () => {
    const c = params.quoteCode()
    if (!c) return []
    const mem = multiTrendCache()[c]?.days.map((d) => d.date.replace(/-/g, '').slice(0, 8)) ?? []
    const disk = (diskDatesCache()[c] ?? []).map((d) => d.replace(/-/g, '').slice(0, 8))
    return Array.from(new Set([...mem, ...disk])).sort()
  }

  // Load disk archived dates on demand
  createEffect(() => {
    const code = params.quoteCode()
    const mode = params.activeMode()
    if ((mode === 'five_day' || mode === 'kline' || params.isDrilling()) && code && !(code in diskDatesCache())) {
      void fetchAvailableHistoryDates(code).then((dates) => {
        setDiskDatesCache((prev) => ({ ...prev, [code]: dates ?? [] }))
      })
    }
  })

  // Lazy-load 5-day trend data on demand
  createEffect(() => {
    const code = params.quoteCode()
    const mode = params.activeMode()
    if ((mode === 'five_day' || mode === 'kline') && code && !(code in multiTrendCache()) && !multiTrendLoading()) {
      setMultiTrendLoading(true)
      fetchMultiDayTrend(code)
        .then((data) => {
          setMultiTrendCache((prev) => ({ ...prev, [code]: data ?? null }))
        })
        .finally(() => setMultiTrendLoading(false))
    }
  })

  // Lazy-load candlestick data on demand
  createEffect(() => {
    const code = params.quoteCode()
    const mode = params.activeMode()
    const period = klinePeriod()
    const key = code ? `${code}:${period}` : ''
    if (mode === 'kline' && code && key && !(key in klineCache()) && !klineLoading()) {
      setKlineLoading(true)
      fetchKLine(code, period)
        .then((data) => {
          setKlineCache((prev) => ({ ...prev, [key]: data ?? null }))
        })
        .finally(() => setKlineLoading(false))
    }
  })

  return {
    kline,
    klinePeriod,
    selectPeriod,
    multiTrendCache,
    multiTrendLoading,
    allDrillableDates,
  }
}
