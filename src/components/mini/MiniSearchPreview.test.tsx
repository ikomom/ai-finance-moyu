// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'solid-js/web'

const invokeMock = vi.fn()
const searchMock = vi.fn()
const setPreviewCodesMock = vi.fn()

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}))
vi.mock('@tauri-apps/api/event', () => ({
  listen: vi.fn(() => Promise.resolve(() => {})),
  emit: vi.fn(() => Promise.resolve()),
}))
vi.mock('../../tauri', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../tauri')>()
  return {
    ...actual,
    searchSecurities: (...args: unknown[]) => searchMock(...args),
    setPreviewCodes: (...args: unknown[]) => setPreviewCodesMock(...args),
    setTrendTargets: vi.fn(),
    fetchKLine: vi.fn(() => Promise.resolve(null)),
    fetchMultiDayTrend: vi.fn(() => Promise.resolve(null)),
    fetchAvailableHistoryDates: vi.fn(() => Promise.resolve([])),
  }
})

import { Mini } from '../../layouts/Mini'
import { setSelected, setSnapshot } from '../../store'
import type { SearchResult, Snapshot } from '../../types'
import {
  addPreviewTab,
  MAX_PREVIEW_TABS,
  removePreviewTab,
  resetPreviewTabsForTest,
} from './usePreviewTabs'

if (!('ResizeObserver' in globalThis)) {
  class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  ;(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = ResizeObserverStub
}
if (!HTMLCanvasElement.prototype.getContext) {
  HTMLCanvasElement.prototype.getContext = (() => null) as never
}

function makeSnapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    config: {
      watchlist: [{ code: 'sh600000', name: '浦发银行', costPrice: 9.5, shares: 1000, priceLines: [] }],
      layout: 'mini',
      opacity: 0.92,
      theme: 'dark',
      alertPct: 3,
      pollQuotesMs: 3000,
      pollTrendMs: 30000,
      notifications: true,
      autostart: false,
      trendEngine: true,
      dataSource: 'tencent',
      visibilityMode: 'always',
      hotkeys: {
        toggle: 'ctrl+alt+h',
        layoutBar: 'ctrl+alt+1',
        layoutMini: 'ctrl+alt+2',
        layoutList: 'ctrl+alt+3',
        layoutMarket: 'ctrl+alt+4',
        layoutGlobal: 'ctrl+alt+5',
      },
      indicatorConfig: { preset: 'classic', ma: [5, 10, 20], macd: [12, 26, 9] },
      window: { x: 0, y: 0, width: 380, height: 220 },
    },
    quotes: [
      {
        code: 'sh600000',
        name: '浦发银行',
        price: 10.2,
        preClose: 10,
        open: 10,
        high: 10.3,
        low: 9.9,
        volume: 12345,
        change: 0.2,
        changePct: 2,
        date: '20261230',
        time: '14:30:00',
        bids: [],
        asks: [],
      },
    ],
    previewQuotes: [
      {
        code: 'sh600519',
        name: '贵州茅台',
        price: 1520.5,
        preClose: 1500,
        open: 1505,
        high: 1530,
        low: 1498,
        volume: 4200,
        change: 20.5,
        changePct: 1.37,
        date: '20261230',
        time: '14:30:00',
        bids: [],
        asks: [],
      },
    ],
    trends: {},
    trendSignals: {},
    auctions: {},
    status: { lastUpdate: '14:30:00', error: null, feedDate: '20261230', tradingToday: true, session: 'Afternoon' },
    dock: { edge: 'none', collapsed: false },
    marketOverview: null,
    ...overrides,
  }
}

describe('usePreviewTabs pure helpers', () => {
  it('deduplicates and enforces MAX_PREVIEW_TABS cap', () => {
    let list = addPreviewTab([], { code: 'sh600519', name: '贵州茅台' })
    list = addPreviewTab(list, { code: 'SH600519', name: '贵州茅台' })
    expect(list).toHaveLength(1)

    for (let i = 0; i < MAX_PREVIEW_TABS + 3; i++) {
      list = addPreviewTab(list, { code: `sz00000${i}`, name: `标的${i}` })
    }
    expect(list).toHaveLength(MAX_PREVIEW_TABS)
  })

  it('falls back cleanly to adjacent preview or watchlist when closing active tab', () => {
    const tabs = [
      { code: 'sh600519', name: '贵州茅台' },
      { code: 'sz000858', name: '五粮液' },
    ]
    const r1 = removePreviewTab(tabs, 'sh600519', 'sh600519')
    expect(r1.tabs.map((t) => t.code)).toEqual(['sz000858'])
    expect(r1.nextActive).toBe('sz000858')

    const r2 = removePreviewTab(r1.tabs, 'sz000858', 'sz000858')
    expect(r2.tabs).toHaveLength(0)
    expect(r2.nextActive).toBeNull()
  })
})

describe('Mini search bar & preview tab integration', () => {
  let host: HTMLDivElement

  beforeEach(() => {
    vi.useFakeTimers()
    localStorage.removeItem('trend_view_submode')
    resetPreviewTabsForTest()
    setSelected(0)
    invokeMock.mockReset()
    searchMock.mockReset()
    setPreviewCodesMock.mockReset()
    host = document.createElement('div')
    document.body.appendChild(host)
  })

  afterEach(() => {
    host.remove()
    resetPreviewTabsForTest()
    vi.useRealTimers()
  })

  it('searches, opens a preview tab, displays live preview quote, promotes to watchlist, and closes cleanly', async () => {
    const candidates: SearchResult[] = [
      { code: 'sh600519', name: '贵州茅台', pinyin: 'gzmt', category: 'A股' },
      { code: 'sz000858', name: '五粮液', pinyin: 'wly', category: 'A股' },
    ]
    searchMock.mockResolvedValue(candidates)
    invokeMock.mockResolvedValue(undefined)

    const initial = makeSnapshot()
    setSnapshot(initial)
    render(() => <Mini flash={false} />, host)

    // 1. Search bar exists at top-right suffix of PillTabs
    const input = host.querySelector('.mini-tabs-suffix .mini-search-input') as HTMLInputElement
    expect(input).toBeTruthy()

    // 2. Type query and wait debounce
    input.value = 'gzmt'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(250)

    expect(searchMock).toHaveBeenCalledWith('gzmt')
    const items = document.body.querySelectorAll('.mini-search-dropdown .mini-search-item')
    expect(items.length).toBe(2)

    // 3. Click first result -> opens preview tab & renders贵州茅台 live quote
    ;(items[0] as HTMLElement).click()
    await Promise.resolve()

    const previewTab = host.querySelector('.preview-tab')
    expect(previewTab).toBeTruthy()
    expect(previewTab?.textContent).toContain('贵州茅台')
    expect(previewTab?.classList.contains('active')).toBe(true)
    expect(host.textContent).toContain('1520.50')
    expect(host.querySelector('.mini-add-watch-btn')).toBeTruthy()
    expect(setPreviewCodesMock).toHaveBeenCalledWith(['sh600519'])

    // 4. Open second preview tab via Enter key
    input.value = 'wly'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(250)
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await Promise.resolve()

    const previewTabs = host.querySelectorAll('.preview-tab')
    expect(previewTabs.length).toBe(2)
    expect(previewTabs[1].textContent).toContain('五粮液')
    expect(previewTabs[1].classList.contains('active')).toBe(true)

    // 5. Close second preview tab -> falls back to first preview tab (贵州茅台)
    const closeBtn = previewTabs[1].querySelector('.preview-tab-close') as HTMLButtonElement
    closeBtn.click()
    expect(host.querySelectorAll('.preview-tab').length).toBe(1)
    expect(host.querySelector('.preview-tab.active')?.textContent).toContain('贵州茅台')

    // 6. Click "+ 加自选" -> calls save_config
    const addBtn = host.querySelector('.mini-add-watch-btn') as HTMLButtonElement
    addBtn.click()
    await Promise.resolve()
    expect(invokeMock).toHaveBeenCalledWith(
      'save_config',
      expect.objectContaining({
        cfg: expect.objectContaining({
          watchlist: expect.arrayContaining([
            expect.objectContaining({ code: 'sh600519', name: '贵州茅台' }),
          ]),
        }),
      })
    )

    // 7. When backend emits updated snapshot with sh600519 in watchlist, preview tab auto-promotes
    setSnapshot(
      makeSnapshot({
        config: {
          ...initial.config,
          watchlist: [
            ...initial.config.watchlist,
            { code: 'sh600519', name: '贵州茅台', priceLines: [] },
          ],
        },
        quotes: [...initial.quotes, initial.previewQuotes![0]],
        previewQuotes: [],
      })
    )
    expect(host.querySelectorAll('.preview-tab').length).toBe(0)
    expect(host.querySelector('.stock-tab.active')?.textContent?.trim()).toBe('贵州茅台')
  })

  it('jumps directly to existing watchlist tab instead of duplicating preview tab', async () => {
    searchMock.mockResolvedValue([
      { code: 'sh600000', name: '浦发银行', pinyin: 'pfyh', category: 'A股' },
    ])
    setSnapshot(makeSnapshot())
    render(() => <Mini flash={false} />, host)

    const input = host.querySelector('.mini-search-input') as HTMLInputElement
    input.value = '600000'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await vi.advanceTimersByTimeAsync(250)

    const item = document.body.querySelector('.mini-search-item') as HTMLElement
    expect(item.textContent).toContain('自选')
    item.click()

    expect(host.querySelectorAll('.preview-tab').length).toBe(0)
    expect(host.querySelector('.stock-tab.active')?.textContent?.trim()).toBe('浦发银行')
  })
})
