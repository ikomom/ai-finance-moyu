import { invoke } from '@tauri-apps/api/core'
import type { BackupInfo, DayTrend, KlinePeriod, KLineData, MigrateResult, MultiDayTrend, SearchResult, StorageStats, Trend } from './types'
import type {
  CustomSeatMapping,
  MarketDragonTigerOverview,
  SeatDetailInfo,
  SeatRadarResult,
  StockDetailInfo,
} from './components/dragon_tiger/types'

/**
 * Whether a Tauri runtime is present to talk to. False when the page is opened
 * in a plain browser, which is how the UI is previewed without a live market.
 */
export function inTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

/**
 * Best-effort bridge to the process log, for diagnosing a widget that renders
 * nothing (the webview console is not reachable from the terminal).
 */
export function logToBackend(msg: string, level: 'INFO' | 'WARN' | 'ERROR' = 'INFO'): void {
  if (!inTauri()) return
  void invoke('frontend_log', { level, msg }).catch(() => {})
}

/**
 * Inform backend which stocks need intraday trend polling (on-demand loading).
 */
export function setTrendTargets(targets: string[]): void {
  if (!inTauri()) return
  void invoke('set_trend_targets', { targets }).catch(() => {})
}

/**
 * Sync temporary Mini preview tab codes to backend so they receive live quotes & trends.
 */
export function setPreviewCodes(codes: string[]): void {
  if (!inTauri()) return
  void invoke('set_preview_codes', { codes }).catch(() => {})
}

/**
 * Search A-share / index / ETF securities via backend search endpoint.
 */
export async function searchSecurities(query: string): Promise<SearchResult[]> {
  if (!inTauri()) return []
  try {
    return (await invoke<SearchResult[]>('search_securities', { query })) ?? []
  } catch (e) {
    logToBackend(`searchSecurities failed for "${query}": ${e}`, 'WARN')
    return []
  }
}

/**
 * Request candlestick series from backend with optional period.
 */
export async function fetchKLine(code: string, period?: KlinePeriod): Promise<KLineData | null> {
  if (!inTauri()) {
    const { demoKLine } = await import('./demo')
    return demoKLine(code)
  }
  try {
    return await invoke<KLineData>('get_kline', { code, period })
  } catch (e) {
    logToBackend(`fetchKLine failed for ${code} (${period ?? 'day'}): ${e}`)
    return null
  }
}

/**
 * Request 5-day intraday series from backend.
 */
export async function fetchMultiDayTrend(code: string): Promise<MultiDayTrend | null> {
  if (!inTauri()) return null
  try {
    return await invoke<MultiDayTrend>('get_multi_day_trend', { code })
  } catch (e) {
    logToBackend(`fetchMultiDayTrend failed for ${code}: ${e}`, 'WARN')
    return null
  }
}

/**
 * Request candlestick series for global indices from backend with optional period.
 */
export async function fetchGlobalKLine(code: string, period?: KlinePeriod): Promise<KLineData | null> {
  if (!inTauri()) return null
  try {
    return await invoke<KLineData>('get_global_kline', { code, period: period ?? 'day' })
  } catch (e) {
    logToBackend(`fetchGlobalKLine failed for ${code} (${period ?? 'day'}): ${e}`)
    return null
  }
}

/**
 * Request intraday minute trend (分时走势) for global indices from backend.
 */
export async function fetchGlobalTrend(code: string): Promise<Trend | null> {
  if (!inTauri()) return null
  try {
    return await invoke<Trend>('get_global_trend', { code })
  } catch (e) {
    logToBackend(`fetchGlobalTrend failed for ${code}: ${e}`)
    return null
  }
}

/**
 * Request intraday minute trend (分时走势) for a single A-share code on demand.
 */
export async function fetchStockTrend(code: string): Promise<Trend | null> {
  if (!inTauri()) return null
  try {
    return await invoke<Trend>('get_stock_trend', { code })
  } catch (e) {
    logToBackend(`fetchStockTrend failed for ${code}: ${e}`)
    return null
  }
}

/**
 * Fetch Dragon & Tiger list for a stock (daily cached).
 */
export async function fetchStockDragonTiger(code: string): Promise<StockDetailInfo | null> {
  if (!inTauri()) return null
  try {
    return await invoke<StockDetailInfo>('get_stock_dragon_tiger', { code })
  } catch (e) {
    logToBackend(`fetchStockDragonTiger failed for ${code}: ${e}`)
    return null
  }
}

/**
 * Fetch whole-market Dragon & Tiger overview.
 */
export async function fetchMarketDragonTiger(): Promise<MarketDragonTigerOverview | null> {
  if (!inTauri()) return null
  try {
    return await invoke<MarketDragonTigerOverview>('get_market_dragon_tiger')
  } catch (e) {
    logToBackend(`fetchMarketDragonTiger failed: ${e}`)
    return null
  }
}

/**
 * Fetch operating department / seat drill-down detail.
 */
export async function fetchSeatDragonTiger(
  branchName: string,
  tradeDate?: string
): Promise<SeatDetailInfo | null> {
  if (!inTauri()) return null
  try {
    return await invoke<SeatDetailInfo>('get_seat_dragon_tiger', {
      branchName,
      tradeDate,
    })
  } catch (e) {
    logToBackend(`fetchSeatDragonTiger failed for ${branchName}: ${e}`)
    return null
  }
}

/**
 * Query seat radar filtered stocks for operating department seats on a trade date.
 */
export async function fetchSeatRadar(
  branches: string[],
  tradeDate?: string
): Promise<SeatRadarResult | null> {
  if (!inTauri()) return null
  try {
    return await invoke<SeatRadarResult>('get_seat_radar', {
      branches,
      tradeDate,
    })
  } catch (e) {
    logToBackend(`fetchSeatRadar failed: ${e}`)
    return null
  }
}

/**
 * Fetch custom seat mappings from backend config.
 */
export async function fetchCustomSeats(): Promise<CustomSeatMapping[]> {
  if (!inTauri()) return []
  try {
    return await invoke<CustomSeatMapping[]>('get_custom_seats')
  } catch (e) {
    logToBackend(`fetchCustomSeats failed: ${e}`)
    return []
  }
}

/**
 * Save custom seat mappings to backend config.
 */
export async function saveCustomSeats(seats: CustomSeatMapping[]): Promise<void> {
  if (!inTauri()) return
  try {
    await invoke('save_custom_seats', { seats })
  } catch (e) {
    logToBackend(`saveCustomSeats failed: ${e}`)
    throw e
  }
}

export async function fetchStorageStats(): Promise<StorageStats | null> {
  if (!inTauri()) return null
  try {
    return await invoke<StorageStats>('get_storage_stats')
  } catch (e) {
    logToBackend(`fetchStorageStats failed: ${e}`)
    return null
  }
}

export async function clearCacheCategory(category: string): Promise<boolean> {
  if (!inTauri()) return false
  try {
    await invoke('clear_cache', { category })
    return true
  } catch (e) {
    logToBackend(`clearCacheCategory failed: ${e}`)
    return false
  }
}

export async function migrateStorageDir(target: string): Promise<MigrateResult> {
  return await invoke<MigrateResult>('migrate_data_dir', { target })
}

export async function openDataFolder(): Promise<void> {
  if (!inTauri()) return
  await invoke('open_data_folder')
}

export async function selectFolder(): Promise<string | null> {
  if (!inTauri()) return null
  return await invoke<string | null>('select_folder')
}

export async function backupDatabase(): Promise<BackupInfo> {
  return await invoke<BackupInfo>('backup_database')
}

export async function openBackupsFolder(): Promise<void> {
  if (!inTauri()) return
  await invoke('open_backups_folder')
}

export async function fetchAvailableHistoryDates(code: string): Promise<string[]> {
  if (!inTauri()) return []
  try {
    return await invoke<string[]>('get_available_history_dates', { code })
  } catch (e) {
    logToBackend(`fetchAvailableHistoryDates failed: ${e}`)
    return []
  }
}

export async function fetchHistoricalDayTrend(code: string, date: string): Promise<DayTrend | null> {
  if (!inTauri()) return null
  try {
    return await invoke<DayTrend | null>('get_historical_day_trend', { code, date })
  } catch (e) {
    logToBackend(`fetchHistoricalDayTrend failed: ${e}`)
    return null
  }
}
