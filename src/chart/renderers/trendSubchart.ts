//! Layout calculation and multi-select subchart rendering (VOL / MACD / both / none)
//! for the intraday trend chart.
//!
//! Extracted from `trendChart.ts` to stay well inside the 300-line budget (AGENTS.md §11).

import { hasSubchart, type SubchartMode } from '../../hooks/useSubchartMode'
import type { TrendPoint } from '../../types'
import { computeMinuteMacd } from '../../utils/indicators'
import { slotOf, slotOfFullTrend } from '../scale'
import { drawMacdSubchart } from './macdRenderer'
import { drawMinuteVolumeSubchart, type UnifiedVolumeItem } from './volumeRenderer'

export interface TrendSubchartLayout {
  priceH: number
  volT: number
  volH: number
  macdT: number
  macdH: number
  totalH: number
  hasVol: boolean
  hasMacd: boolean
}

export function computeTrendSubchartLayout(
  plotT: number,
  plotH: number,
  mode: SubchartMode | undefined
): TrendSubchartLayout {
  const hasVol = hasSubchart(mode, 'vol')
  const hasMacd = hasSubchart(mode, 'macd')
  const gap = 2

  if (!hasVol && !hasMacd) {
    const priceH = Math.max(30, plotH)
    return {
      priceH,
      volT: plotT + priceH,
      volH: 0,
      macdT: plotT + priceH,
      macdH: 0,
      totalH: priceH,
      hasVol: false,
      hasMacd: false,
    }
  }

  if (hasVol && hasMacd) {
    const usable = Math.max(40, plotH - gap * 2)
    const priceH = Math.max(34, Math.round(usable * 0.50))
    const rem = Math.max(24, usable - priceH)
    const volH = Math.max(12, Math.round(rem * 0.46))
    const macdH = Math.max(12, rem - volH)
    const volT = plotT + priceH + gap
    const macdT = volT + volH + gap
    return {
      priceH,
      volT,
      volH,
      macdT,
      macdH,
      totalH: macdT + macdH - plotT,
      hasVol: true,
      hasMacd: true,
    }
  }

  const priceH = Math.max(30, Math.round(plotH * 0.66))
  const subH = Math.max(12, plotH - priceH - gap)
  const subT = plotT + priceH + gap
  return {
    priceH,
    volT: hasVol ? subT : plotT + priceH,
    volH: hasVol ? subH : 0,
    macdT: hasMacd ? subT : plotT + priceH + gap + subH,
    macdH: hasMacd ? subH : 0,
    totalH: priceH + gap + subH,
    hasVol,
    hasMacd,
  }
}

export interface DrawTrendSubchartsArgs {
  ctx: CanvasRenderingContext2D
  plotL: number
  plotW: number
  totalSlots: number
  layout: TrendSubchartLayout
  points: ReadonlyArray<TrendPoint>
  volumeItems: UnifiedVolumeItem[]
  xOf: (slot: number) => number
  hoverSlot?: number | null
  isGlobal: boolean
  useFullSpectrum: boolean
  volumeScaleMode: 'linear' | 'sqrt'
  macdParams?: [number, number, number]
}

export function drawTrendSubcharts(args: DrawTrendSubchartsArgs): void {
  const { ctx, plotL, plotW, totalSlots, layout, points, volumeItems, xOf } = args

  if (layout.hasVol && layout.volH > 0) {
    let activeVolIdx: number | null = null
    if (args.hoverSlot != null && volumeItems.length > 0) {
      let minDiff = 999
      for (let i = 0; i < volumeItems.length; i++) {
        const diff = Math.abs(volumeItems[i].slot - args.hoverSlot)
        if (diff < minDiff) {
          minDiff = diff
          activeVolIdx = i
        }
      }
    }
    const barW = Math.max(1, (plotW / totalSlots) * 0.82)
    drawMinuteVolumeSubchart({
      ctx,
      plotL,
      plotW,
      volT: layout.volT,
      volH: layout.volH,
      subPlotH: Math.max(8, layout.volH - 2),
      items: volumeItems,
      barWidth: barW,
      activeIdx: activeVolIdx,
      scaleMode: args.volumeScaleMode,
    })
  }

  if (layout.hasMacd && layout.macdH > 0) {
    let activeContinuousIdx: number | null = null
    const getContinuousSlot = (t: number, i: number) =>
      args.isGlobal
        ? (i / Math.max(1, points.length - 1)) * 240
        : (args.useFullSpectrum ? slotOfFullTrend(t) : slotOf(t))

    if (args.hoverSlot != null && points.length > 0) {
      let minDiff = 999
      for (let i = 0; i < points.length; i++) {
        const slot = getContinuousSlot(points[i].time, i)
        const diff = Math.abs(slot - args.hoverSlot)
        if (diff < minDiff) {
          minDiff = diff
          activeContinuousIdx = i
        }
      }
    }
    const minuteMacd = computeMinuteMacd(points as TrendPoint[], args.macdParams)
    drawMacdSubchart({
      ctx,
      plotL,
      plotW,
      volT: layout.macdT,
      volH: layout.macdH,
      subPlotH: Math.max(8, layout.macdH - 2),
      series: minuteMacd,
      getX: (i) => xOf(getContinuousSlot(points[i].time, i)),
      barWidth: Math.max(1, (plotW / totalSlots) * 0.72),
      activeIdx: activeContinuousIdx,
    })
  }
}
