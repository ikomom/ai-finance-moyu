import type { AuctionData, PriceLine, TradeRecord, Trend } from '../types'
import type { SubchartMode } from '../hooks/useSubchartMode'

export interface DrawOptions {
  trend: Trend | undefined
  /** Fallback 昨收 when the trend payload hasn't arrived yet. */
  preClose: number
  auction?: AuctionData | null
  costPrice?: number | null
  priceLines?: PriceLine[]
  /** Latest price, marked with a dot at the end of the series. */
  lastPrice?: number
  isHistorical?: boolean
  compact?: boolean
  hoverSlot?: number | null
  orbHigh?: number | null
  orbLow?: number | null
  subchartMode?: SubchartMode
  macdParams?: [number, number, number]
  isGlobal?: boolean
  trades?: TradeRecord[]
  volumeScaleMode?: 'linear' | 'sqrt'
  isIndex?: boolean
  unweightedChangePct?: number
  yellowLineSpread?: number
}

export interface LevelOptions {
  price: number | null
  yMin: number
  yTop: number
  yOf: (price: number) => number
  plotL: number
  plotW: number
  plotT: number
  plotH: number
  color: string
  dash: number[]
  label?: string
}

export interface MacdDiagnosis {
  text: string
  color: string
}
