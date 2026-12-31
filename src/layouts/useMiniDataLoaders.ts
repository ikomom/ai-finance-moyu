//! Lazy on-demand data loaders for Mini layout (K-line, 5-day trend, disk history dates).
//!
//! Extracted from `Mini.tsx` to keep every layout file comfortably inside the
//! 300-line budget (AGENTS.md §11).

import { createEffect, createSignal, onCleanup, type Accessor } from 'solid-js'
import { fetchAvailableHistoryDates, fetchKLine, fetchMultiDayTrend } from '../tauri'
import type { KLineData, KlinePeriod, MultiDayTrend } from '../types'
import type { MiniMode } from './MiniBody'

const STORAGE_KEY_KLINE_PERIOD = 'kline_period'
const LOADER_DEBOUNCE_MS = 80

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
  const [klinePeriod, setKlinePeriod] = createSignal<KlinePeriod>(getSavedKlinePeriod())
  const [multiTrendCache, setMultiTrendCache] = createSignal<Record<string, MultiDayTrend | null>>({})
  const [loadingMultiCodes, setLoadingMultiCodes] = createSignal<Record<string, boolean>>({})
  const [diskDatesCache, setDiskDatesCache] = createSignal<Record<string, string[]>>({})
  const inFlightKline = new Set<string>()
  const inFlightMulti = new Set<string>()
  const inFlightDates = new Set<string>()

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

  const multiTrendLoading = () => {
    const c = params.quoteCode()
    return c ? Boolean(loadingMultiCodes()[c]) : false
  }

  const allDrillableDates = () => {
    const c = params.quoteCode()
    if (!c) return []
    const mem = multiTrendCache()[c]?.days.map((d) => d.date.replace(/-/g, '').slice(0, 8)) ?? []
    const disk = (diskDatesCache()[c] ?? []).map((d) => d.replace(/-/g, '').slice(0, 8))
    return Array.from(new Set([...mem, ...disk])).sort()
  }

  // Load disk archived dates on demand (debounced + per-code dedup)
  createEffect(() => {
    const code = params.quoteCode()
    const mode = params.activeMode()
    const drilling = params.isDrilling()
    if (!((mode === 'five_day' || mode === 'kline' || drilling) && code)) return
    if (code in diskDatesCache() || inFlightDates.has(code)) return
    const timer = setTimeout(() => {
      if (code in diskDatesCache() || inFlightDates.has(code)) return
      inFlightDates.add(code)
      void fetchAvailableHistoryDates(code)
        .then((dates) => {
          setDiskDatesCache((prev) => ({ ...prev, [code]: dates ?? [] }))
        })
        .finally(() => inFlightDates.delete(code))
    }, LOADER_DEBOUNCE_MS)
    onCleanup(() => clearTimeout(timer))
  })

  // Lazy-load 5-day trend data on demand (debounced + per-code dedup)
  createEffect(() => {
    const code = params.quoteCode()
    const mode = params.activeMode()
    if (!((mode === 'five_day' || mode === 'kline') && code)) return
    if (code in multiTrendCache() || inFlightMulti.has(code)) return
    const timer = setTimeout(() => {
      if (code in multiTrendCache() || inFlightMulti.has(code)) return
      inFlightMulti.add(code)
      setLoadingMultiCodes((prev) => ({ ...prev, [code]: true }))
      fetchMultiDayTrend(code)
        .then((data) => {
          setMultiTrendCache((prev) => ({ ...prev, [code]: data ?? null }))
        })
        .finally(() => {
          inFlightMulti.delete(code)
          setLoadingMultiCodes((prev) => {
            const next = { ...prev }
            delete next[code]
            return next
          })
        })
    }, LOADER_DEBOUNCE_MS)
    onCleanup(() => clearTimeout(timer))
  })

  // Lazy-load candlestick data on demand (debounced + per-key dedup)
  createEffect(() => {
    const code = params.quoteCode()
    const mode = params.activeMode()
    const period = klinePeriod()
    const key = code ? `${code}:${period}` : ''
    if (!(mode === 'kline' && code && key)) return
    if (key in klineCache() || inFlightKline.has(key)) return
    const timer = setTimeout(() => {
      if (key in klineCache() || inFlightKline.has(key)) return
      inFlightKline.add(key)
      fetchKLine(code, period)
        .then((data) => {
          setKlineCache((prev) => ({ ...prev, [key]: data ?? null }))
        })
        .finally(() => inFlightKline.delete(key))
    }, LOADER_DEBOUNCE_MS)
    onCleanup(() => clearTimeout(timer))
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
