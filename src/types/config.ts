//! Configuration schema shared with the Rust backend (`config` module).
//!
//! Split from `types.ts` to stay inside the 300-line budget (AGENTS.md §11).

// Mirrors the serde camelCase shapes emitted from src-tauri/src/quote.rs, config.rs and state.rs.
export type LineDirection = 'above' | 'below'

import type { AiDecisionConfig } from './aiDecision'
import type { SwingConfig } from './swing'

export interface PriceLine {
  price: number
  label?: string | null
  direction: LineDirection
}

export type IndicatorPreset = 'ultra_short' | 'classic' | 'swing' | 'custom'
export type StockIndicatorMode = 'inherit' | IndicatorPreset
export type MainOverlayMode = 'ma' | 'expma'

export interface IndicatorConfig {
  preset: IndicatorPreset
  ma: number[]
  maColors?: string[]
  macd: [number, number, number]
  mainOverlay?: MainOverlayMode
  expma?: number[]
  expmaColors?: string[]
}

export const INDICATOR_PRESETS: Record<
  Exclude<IndicatorPreset, 'custom'>,
  {
    ma: [number, number, number]
    expma: [number, number]
    macd: [number, number, number]
    label: string
    shortLabel: string
  }
> = {
  ultra_short: {
    label: '极速超短 (MA 3/5/10 · EXP 5/20 · MACD 6/13/5)',
    shortLabel: '极速超短',
    ma: [3, 5, 10],
    expma: [5, 20],
    macd: [6, 13, 5],
  },
  classic: {
    label: '经典短线 (MA 5/10/20 · EXP 12/50 · MACD 12/26/9)',
    shortLabel: '经典短线',
    ma: [5, 10, 20],
    expma: [12, 50],
    macd: [12, 26, 9],
  },
  swing: {
    label: '中线波段 (MA 10/30/60 · EXP 12/60 · MACD 19/39/9)',
    shortLabel: '中线波段',
    ma: [10, 30, 60],
    expma: [12, 60],
    macd: [19, 39, 9],
  },
}

export { resolveIndicatorParams } from '../utils/indicators'

export interface WatchGroup {
  id: string
  name: string
}

export interface WatchItem {
  /** Canonical prefixed code, e.g. `sh600000`. */
  code: string
  /** Cached Chinese name, e.g. `贵州茅台`. */
  name?: string | null
  costPrice?: number | null
  shares?: number | null
  alertPct?: number | null
  priceLines?: PriceLine[]
  /** Indicator mode override: 'inherit' | 'ultra_short' | 'classic' | 'swing' | 'custom' */
  indicatorMode?: StockIndicatorMode | null
  customMa?: number[] | null
  customMaColors?: string[] | null
  customExpma?: number[] | null
  customExpmaColors?: string[] | null
  customMacd?: [number, number, number] | null
  /** Assigned group ID (e.g. 'default' or custom) */
  group?: string | null
  /** Optional Swing & Intraday-T Radar configuration */
  swing?: SwingConfig | null
}

export interface SearchResult {
  code: string
  name: string
  pinyin: string
  category: string
}

export type Layout = 'bar' | 'mini' | 'list' | 'market' | 'global'

/** Which upstream provider to fetch from. */
export type DataSource = 'tencent' | 'sina'

/** Window visibility and auto-collapse mode. */
export type VisibilityMode = 'always' | 'hover' | 'dblclick' | 'hotkey'

export type DockEdge = 'none' | 'left' | 'right' | 'top'

export interface DockState {
  edge: DockEdge
  collapsed: boolean
}

/**
 * A display-window size the user set by resizing, per layout. An absent entry
 * means the layout keeps auto-sizing (the bar layout grows with the watchlist).
 */
export interface LayoutSizes {
  bar?: [number, number]
  mini?: [number, number]
  list?: [number, number]
  market?: [number, number]
  global?: [number, number]
}

export interface WindowGeom {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Global shortcut chords, as strings the global-shortcut plugin accepts.
 *
 * `Ctrl+Alt` rather than `Ctrl+Shift`: on Chinese Windows the latter is the IME
 * switch chord, so those chords would switch input methods as a side effect.
 */
export interface Hotkeys {
  /** Show/hide — the 老板键. */
  toggle: string
  layoutBar: string
  layoutMini: string
  layoutList: string
  layoutMarket: string
  layoutGlobal: string
}

export interface MarketIndex {
  code: string
  name: string
  price: number
  change: number
  changePct: number
  turnover: number
  upCount: number
  downCount: number
  flatCount: number
  unweightedChangePct?: number
  yellowLineSpread?: number
}

export interface SectorItem {
  code: string
  name: string
  changePct: number
  upCount: number
  downCount: number
  leadStockName: string
  leadStockCode?: string
  leadStockZdf?: number
}

export interface SectorRankTag {
  name: string
  code?: string
  rank?: number | null
  changePct: number
  deltaR: number
  leaderName?: string | null
  leaderChangePct?: number | null
  role: string
  stage: 'surging' | 'accumulating' | 'cooling' | 'normal'
}

export interface FallAttribution {
  code: string
  tag: string
  reason: string
  guidance: string
  severity: 'danger' | 'warn' | 'neutral'
}

export interface SectorLinkage {
  sectorCode: string
  sectorName: string
  sectorChangePct: number
  deltaRSector: number
  deltaRMarket: number
  leaderCode: string
  leaderName: string
  leaderChangePct: number
  role: string
  diagnosis: string
  sectors?: SectorRankTag[]
}

export interface MarketOverview {
  indices: MarketIndex[]
  upCount: number
  downCount: number
  flatCount: number
  totalTurnover: number
  turnoverChangePct?: number | null
  turnoverChangeAmount?: number | null
  northNetFlow?: number | null
  topSectors: SectorItem[]
  updatedAt: string
  globalIndices?: MarketIndex[]
}

export type TrendState =
  | 'breakoutPullback'
  | 'volumeSurge'
  | 'steadyBull'
  | 'topDivergence'
  | 'breakdown'
  | 'vwapResistance'
  | 'vwapOverbought'
  | 'vwapOversold'
  | 'bottomRebound'
  | 'consolidation'
  | 'neutral'
  | 'springRebound'
  | 'aggressiveBuying'
  | 'panicDumping'
  | 'illiquidDrift'
  | 'independentAlpha'
  | 'soloPlunge'
  | 'orbBreakoutUp' | 'orbBreakdownDown'
  | 'sealedLimitDown' | 'brokenLimitDown'
  | 'sealedLimitUp' | 'brokenLimitUp'

export interface TrendSignal {
  state: TrendState
  label: string
  compactLabel: string
  score: number
  biasPct: number
  summary: string
  updatedAt: number
  orbHigh?: number | null
  orbLow?: number | null
  sectorLinkage?: SectorLinkage | null
  fallAttribution?: FallAttribution | null
}

export type ThemePreset = 'dark' | 'light' | 'transparent' | 'ocean' | 'cyberpunk'

export type VolumeScaleMode = 'linear' | 'sqrt'

export interface ThemeOption {
  value: ThemePreset
  name: string
  badge: string
  desc: string
  icon: string
  palette: {
    bg: string
    card: string
    border: string
    accent: string
    text: string
    up: string
    down: string
  }
}

export type MiniWheelMode = 'off' | 'multiday' | 'trend_kline' | 'cycle' | 'switch_stock'

export interface Config {
  watchlist: WatchItem[]
  layout: Layout
  opacity: number
  theme?: ThemePreset
  dataSource: DataSource
  layoutSizes?: LayoutSizes
  hotkeys: Hotkeys
  alertPct: number
  pollQuotesMs: number
  pollTrendMs: number
  notifications: boolean
  autostart: boolean
  window: WindowGeom
  visibilityMode: VisibilityMode
  trendEngine: boolean
  anomalyAlerts?: AnomalyAlertConfig
  iwencaiApiKey?: string
  indicatorConfig?: IndicatorConfig
  aiDecision?: AiDecisionConfig
  enablePortfolio?: boolean
  volumeScaleMode?: VolumeScaleMode
  miniWheelMode?: MiniWheelMode
  miniShowSearch?: boolean
  groups?: WatchGroup[]
  activeGroupId?: string | null
  customSeats?: Array<{
    branchPattern: string
    traderName: string
    category: string
    remark?: string
    enabled: boolean
  }>
  schemaVersion?: number
}

export interface AnomalyAlertConfig {
  rapidChange: boolean
  intradayExtremes: boolean
  volumeBurst: boolean
  limitBoard: boolean
  indexMilestones?: boolean
  intradayMacdCross?: boolean
  kdjCross?: boolean
  kdjPeriods?: string[]
  kdjLowD?: number
  kdjHighD?: number
}
