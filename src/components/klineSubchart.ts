//! Volume / MACD multi-select subchart stage of the K-line renderer.

import { COLOR_MA10, COLOR_MA5 } from '../chart'
import { hasSubchart } from '../hooks/useSubchartMode'
import { isBarUp, type KlinePaint } from './klinePaintTypes'

export function paintSubchart(c: KlinePaint): void {
  const { ctx, props, xOfIdx, yOfVol, volT, volH, macdT, macdH, macdPlotH, plotL, plotW, slice, allBars, startIdx, chartTheme } = c

  const hasVol = hasSubchart(props.subchartMode, 'vol')
  const hasMacd = hasSubchart(props.subchartMode, 'macd')
  const barW = c.barW

  if (hasVol && volH > 0) {
    // 3a. Pure Volume bars (full contrast & crisp)
    for (let i = 0; i < slice.length; i++) {
      const b = slice[i]
      const cx = xOfIdx(i)
      const vy = yOfVol(b.volume)
      const vh = Math.max(1, volT + volH - vy)
      const globalIdx = startIdx + i
      const prevBar = globalIdx > 0 ? allBars[globalIdx - 1] : undefined
      const isUp = isBarUp(b, prevBar)

      ctx.fillStyle = isUp ? 'rgba(239, 68, 68, 0.85)' : 'rgba(34, 197, 94, 0.85)'
      ctx.fillRect(Math.round(cx - barW / 2), Math.round(vy), Math.round(barW), Math.round(vh))
    }

    // 3b. VOL MA5 & VOL MA10
    const drawVolMA = (period: number, color: string) => {
      ctx.strokeStyle = color
      ctx.lineWidth = 1.0
      ctx.beginPath()
      let started = false
      for (let i = 0; i < slice.length; i++) {
        const globalIdx = startIdx + i
        if (globalIdx + 1 >= period) {
          let sum = 0
          for (let k = globalIdx + 1 - period; k <= globalIdx; k++) {
            sum += allBars[k].volume
          }
          const avg = sum / period
          const x = xOfIdx(i)
          const y = yOfVol(avg)
          if (!started) {
            ctx.moveTo(x, y)
            started = true
          } else {
            ctx.lineTo(x, y)
          }
        }
      }
      if (started) ctx.stroke()
    }
    const vp1 = props.maPeriods?.[0] ?? 5
    const vp2 = props.maPeriods?.[1] ?? 10
    drawVolMA(vp1, COLOR_MA5)
    drawVolMA(vp2, COLOR_MA10)
  }

  if (hasMacd && macdH > 0) {
    // 3c. MACD Subchart (independent pane, stackable under VOL)
    let minM = 0
    let maxM = 0
    for (const b of slice) {
      if (b.dif != null) {
        if (b.dif < minM) minM = b.dif
        if (b.dif > maxM) maxM = b.dif
      }
      if (b.dea != null) {
        if (b.dea < minM) minM = b.dea
        if (b.dea > maxM) maxM = b.dea
      }
      if (b.macd != null) {
        if (b.macd < minM) minM = b.macd
        if (b.macd > maxM) maxM = b.macd
      }
    }
    if (minM === 0 && maxM === 0) {
      minM = -0.05
      maxM = 0.05
    }
    const spanM = Math.max(0.0001, (maxM - minM) * 1.15)
    const midM = (maxM + minM) / 2
    const macdMin = midM - spanM / 2
    const macdMax = midM + spanM / 2
    const macdLegendPad = macdH >= 24 ? 10 : 2
    const macdDrawH = Math.max(8, Math.min(macdPlotH, macdH - macdLegendPad - 1))
    const yOfMacd = (v: number) => macdT + macdH - 1 - ((v - macdMin) / (macdMax - macdMin)) * macdDrawH
    const zeroY = Math.round(yOfMacd(0)) + 0.5

    // Zero-axis dashed baseline (theme-adaptive)
    ctx.save()
    ctx.strokeStyle = chartTheme.grid
    ctx.setLineDash([2, 2])
    ctx.beginPath()
    ctx.moveTo(plotL, zeroY)
    ctx.lineTo(plotL + plotW, zeroY)
    ctx.stroke()
    ctx.restore()

    // MACD Histogram Bars
    const histW = Math.max(1.5, Math.min(10, barW * 0.65))
    for (let i = 0; i < slice.length; i++) {
      const b = slice[i]
      const m = b.macd ?? 0
      const cx = xOfIdx(i)
      const my = yOfMacd(m)
      const barTop = Math.min(zeroY, my)
      const barHeight = Math.max(1, Math.abs(my - zeroY))
      const isMUp = m >= 0

      ctx.fillStyle = isMUp ? 'rgba(239, 68, 68, 0.88)' : 'rgba(34, 197, 94, 0.88)'
      ctx.fillRect(Math.round(cx - histW / 2), Math.round(barTop), Math.round(histW), Math.round(barHeight))
    }

    // DIF (#38bdf8) and DEA (#f59e0b) curves
    const drawMacdLine = (key: 'dif' | 'dea', color: string) => {
      ctx.strokeStyle = color
      ctx.lineWidth = 1.1
      ctx.beginPath()
      let started = false
      for (let i = 0; i < slice.length; i++) {
        const val = slice[i][key]
        if (val != null && Number.isFinite(val)) {
          const x = xOfIdx(i)
          const y = yOfMacd(val)
          if (!started) {
            ctx.moveTo(x, y)
            started = true
          } else {
            ctx.lineTo(x, y)
          }
        }
      }
      if (started) ctx.stroke()
    }
    drawMacdLine('dif', '#38bdf8')
    drawMacdLine('dea', '#f59e0b')
  }
}
