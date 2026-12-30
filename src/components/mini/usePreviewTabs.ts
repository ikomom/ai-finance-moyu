//! Temporary preview tab state & pure helpers for Mini stock search preview.
//!
//! Keeps preview tabs out of `config.json` and global `store.ts` (AGENTS.md §11)
//! while syncing active preview codes to Rust so live quotes, order book,
//! intraday trend, multi-day zoom, and K-line all work seamlessly.

import { createEffect, createSignal, type Accessor } from 'solid-js'
import { invoke } from '@tauri-apps/api/core'
import { ALL_GROUP_ID, DEFAULT_GROUP_ID } from '../../services/watchlistGroups'
import { navigateToStock, showToast } from '../../store'
import { setPreviewCodes } from '../../tauri'
import type { Quote, SearchResult, Snapshot, WatchItem } from '../../types'
import type { MiniMode } from '../../layouts/MiniBody'

export interface PreviewStock {
  code: string
  name: string
  category?: string
}

export const MAX_PREVIEW_TABS = 10

const [previewTabs, setPreviewTabs] = createSignal<PreviewStock[]>([])
const [activePreviewCode, setActivePreviewCode] = createSignal<string | null>(null)

export function resetPreviewTabsForTest(): void {
  setPreviewTabs([])
  setActivePreviewCode(null)
}

export function sameCode(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

export function addPreviewTab(list: PreviewStock[], next: PreviewStock): PreviewStock[] {
  const existing = list.find((p) => sameCode(p.code, next.code))
  if (existing) return list
  const updated = [...list, next]
  return updated.length > MAX_PREVIEW_TABS ? updated.slice(updated.length - MAX_PREVIEW_TABS) : updated
}

export function removePreviewTab(
  list: PreviewStock[],
  activeCode: string | null,
  targetCode: string
): { tabs: PreviewStock[]; nextActive: string | null } {
  const idx = list.findIndex((p) => sameCode(p.code, targetCode))
  if (idx === -1) return { tabs: list, nextActive: activeCode }
  const tabs = list.filter((_, i) => i !== idx)
  if (!activeCode || !sameCode(activeCode, targetCode)) {
    return { tabs, nextActive: activeCode }
  }
  const fallback = tabs[idx] ?? tabs[idx - 1] ?? null
  return { tabs, nextActive: fallback ? fallback.code : null }
}

export function makePlaceholderQuote(stock: PreviewStock): Quote {
  return {
    code: stock.code,
    name: stock.name,
    price: 0,
    preClose: 0,
    open: 0,
    high: 0,
    low: 0,
    volume: 0,
    change: 0,
    changePct: 0,
    date: '',
    time: '',
    bids: [],
    asks: [],
  }
}

export interface UsePreviewTabsParams {
  snapshot: Accessor<Snapshot>
  visibleWatchlist: Accessor<WatchItem[]>
  visibleQuotes: Accessor<Quote[]>
  selectedIndex: Accessor<number>
  setSelected: (idx: number) => void
  onSelectWatchlistTab: (idx: number) => void
  activeMode: Accessor<MiniMode>
}

export function usePreviewTabs(params: UsePreviewTabsParams) {
  // Sync preview tab codes to Rust backend so live quotes/trends are polled.
  let lastSyncedKey = ''
  createEffect(() => {
    const codes = previewTabs().map((p) => p.code)
    const key = codes.join(',')
    if (key === lastSyncedKey) return
    lastSyncedKey = key
    setPreviewCodes(codes)
  })

  // Auto-promote: when a previewed stock enters the saved watchlist, remove its
  // temporary preview tab and seamlessly hand selection over to the watchlist tab.
  createEffect(() => {
    const allWatchlist = params.snapshot()?.config.watchlist ?? []
    const tabs = previewTabs()
    if (tabs.length === 0) return

    const watchSet = new Set(allWatchlist.map((w) => w.code.toLowerCase()))
    const promoted = tabs.filter((p) => watchSet.has(p.code.toLowerCase()))
    if (promoted.length === 0) return

    const curActive = activePreviewCode()
    setPreviewTabs((prev) => prev.filter((p) => !watchSet.has(p.code.toLowerCase())))

    if (curActive && watchSet.has(curActive.toLowerCase())) {
      setActivePreviewCode(null)
      const visIdx = params.visibleWatchlist().findIndex((w) => sameCode(w.code, curActive))
      if (visIdx !== -1) {
        params.setSelected(visIdx)
      } else {
        navigateToStock(curActive, params.activeMode() === 'kline' ? 'kline' : 'trend')
      }
    }
  })

  // Clear active preview if external navigation (toast / dragon-tiger) changes selectedIndex.
  let prevSelected = params.selectedIndex()
  createEffect(() => {
    const idx = params.selectedIndex()
    if (idx !== prevSelected) {
      prevSelected = idx
      if (activePreviewCode() !== null) setActivePreviewCode(null)
    }
  })

  const clearActivePreview = () => setActivePreviewCode(null)

  const activePreview = (): PreviewStock | null => {
    const code = activePreviewCode()
    if (!code) return null
    return previewTabs().find((p) => sameCode(p.code, code)) ?? null
  }

  const activePreviewQuote = (): Quote | undefined => {
    const preview = activePreview()
    if (!preview) return undefined
    const snap = params.snapshot()
    const live =
      snap?.previewQuotes?.find((q) => sameCode(q.code, preview.code)) ??
      snap?.quotes.find((q) => sameCode(q.code, preview.code))
    if (live) return live
    return makePlaceholderQuote(preview)
  }

  const openFromSearch = (result: SearchResult) => {
    const code = result.code
    const visIdx = params.visibleWatchlist().findIndex((w) => sameCode(w.code, code))
    if (visIdx !== -1) {
      setActivePreviewCode(null)
      params.onSelectWatchlistTab(visIdx)
      return
    }

    const allWatchlist = params.snapshot()?.config.watchlist ?? []
    if (allWatchlist.some((w) => sameCode(w.code, code))) {
      setActivePreviewCode(null)
      navigateToStock(code, params.activeMode() === 'kline' ? 'kline' : 'trend')
      return
    }

    const existing = previewTabs().find((p) => sameCode(p.code, code))
    if (existing) {
      setActivePreviewCode(existing.code)
      return
    }

    setPreviewTabs((prev) =>
      addPreviewTab(prev, { code, name: result.name, category: result.category })
    )
    setActivePreviewCode(code)
  }

  const selectPreviewTab = (code: string) => {
    setActivePreviewCode(code)
  }

  const selectWatchlistTab = (idx: number) => {
    setActivePreviewCode(null)
    params.onSelectWatchlistTab(idx)
  }

  const closePreviewTab = (code: string) => {
    const res = removePreviewTab(previewTabs(), activePreviewCode(), code)
    setPreviewTabs(res.tabs)
    setActivePreviewCode(res.nextActive)
  }

  const promoteToWatchlist = async (stock: PreviewStock) => {
    const snap = params.snapshot()
    if (!snap) return
    if (snap.config.watchlist.some((w) => sameCode(w.code, stock.code))) {
      showToast(`「${stock.name}」已在自选列表中`)
      return
    }
    const activeGid = snap.config.activeGroupId
    const targetGroup = activeGid && activeGid !== ALL_GROUP_ID ? activeGid : DEFAULT_GROUP_ID
    const newItem: WatchItem = {
      code: stock.code,
      name: stock.name,
      group: targetGroup,
      priceLines: [],
    }
    try {
      await invoke('save_config', {
        cfg: { ...snap.config, watchlist: [...snap.config.watchlist, newItem] },
      })
      showToast(`已加入自选：${stock.name}`)
    } catch (e) {
      showToast(`加入自选失败：${e}`)
    }
  }

  const stepCombinedTab = (delta: 1 | -1) => {
    const watchCount = params.visibleQuotes().length
    const previews = previewTabs()
    const total = watchCount + previews.length
    if (total <= 1) return

    const curPreviewCode = activePreviewCode()
    const curPreviewIdx = curPreviewCode
      ? previews.findIndex((p) => sameCode(p.code, curPreviewCode))
      : -1
    const curUnified = curPreviewIdx >= 0 ? watchCount + curPreviewIdx : params.selectedIndex()
    const nextUnified = (curUnified + delta + total) % total

    if (nextUnified < watchCount) {
      setActivePreviewCode(null)
      params.setSelected(nextUnified)
    } else {
      const target = previews[nextUnified - watchCount]
      if (target) setActivePreviewCode(target.code)
    }
  }

  return {
    previewTabs,
    activePreviewCode,
    activePreview,
    activePreviewQuote,
    clearActivePreview,
    openFromSearch,
    selectPreviewTab,
    selectWatchlistTab,
    closePreviewTab,
    promoteToWatchlist,
    stepCombinedTab,
  }
}
