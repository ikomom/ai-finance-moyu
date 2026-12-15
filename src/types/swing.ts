//! Types for Swing & Intraday-T Radar and isolated auto-trading reports.

export type SwingMode = 'off' | 'swing' | 'intraday_t' | 'both'
export type SettlementOverride = 'auto' | 't0' | 't1'
export type SizingMode = 'fixed_three_batch' | 'jev_dynamic'

export interface SwingConfig {
  mode: SwingMode
  autoTrade: boolean
  settlement: SettlementOverride
  sizingMode: SizingMode
  maxBudget: number
  stopLossPct: number
  winNotify: boolean
}

export interface SwingMetricSnapshot {
  score: number
  histPct120: number
  k60J: number
  k60Macd: number
  suggestedPct: number
  sizingSource: string
  blockReason?: string | null
}

export interface SwingSignal {
  code: string
  action: 'buy' | 'sell' | 'watch_buy' | 'locked' | 'stop_loss' | 'none' | string
  badge: string
  isT0: boolean
  score: number
  suggestedPct: number
  sizingSource: 'jev' | 'fixed' | string
  macroLine: string
  sectorLine: string
  techLine: string
  jevNote?: string | null
  degraded: boolean
  updatedAt: string
  metrics?: SwingMetricSnapshot | null
}

export interface SwingAutoLog {
  id: string
  timestamp: string
  code: string
  name: string
  isT0: boolean
  actionLabel: string
  price: number
  shares: number
  pctTier: number
  category?: 'filled' | 'alert' | 'blocked' | 'skipped' | string
  status: 'filled' | 'skipped' | string
  pnl?: number | null
  reasonLines: string[]
  skipReason?: string | null
  snapshot?: SwingMetricSnapshot | null
}

export interface SwingReportSummary {
  brokerId: string
  totalCapital: number
  usedCapital: number
  totalTrades: number
  avgStrategyPct: number
  avgHoldPct: number
  excessPct: number
  logs: SwingAutoLog[]
}
