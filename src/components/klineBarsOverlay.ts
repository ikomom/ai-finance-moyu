//! Candles, moving averages, timeline, legend and crosshair stages.

import { COLOR_MA10, COLOR_MA5, diagnoseMacd, FONT } from '../chart'
import { hasSubchart } from '../hooks/useSubchartMode'
import { DOWN, fmtPrice, fmtVol, UP } from '../types'
import { resolveExpmaColors, resolveMaColors } from '../utils/indicators'
import { detectDailyLimitBar } from './klineLimit'
import { isBarUp, type KlinePaint } from './klinePaintTypes'
import { paintKlineTradeMarkers } from './klineTradeMarkers'

export function paintBarsAndOverlay(c: KlinePaint): void {
  const { ctx, props, xOfIdx, yOfPrice, volT, volH, macdT, macdH, bottomY, plotL, plotW, priceT, slice, allBars, startIdx, barW, chartTheme, hoveredIndex } = c
  const hasVol = hasSubchart(props.subchartMode, 'vol')
  const hasMacd = hasSubchart(props.subchartMode, 'macd')

    // 4. Candlesticks (+ Tonghuashun-style thickened limit-up top / limit-down bottom cap lines)
    const capH = 3
    const capW = Math.max(barW, Math.min(c.slotW - 0.6, barW + 2))
    const code = c.quote?.code
    const name = c.quote?.name

    for (let i = 0; i < slice.length; i++) {
      const b = slice[i]
      const cx = xOfIdx(i)
      const globalIdx = startIdx + i
      const prevBar = globalIdx > 0 ? allBars[globalIdx - 1] : undefined
      const isUp = isBarUp(b, prevBar)
      const color = isUp ? chartTheme.up : chartTheme.down

      ctx.strokeStyle = color
      ctx.fillStyle = color
      ctx.lineWidth = 1

      // High-low wick
      const yh = Math.round(yOfPrice(b.high))
      const yl = Math.round(yOfPrice(b.low))
      ctx.beginPath()
      ctx.moveTo(Math.round(cx) + 0.5, yh)
      ctx.lineTo(Math.round(cx) + 0.5, yl)
      ctx.stroke()

      // Candle body
      const yo = yOfPrice(b.open)
      const yc = yOfPrice(b.close)
      const topY = Math.min(yo, yc)
      const botY = Math.max(yo, yc)
      const bodyH = Math.max(1.5, botY - topY)

      ctx.fillRect(Math.round(cx - barW / 2), Math.round(topY), Math.round(barW), Math.round(bodyH))

      // Daily limit-up / limit-down thickened cap line
      const limitKind = detectDailyLimitBar({
        bar: b, prevBar, fallbackPreClose: allBars.length === 1 ? c.quote?.preClose : undefined,
        code, name, period: props.period,
      })
      if (limitKind === 'limit_up') {
        const capY = Math.max(priceT, Math.round(Math.min(topY, yh)) - 2)
        ctx.fillStyle = chartTheme.limitUpCap
        ctx.fillRect(Math.round(cx - capW / 2), capY, Math.max(2, Math.round(capW)), capH)
      } else if (limitKind === 'limit_down') {
        const capY = Math.min(priceT + c.priceH - capH, Math.round(Math.max(botY, yl)) - 1)
        ctx.fillStyle = chartTheme.limitDownCap
        ctx.fillRect(Math.round(cx - capW / 2), capY, Math.max(2, Math.round(capW)), capH)
      }
    }

    // 5. Moving Average Curves (dynamic 1..8 MA lines with custom colors, or EXPMA)
    const drawSeries = (getter: (bar: (typeof slice)[number]) => number | null | undefined, strokeColor: string, lineWidth = 1.2) => {
      ctx.strokeStyle = strokeColor
      ctx.lineWidth = lineWidth
      ctx.beginPath()
      let started = false
      for (let i = 0; i < slice.length; i++) {
        const val = getter(slice[i])
        if (val != null && Number.isFinite(val)) {
          const x = xOfIdx(i)
          const y = yOfPrice(val)
          if (!started) { ctx.moveTo(x, y); started = true } else { ctx.lineTo(x, y) }
        }
      }
      if (started) ctx.stroke()
    }

    const maPeriods = props.maPeriods?.length ? props.maPeriods : [5, 10, 20]
    const maColors = resolveMaColors(maPeriods.length, props.maColors)
    const expmaPeriods = props.expmaPeriods?.length ? props.expmaPeriods : [12, 50]
    const expmaColors = resolveExpmaColors(expmaPeriods.length, props.expmaColors)
    const maValAt = (bar: (typeof slice)[number], idx: number) =>
      bar.maValues ? bar.maValues[idx] : (idx === 0 ? bar.ma5 : idx === 1 ? bar.ma10 : idx === 2 ? bar.ma20 : null)
    const expValAt = (bar: (typeof slice)[number], idx: number) =>
      bar.expmaValues ? bar.expmaValues[idx] : (idx === 0 ? bar.exp1 : idx === 1 ? bar.exp2 : null)

    const isExpma = props.overlayMode === 'expma'
    if (isExpma) {
      for (let m = 0; m < expmaPeriods.length; m++) {
        drawSeries((b) => expValAt(b, m), expmaColors[m], 1.4)
      }
    } else {
      for (let m = 0; m < maPeriods.length; m++) {
        drawSeries((b) => maValAt(b, m), maColors[m])
      }
    }

    // Trade markers (B / S / T)
    paintKlineTradeMarkers({
      ctx, slice, trades: props.trades, xOfIdx, yOfPrice,
      plotL, plotW, priceT, priceH: c.priceH, hoveredIndex: hoveredIndex(),
    })

    // 6. Timeline Labels (e.g. 3 date stamps at bottom)
    ctx.font = FONT
    ctx.fillStyle = chartTheme.axisText
    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'

    const dateLabelsCount = Math.min(4, Math.max(2, Math.floor(plotW / 65)))
    for (let k = 0; k < dateLabelsCount; k++) {
      const idx = Math.round((k / (dateLabelsCount - 1)) * (slice.length - 1))
      const bar = slice[idx]
      if (bar) {
        const x = xOfIdx(idx)
        // Format YYYY-MM-DD -> MM-DD
        const shortDate = bar.date.length >= 10 ? bar.date.slice(5) : bar.date
        ctx.fillText(shortDate, x, bottomY + 2)
      }
    }

    // 7. Active / Hovered Bar & Legend Display
    const hIdx = hoveredIndex()
    const activeIdx = hIdx != null && hIdx >= 0 && hIdx < slice.length ? hIdx : slice.length - 1
    const activeBar = slice[activeIdx]
    const prevActiveBar = activeIdx > 0 ? slice[activeIdx - 1] : (startIdx > 0 ? allBars[startIdx - 1] : null)

    // Render clickable overlay switch pill + values on top legend
    ctx.font = FONT
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    let lx = plotL + 2
    const ly = 7

    const badgeTxt = isExpma ? 'EXP⇄' : 'MA⇄'
    const badgeW = Math.ceil(ctx.measureText(badgeTxt).width) + 6
    ctx.fillStyle = chartTheme.legendBadgeBg
    ctx.fillRect(lx, 1, badgeW, 12)
    ctx.fillStyle = chartTheme.legendBadgeText
    ctx.fillText(badgeTxt, lx + 3, ly)
    lx += badgeW + 6

    const p1 = maPeriods[0] ?? 5
    const p2 = maPeriods[1] ?? 10
    const legendMaxX = plotL + plotW + 24

    if (isExpma) {
      for (let m = 0; m < expmaPeriods.length; m++) {
        const val = expValAt(activeBar, m)
        if (val == null) continue
        const txt = `EXP${expmaPeriods[m]}:${val.toFixed(2)}`
        const tw = ctx.measureText(txt).width
        if (lx + tw > legendMaxX) break
        ctx.fillStyle = expmaColors[m]
        ctx.fillText(txt, lx, ly)
        lx += tw + 6
      }
    } else {
      for (let m = 0; m < maPeriods.length; m++) {
        const val = maValAt(activeBar, m)
        if (val == null) continue
        const txt = `MA${maPeriods[m]}:${val.toFixed(2)}`
        const tw = ctx.measureText(txt).width
        if (lx + tw > legendMaxX) break
        ctx.fillStyle = maColors[m]
        ctx.fillText(txt, lx, ly)
        lx += tw + 6
      }
    }

    // Render Subchart legends (VOL and/or MACD independently)
    ctx.font = FONT
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'

    if (hasVol && volH > 0) {
      let subLx = plotL + 2
      const subLy = volT + 1
      ctx.fillStyle = isBarUp(activeBar, prevActiveBar) ? UP : DOWN
      const vTxt = `VOL:${fmtVol(activeBar.volume)}`
      ctx.fillText(vTxt, subLx, subLy)
      subLx += ctx.measureText(vTxt).width + 6

      const actGlobalIdx = startIdx + activeIdx
      if (actGlobalIdx + 1 >= p1) {
        let s1 = 0
        for (let k = actGlobalIdx - p1 + 1; k <= actGlobalIdx; k++) s1 += allBars[k].volume
        ctx.fillStyle = COLOR_MA5
        const txt1 = `MA${p1}:${fmtVol(s1 / p1)}`
        ctx.fillText(txt1, subLx, subLy)
        subLx += ctx.measureText(txt1).width + 6
      }
      if (actGlobalIdx + 1 >= p2) {
        let s2 = 0
        for (let k = actGlobalIdx - p2 + 1; k <= actGlobalIdx; k++) s2 += allBars[k].volume
        ctx.fillStyle = COLOR_MA10
        const txt2 = `MA${p2}:${fmtVol(s2 / p2)}`
        ctx.fillText(txt2, subLx, subLy)
      }
    }

    if (hasMacd && macdH > 0) {
      let subLx = plotL + 2
      const subLy = macdT + 1
      if (activeBar.dif != null) {
        ctx.fillStyle = '#38bdf8'
        const txt = `DIF:${activeBar.dif.toFixed(2)}`
        ctx.fillText(txt, subLx, subLy)
        subLx += ctx.measureText(txt).width + 6
      }
      if (activeBar.dea != null) {
        ctx.fillStyle = '#f59e0b'
        const txt = `DEA:${activeBar.dea.toFixed(2)}`
        ctx.fillText(txt, subLx, subLy)
        subLx += ctx.measureText(txt).width + 6
      }
      if (activeBar.macd != null) {
        ctx.fillStyle = activeBar.macd >= 0 ? UP : DOWN
        const txt = `MACD:${activeBar.macd.toFixed(2)}`
        ctx.fillText(txt, subLx, subLy)
        subLx += ctx.measureText(txt).width + 6
      }

      if (activeBar.dif != null && activeBar.dea != null) {
        const diag = diagnoseMacd(
          activeBar.dif,
          activeBar.dea,
          prevActiveBar?.dif,
          prevActiveBar?.dea
        )
        if (diag.text) {
          ctx.fillStyle = diag.color
          ctx.fillText(diag.text, subLx, subLy)
        }
      }
    }

    // 8. Crosshair Cursor (when hovering)
    if (hIdx != null && hIdx >= 0 && hIdx < slice.length) {
      const hBar = slice[hIdx]
      const hx = Math.round(xOfIdx(hIdx)) + 0.5
      const hy = Math.round(yOfPrice(hBar.close)) + 0.5

      ctx.save()
      ctx.setLineDash([2, 2])
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)'
      ctx.lineWidth = 1

      // Vertical line across whole chart
      ctx.beginPath()
      ctx.moveTo(hx, priceT)
      ctx.lineTo(hx, bottomY)
      ctx.stroke()

      // Horizontal line through close price
      ctx.beginPath()
      ctx.moveTo(plotL, hy)
      ctx.lineTo(plotL + plotW, hy)
      ctx.stroke()
      ctx.restore()

      // Right axis price badge
      const hGlobalIdx = startIdx + hIdx
      const hPrev = hGlobalIdx > 0 ? allBars[hGlobalIdx - 1] : undefined
      ctx.fillStyle = isBarUp(hBar, hPrev) ? UP : DOWN
      const priceBadge = fmtPrice(hBar.close)
      const badgeW = ctx.measureText(priceBadge).width + 6
      ctx.fillRect(plotL + plotW + 2, hy - 6, badgeW, 12)
      ctx.fillStyle = '#ffffff'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(priceBadge, plotL + plotW + 5, hy)

      // Bottom date badge
      ctx.fillStyle = 'rgba(30, 41, 59, 0.9)'
      ctx.fillRect(hx - 22, bottomY + 1, 44, 12)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)'
      ctx.strokeRect(hx - 22, bottomY + 1, 44, 12)
      ctx.fillStyle = '#f3f4f6'
      ctx.textAlign = 'center'
      ctx.fillText(hBar.date.slice(5), hx, bottomY + 7)
    }
}
