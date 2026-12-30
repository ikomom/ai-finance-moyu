//! Multi-select subchart layout & renderer (VOL / MACD / both / none) for
//! multi-day (2..5 day) stitched intraday charts.
//!
//! Extracted from `fiveDayRenderer.ts` to keep both modules cleanly under
//! 300 lines (AGENTS.md §11).

import { hasSubchart, type SubchartMode } from '../../hooks/useSubchartMode'
import { fmtVol, type DayTrend, type TrendPoint } from '../../types'
import { computeMinuteMacd } from '../../utils/indicators'
import { slotOf } from '../scale'
import type { getChartTheme } from '../theme'
import { drawMacdSubchart } from './macdRenderer'

export interface FiveDayLayout {
  mainTop: number
  mainBottom: number
  mainHeight: number
  midY: number
  volTop: number
  volBottom: number
  volHeight: number
  macdTop: number
  macdBottom: number
  macdHeight: number
  bottomY: number
  hasVol: boolean
  hasMacd: boolean
}

export function computeFiveDayLayout(h: number, mode: SubchartMode | undefined): FiveDayLayout {
  const hasVol = hasSubchart(mode, 'vol')
  const hasMacd = hasSubchart(mode, 'macd')
  const mainTop = 6
  const bottomY = h - 14

  if (!hasVol && !hasMacd) {
    const mainBottom = Math.max(mainTop + 24, bottomY - 2)
    const mainHeight = mainBottom - mainTop
    return {
      mainTop,
      mainBottom,
      mainHeight,
      midY: mainTop + mainHeight / 2,
      volTop: bottomY,
      volBottom: bottomY,
      volHeight: 0,
      macdTop: bottomY,
      macdBottom: bottomY,
      macdHeight: 0,
      bottomY,
      hasVol: false,
      hasMacd: false,
    }
  }

  if (hasVol && hasMacd) {
    const mainBottom = Math.max(mainTop + 30, Math.round(h * 0.48) - 2)
    const mainHeight = mainBottom - mainTop
    const volTop = mainBottom + 4
    const rem = Math.max(24, bottomY - volTop - 3)
    const volHeight = Math.max(12, Math.round(rem * 0.46))
    const volBottom = volTop + volHeight
    const macdTop = volBottom + 3
    const macdHeight = Math.max(12, bottomY - macdTop)
    return {
      mainTop,
      mainBottom,
      mainHeight,
      midY: mainTop + mainHeight / 2,
      volTop,
      volBottom,
      volHeight,
      macdTop,
      macdBottom: bottomY,
      macdHeight,
      bottomY,
      hasVol: true,
      hasMacd: true,
    }
  }

  const mainBottom = Math.max(mainTop + 30, h * 0.62 - 4)
  const mainHeight = mainBottom - mainTop
  const subTop = h * 0.65
  const subHeight = Math.max(12, bottomY - subTop)
  return {
    mainTop,
    mainBottom,
    mainHeight,
    midY: mainTop + mainHeight / 2,
    volTop: hasVol ? subTop : bottomY,
    volBottom: bottomY,
    volHeight: hasVol ? subHeight : 0,
    macdTop: hasMacd ? subTop : bottomY,
    macdBottom: bottomY,
    macdHeight: hasMacd ? subHeight : 0,
    bottomY,
    hasVol,
    hasMacd,
  }
}

export interface FiveDayMacdLookup {
  getMacdAt: (dayIdx: number, ptIdx: number) => { dif: number; dea: number; macd: number } | null
}

export function drawFiveDaySubcharts(args: {
  ctx: CanvasRenderingContext2D
  theme: ReturnType<typeof getChartTheme>
  w: number
  dayWidth: number
  days: DayTrend[]
  layout: FiveDayLayout
  macdParams?: [number, number, number]
  hoverDayIndex?: number | null
  hoverSlot?: number | null
}): FiveDayMacdLookup {
  const { ctx, theme, w, dayWidth, days, layout } = args

  // 1. Volume subchart
  if (layout.hasVol && layout.volHeight > 0) {
    ctx.beginPath()
    ctx.strokeStyle = theme.grid
    ctx.moveTo(0, layout.volTop - 2)
    ctx.lineTo(w, layout.volTop - 2)
    ctx.stroke()

    let maxVol = 1
    for (const day of days) {
      let lastCum = 0
      for (const p of day.points) {
        const minVol = Math.max(0, p.cumVolume - lastCum)
        lastCum = p.cumVolume
        if (minVol > maxVol) maxVol = minVol
      }
    }

    ctx.font = '9px ui-monospace, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillStyle = theme.axisText
    ctx.fillText(`量(手) 高 ${fmtVol(maxVol)}`, 4, layout.volTop - 1)

    const slotWidth = dayWidth / 241
    const barWidth = Math.max(1.2, slotWidth - 0.2)

    for (let i = 0; i < days.length; i++) {
      const day = days[i]
      const left = i * dayWidth
      const pc = day.preClose > 0 ? day.preClose : (day.points[0]?.price ?? 1)
      let lastCum = 0
      let prevPrice = pc
      for (const p of day.points) {
        const minVol = Math.max(0, p.cumVolume - lastCum)
        lastCum = p.cumVolume
        const px = left + Math.min(240, slotOf(p.time)) * slotWidth
        const ratio = Math.min(1, Math.max(0, minVol / maxVol))
        const barH = minVol > 0 ? Math.max(2, Math.pow(ratio, 0.65) * layout.volHeight) : 0
        ctx.fillStyle = p.price >= prevPrice ? theme.up : theme.down
        ctx.fillRect(px - barWidth / 2, layout.volBottom - barH, barWidth, barH)
        prevPrice = p.price
      }
    }
  }

  // 2. MACD subchart (continuous across the displayed trading days)
  const flatPoints: TrendPoint[] = []
  const flatXs: number[] = []
  const dayOffsets: number[] = []
  const slotWidth = dayWidth / 241
  let activeFlatIdx: number | null = null
  let minHoverDiff = 9999

  for (let i = 0; i < days.length; i++) {
    dayOffsets.push(flatPoints.length)
    const left = i * dayWidth
    for (let k = 0; k < days[i].points.length; k++) {
      const p = days[i].points[k]
      const s = Math.min(240, slotOf(p.time))
      const idx = flatPoints.length
      flatPoints.push(p)
      flatXs.push(left + s * slotWidth)
      if (args.hoverDayIndex === i && args.hoverSlot != null) {
        const diff = Math.abs(s - args.hoverSlot)
        if (diff < minHoverDiff) {
          minHoverDiff = diff
          activeFlatIdx = idx
        }
      }
    }
  }

  const macdSeries = layout.hasMacd && flatPoints.length > 0
    ? computeMinuteMacd(flatPoints, args.macdParams)
    : []

  if (layout.hasMacd && layout.macdHeight > 0) {
    ctx.beginPath()
    ctx.strokeStyle = theme.grid
    ctx.moveTo(0, layout.macdTop - 2)
    ctx.lineTo(w, layout.macdTop - 2)
    ctx.stroke()

    if (macdSeries.length > 0) {
      drawMacdSubchart({
        ctx,
        plotL: 0,
        plotW: w,
        volT: layout.macdTop,
        volH: layout.macdHeight,
        subPlotH: Math.max(8, layout.macdHeight - 2),
        series: macdSeries,
        getX: (idx) => flatXs[idx] ?? 0,
        barWidth: Math.max(1, slotWidth * 0.72),
        activeIdx: activeFlatIdx,
      })
    }
  }

  return {
    getMacdAt: (dayIdx: number, ptIdx: number) => {
      if (macdSeries.length === 0) return null
      const base = dayOffsets[dayIdx]
      if (base == null) return null
      return macdSeries[base + ptIdx] ?? null
    },
  }
}
