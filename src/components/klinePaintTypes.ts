//! Shared paint context for the K-line renderer.
//!
//! The renderer was one 500-line function; splitting it needs a single explicit
//! bundle of the values every stage reads (AGENTS.md §11).

import { hasSubchart, type SubchartMode } from '../hooks/useSubchartMode'
import type { KLineBar, Quote } from '../types'
import type { KlineDrawProps } from './klineDraw'

export interface KlinePaneLayout {
  priceT: number; priceH: number; volT: number; volH: number; subPlotH: number
  macdT: number; macdH: number; macdPlotH: number; bottomY: number
  hasVol: boolean; hasMacd: boolean
}

export function computeKlineLayout(
  contentH: number,
  legendH: number,
  mode: SubchartMode | undefined
): KlinePaneLayout {
  const hasVol = hasSubchart(mode, 'vol')
  const hasMacd = hasSubchart(mode, 'macd')
  const priceT = legendH
  if (!hasVol && !hasMacd) {
    const priceH = Math.max(30, contentH)
    const bottomY = priceT + priceH
    return { priceT, priceH, volT: bottomY, volH: 0, subPlotH: 0, macdT: bottomY, macdH: 0, macdPlotH: 0, bottomY, hasVol, hasMacd }
  }
  if (hasVol && hasMacd) {
    const usable = Math.max(40, contentH - 4)
    const priceH = Math.max(34, Math.round(usable * 0.52))
    const rem = Math.max(24, usable - priceH)
    const volH = Math.max(12, Math.round(rem * 0.48))
    const macdH = Math.max(12, rem - volH)
    const volT = priceT + priceH + 2
    const macdT = volT + volH + 2
    return { priceT, priceH, volT, volH, subPlotH: Math.max(8, volH - 2), macdT, macdH, macdPlotH: Math.max(8, macdH - 2), bottomY: macdT + macdH, hasVol, hasMacd }
  }
  const priceH = Math.max(30, Math.round(contentH * 0.74))
  const subH = Math.max(12, contentH - priceH - 2)
  const subT = priceT + priceH + 2
  const bottomY = subT + subH
  return {
    priceT, priceH,
    volT: hasVol ? subT : priceT + priceH, volH: hasVol ? subH : 0, subPlotH: hasVol ? Math.max(8, subH - 2) : 0,
    macdT: hasMacd ? subT : bottomY, macdH: hasMacd ? subH : 0, macdPlotH: hasMacd ? Math.max(8, subH - 2) : 0,
    bottomY, hasVol, hasMacd,
  }
}

export interface KlinePaint {
  ctx: CanvasRenderingContext2D
  props: KlineDrawProps
  quote?: Quote
  /** Bars visible in the current window, left to right. */
  slice: KLineBar[]
  /** Full series, needed by the MA recursion which looks back before the window. */
  allBars: KLineBar[]
  startIdx: number
  slotW: number
  barW: number
  plotL: number
  plotW: number
  priceT: number
  priceH: number
  volT: number
  volH: number
  /** Volume pane minus the label strip. */
  subPlotH: number
  macdT: number
  macdH: number
  /** MACD pane minus the label strip. */
  macdPlotH: number
  /** Bottom Y coordinate of the lowest visible chart pane. */
  bottomY: number
  chartTheme: {
    axisText: string
    grid: string
    up: string
    down: string
    expFast: string
    expSlow: string
    limitUpCap: string
    limitDownCap: string
    legendBadgeBg: string
    legendBadgeText: string
  }
  xOfIdx: (i: number) => number
  yOfPrice: (p: number) => number
  yOfVol: (v: number) => number
  hoveredIndex: () => number | null
}

/**
 * Determine whether a K-line bar is bullish (up/red) or bearish (down/green) in Chinese A-share rules:
 * - close > open: Red (阳线)
 * - close < open: Green (阴线)
 * - close === open (平开平收、一字板、十字星):
 *   Determined by comparison with previous bar's close:
 *   - close >= prev.close: Red (一字涨停、平盘收涨)
 *   - close < prev.close: Green (一字跌停、平盘收跌，如慈文传媒跌停)
 */
export function isBarUp(bar: KLineBar, prevBar?: KLineBar | null): boolean {
  if (bar.close > bar.open) return true
  if (bar.close < bar.open) return false
  if (prevBar && prevBar.close > 0) {
    return bar.close >= prevBar.close
  }
  return true
}


