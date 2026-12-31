import { createEffect, createMemo, createSignal, Show } from 'solid-js'
import { invoke } from '@tauri-apps/api/core'
import './Mini.css'

import { sanitizeTrendForQuote } from '../chart'
import { getSavedTrendSubmode } from '../components/FooterControls'
import { Grip } from '../components/Grip'
import { MiniSearchBar } from '../components/mini/MiniSearchBar'
import { sameCode, usePreviewTabs } from '../components/mini/usePreviewTabs'
import { PillTabs, type PillTabItem } from '../components/PillTabs'
import { GroupDropdown } from '../components/watch/GroupDropdown'
import { useMainOverlayMode } from '../hooks/useMainOverlayMode'
import { useSubchartMode } from '../hooks/useSubchartMode'
import { ALL_GROUP_ID, filterQuotesByGroup, filterWatchlistByGroup } from '../services/watchlistGroups'
import { miniModeOverride, selectMiniStock, selectedIndex, setActiveMiniMode, setMiniModeOverride, setSelected, snapshot } from '../store'
import { setTrendTargets } from '../tauri'
import {
  isIndexCode,
  resolveIndicatorParams,
  type AuctionPoint,
  type KLineBar,
  type TrendPoint,
} from '../types'
import { MiniBody, type MiniMode } from './MiniBody'
import { MiniEmpty } from './MiniEmpty'
import { useHistoryDrill } from './useHistoryDrill'
import { useMiniDataLoaders } from './useMiniDataLoaders'
import { MAX_TREND_DAYS, sliceMultiDayTrend, useMultiDayZoom } from './useMultiDayZoom'

/**
 * Layout 2 — 迷你图.
 * Fast pill tabs + preview tabs + top-right stock search, 1~5 day wheel zoom,
 * hover crosshair display & intraday high/low stats.
 */
export function Mini(props: { flash: boolean }) {
  const s = () => snapshot()!
  const [hoveredPoint, setHoveredPoint] = createSignal<TrendPoint | null>(null)
  const [hoveredPointExtra, setHoveredPointExtra] = createSignal<{ minVol: number; dif?: number; dea?: number; macd?: number } | null>(null)
  const [hoveredAuctionPoint, setHoveredAuctionPoint] = createSignal<AuctionPoint | null>(null)
  const [hoveredKBar, setHoveredKBar] = createSignal<KLineBar | null>(null)
  const [hoveredKExtra, setHoveredKExtra] = createSignal<{ ma5?: number | null; ma10?: number | null; ma20?: number | null; dif?: number | null; dea?: number | null; macd?: number | null; chgPct?: number | null } | null>(null)
  const [manualMode, setManualMode] = createSignal<MiniMode | null>(
    getSavedTrendSubmode() === 'five_day' ? 'five_day' : null
  )

  const { subchartMode, toggleSubchart } = useSubchartMode()
  const { overlayMode, toggleOverlayMode } = useMainOverlayMode(() => s()?.config?.indicatorConfig?.mainOverlay)

  const activeGroupId = () => s()?.config.activeGroupId ?? ALL_GROUP_ID
  const watchlist = createMemo(() => filterWatchlistByGroup(s()?.config.watchlist ?? [], activeGroupId()))
  const quotes = createMemo(() => filterQuotesByGroup(s()?.quotes ?? [], s()?.config.watchlist ?? [], activeGroupId()))
  const watchItem = createMemo(() => {
    const qList = quotes()
    const wList = watchlist()
    const activeQ = qList[selectedIndex()] ?? qList[0]
    if (activeQ) return wList.find((w) => w.code === activeQ.code) ?? wList[selectedIndex()] ?? wList[0]
    return wList[selectedIndex()] ?? wList[0]
  })

  createEffect(() => {
    const n = quotes().length
    if (n > 0 && selectedIndex() >= n) setSelected(0)
  })

  const activeMode = () => {
    const m = manualMode()
    if (m === 'kline' || m === 'five_day' || m === 'trend') return m
    return getSavedTrendSubmode() === 'five_day' ? 'five_day' : 'trend'
  }

  createEffect(() => {
    setActiveMiniMode(activeMode())
  })

  const previews = usePreviewTabs({
    snapshot: s,
    visibleWatchlist: watchlist,
    visibleQuotes: quotes,
    selectedIndex,
    setSelected,
    onSelectWatchlistTab: selectMiniStock,
    activeMode,
  })

  const isPreview = () => Boolean(previews.activePreview())
  const item = () => (isPreview() ? undefined : watchItem())
  const quote = () => {
    const pq = previews.activePreviewQuote()
    if (pq) return pq
    const it = watchItem()
    return it ? quotes().find((q) => q.code === it.code) : undefined
  }
  const indicatorParams = () => resolveIndicatorParams(item(), s()?.config?.indicatorConfig)
  const isIndex = () => isIndexCode(quote()?.code ?? '')

  const clearHover = () => {
    setHoveredPoint(null); setHoveredPointExtra(null); setHoveredAuctionPoint(null); setHoveredKBar(null); setHoveredKExtra(null)
  }

  const loaders = useMiniDataLoaders({
    quoteCode: () => quote()?.code,
    activeMode,
    isDrilling: () => Boolean(drill.historyDrillDay()),
    onClearHistoryDrill: () => drill.clearHistoryDrill(),
  })

  const drill = useHistoryDrill({
    quoteCode: () => quote()?.code,
    multiTrendCache: loaders.multiTrendCache,
    allDrillableDates: loaders.allDrillableDates,
    setManualMode,
    onClearHover: () => { setHoveredPoint(null); setHoveredPointExtra(null) },
  })

  const wheelMode = () => s()?.config.miniWheelMode ?? 'off'
  const showSearch = () => s()?.config.miniShowSearch ?? true

  const multiZoom = useMultiDayZoom({
    activeMode,
    setManualMode,
    isDrilling: () => Boolean(drill.historyDrillDay()),
    availableDays: () => {
      const c = quote()?.code
      const days = c ? loaders.multiTrendCache()[c]?.days : undefined
      return days && days.length > 0 ? days.length : MAX_TREND_DAYS
    },
    onClearHover: clearHover,
    wheelMode,
    klinePeriod: loaders.klinePeriod,
    onSelectPeriod: loaders.selectPeriod,
  })

  createEffect(() => {
    if (!showSearch() && previews.previewTabs().length > 0) {
      for (const p of [...previews.previewTabs()]) {
        previews.closePreviewTab(p.code)
      }
      previews.clearActivePreview()
      setSelected(0)
    }
  })

  createEffect(() => {
    const override = miniModeOverride()
    if (override) {
      drill.clearHistoryDrill()
      previews.clearActivePreview()
      multiZoom.syncFromOverride(override)
      setManualMode(override)
      setMiniModeOverride(null)
    }
  })

  createEffect(() => {
    quote()?.code
    clearHover()
  })

  let lastTrendTarget = ''
  let trendDebounceTimer: ReturnType<typeof setTimeout> | undefined
  createEffect(() => {
    const code = quote()?.code
    if (code && code !== lastTrendTarget) {
      lastTrendTarget = code
      if (trendDebounceTimer) clearTimeout(trendDebounceTimer)
      trendDebounceTimer = setTimeout(() => {
        setTrendTargets([code])
      }, 100)
    }
  })

  let lastTabWheelTime = 0
  const handleTabsWheel = (e: WheelEvent) => {
    const total = quotes().length + previews.previewTabs().length
    if (total <= 1) return
    e.preventDefault(); e.stopPropagation()
    const now = Date.now()
    if (now - lastTabWheelTime < 60) return
    lastTabWheelTime = now
    if (e.deltaY > 0) previews.stepCombinedTab(1)
    else if (e.deltaY < 0) previews.stepCombinedTab(-1)
  }

  const handleCardWheel = (e: WheelEvent) => {
    if (drill.historyDrillDay()) {
      e.preventDefault(); e.stopPropagation()
      drill.stepHistoryDay(e.deltaY > 0 ? 1 : -1)
      return
    }
    handleTabsWheel(e)
  }

  const combinedTabs = createMemo<PillTabItem[]>(() => [
    ...quotes().map((q) => ({ id: q.code, label: q.name, title: `${q.name} (${q.code})` })),
    ...previews.previewTabs().map((p) => ({
      id: p.code,
      label: p.name,
      title: `${p.name} (${p.code}) — 临时预览标签页，中键或点×关闭`,
      preview: true,
      onClose: () => previews.closePreviewTab(p.code),
    })),
  ])

  const activeTabIndex = () => {
    const code = previews.activePreviewCode()
    if (!code) return selectedIndex()
    const idx = previews.previewTabs().findIndex((p) => sameCode(p.code, code))
    return idx >= 0 ? quotes().length + idx : selectedIndex()
  }

  const handleTabSelect = (idx: number) => {
    const watchCount = quotes().length
    if (idx < watchCount) {
      previews.selectWatchlistTab(idx)
    } else {
      const target = previews.previewTabs()[idx - watchCount]
      if (target) previews.selectPreviewTab(target.code)
    }
  }

  return (
    <div
      class="card layout-mini-card"
      classList={{ flash: props.flash }}
      data-tauri-drag-region
      onWheel={handleCardWheel}
      onContextMenu={(e) => {
        e.preventDefault(); e.stopPropagation()
        const c = quote()?.code
        void invoke('show_context_menu', c ? { code: c } : {})
      }}
    >
      <PillTabs
        prefix={<GroupDropdown />}
        suffix={
          <Show when={showSearch()}>
            <MiniSearchBar
              watchlist={s()?.config.watchlist ?? []}
              previewTabs={previews.previewTabs()}
              onSelectResult={(res) => {
                drill.clearHistoryDrill()
                previews.openFromSearch(res)
              }}
              onQuickAdd={(res) => {
                void previews.promoteToWatchlist({ code: res.code, name: res.name, category: res.category })
              }}
            />
          </Show>
        }
        items={combinedTabs()}
        selectedIndex={activeTabIndex()}
        onSelect={handleTabSelect}
        onWheel={handleTabsWheel}
        onItemContextMenu={(tabItem) => {
          void invoke('show_context_menu', { code: String(tabItem.id) })
        }}
      />

      <Show when={quote()} fallback={<MiniEmpty item={watchItem()} status={s().status} />}>
        {(q) => (
          <MiniBody
            quote={q} item={item} snapshot={s} activeMode={activeMode} isIndex={isIndex} kline={loaders.kline}
            indicatorParams={indicatorParams} subchartMode={subchartMode} overlayMode={overlayMode}
            onToggleOverlayMode={toggleOverlayMode}
            onToggleSubchart={toggleSubchart}
            onSelectMode={(m) => { drill.clearHistoryDrill(); multiZoom.selectMode(m) }}
            trendDays={multiZoom.trendDays}
            onSelectTrendDays={(d) => { drill.clearHistoryDrill(); multiZoom.selectTrendDays(d) }}
            onChartWheel={multiZoom.handleChartWheel}
            klinePeriod={loaders.klinePeriod} onSelectPeriod={loaders.selectPeriod}
            multiTrendLoading={() => loaders.multiTrendLoading() || !(q().code in loaders.multiTrendCache())}
            multiDayTrend={() => {
              const cur = q()
              const raw = cur.code ? loaders.multiTrendCache()[cur.code] : undefined
              if (activeMode() !== 'five_day') return raw ?? undefined
              const live = sanitizeTrendForQuote(s().trends[cur.code], cur)
              return sliceMultiDayTrend(raw, multiZoom.trendDays(), live)
            }}
            drillableDates={loaders.allDrillableDates}
            historyDrillDay={drill.historyDrillDay} drillOrigin={drill.drillOrigin}
            hasPrevHistoryDay={drill.hasPrevHistoryDay} hasNextHistoryDay={drill.hasNextHistoryDay}
            onPrevHistoryDay={() => drill.stepHistoryDay(-1)} onNextHistoryDay={() => drill.stepHistoryDay(1)}
            onSelectDay={(day, origin = 'five_day') => drill.enterHistoryDrill(day, origin)}
            onExitHistoryDrill={drill.exitHistoryDrill}
            isPreview={isPreview}
            onAddPreviewToWatchlist={() => {
              const p = previews.activePreview()
              if (p) void previews.promoteToWatchlist(p)
            }}
            hover={{
              point: hoveredPoint, setPoint: setHoveredPoint,
              pointExtra: hoveredPointExtra, setPointExtra: setHoveredPointExtra,
              auctionPoint: hoveredAuctionPoint, setAuctionPoint: setHoveredAuctionPoint,
              kbar: hoveredKBar, setKbar: setHoveredKBar,
              kbarExtra: hoveredKExtra, setKbarExtra: setHoveredKExtra,
            }}
          />
        )}
      </Show>
      <Grip />
    </div>
  )
}
