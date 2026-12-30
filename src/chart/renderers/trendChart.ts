import { isIndexCode } from '../../types'
import { drawCrosshair, drawHorizontalLevel, setupCanvasDpi } from '../canvasUtils'
import { FONT, getChartTheme } from '../theme'
import type { DrawOptions } from '../types'
import { FULL_SLOTS, SLOTS } from '../scale'
import { drawGrid, drawPriceAxis, drawTimeAxis, type PlotGeometry } from './trendAxes'
import { buildUnifiedChartData, computeUnifiedMaxDev, isFullSpectrumActive } from './trendData'
import { computeTrendSubchartLayout, drawTrendSubcharts } from './trendSubchart'
import { drawTrendPrice } from './trendRenderer'
import { drawTradePoints } from './tradePointsRenderer'

export function drawTrend(canvas: HTMLCanvasElement, opts: DrawOptions): void {
  const dpi = setupCanvasDpi(canvas)
  if (!dpi) return
  const { ctx, cssW, cssH } = dpi
  const theme = getChartTheme()

  ctx.font = FONT
  ctx.textBaseline = 'middle'

  const compact = opts.compact ?? false
  const pad = compact
    ? { left: 38, right: 34, top: 6, bottom: 12 }
    : { left: 44, right: 40, top: 8, bottom: 14 }

  const plotL = pad.left
  const plotT = pad.top
  const plotW = Math.max(1, cssW - pad.left - pad.right)
  const plotH = Math.max(1, cssH - pad.top - pad.bottom)

  // Split plotH dynamically for multi-select subcharts (none / vol / macd / both)
  const subLayout = computeTrendSubchartLayout(plotT, plotH, opts.subchartMode)
  const { priceH, volT, volH, macdT, macdH, totalH } = subLayout

  const isStaleTrend = Boolean(
    opts.auction?.date &&
    opts.trend?.date &&
    opts.trend.date < opts.auction.date
  )
  const points = isStaleTrend ? [] : (opts.trend?.points ?? [])
  const preClose = opts.preClose || opts.trend?.preClose || 0
  const isGlobal = opts.isGlobal ?? false
  const useFullSpectrum = isFullSpectrumActive(opts)
  const totalSlots = isGlobal ? SLOTS : (useFullSpectrum ? FULL_SLOTS : SLOTS)

  const xOf = (slot: number) => plotL + (slot / totalSlots) * plotW

  // --- y range: symmetric about 昨收 -------------------------------------
  const maxDev = computeUnifiedMaxDev(points, preClose, opts)
  const yMin = preClose - maxDev
  const yTop = preClose + maxDev
  const span = yTop - yMin || 1

  const yOf = (price: number) => plotT + (1 - (price - yMin) / span) * priceH
  const geo: PlotGeometry = { plotL, plotT, plotW, priceH, volT, volH, macdT, macdH, totalH }

  // --- grid ---------------------------------------------------------------
  drawGrid(ctx, theme, geo, isGlobal, useFullSpectrum)

  // --- 昨收 baseline (the centre line) ------------------------------------
  const yPre = yOf(preClose)
  ctx.save()
  ctx.setLineDash([3, 3])
  ctx.strokeStyle = theme.preCloseLine
  ctx.beginPath()
  ctx.moveTo(plotL, yPre)
  ctx.lineTo(plotL + plotW, yPre)
  ctx.stroke()
  ctx.restore()

  // --- axis labels --------------------------------------------------------
  drawPriceAxis(ctx, theme, geo, preClose, maxDev, yOf)
  drawTimeAxis(ctx, geo, isGlobal, points, useFullSpectrum)

  // Assemble unified auction + continuous points
  const { pricePoints, volumeItems } = buildUnifiedChartData(opts, xOf, useFullSpectrum)

  canvas.dataset.geom =
    `css=${Math.round(cssW)}x${Math.round(cssH)} pad=${pad.left}/${pad.right}` +
    ` plot=${plotL}+${Math.round(plotW)}x${Math.round(plotH)}`
  canvas.dataset.points = String(pricePoints.length)

  if (pricePoints.length === 0) {
    ctx.textAlign = 'center'
    ctx.fillStyle = theme.axisText
    ctx.fillText('暂无分时数据', plotL + plotW / 2, plotT + priceH / 2)
    return
  }

  const isIdx = opts.isIndex ?? (opts.trend?.code ? isIndexCode(opts.trend.code) : false)

  // Draw price curves (auction and continuous) & average price line
  drawTrendPrice({
    ctx,
    points: pricePoints,
    preClose,
    lastPrice: opts.lastPrice,
    xOf,
    yOf,
    yPre,
    isIndex: isIdx,
  })

  // --- subcharts: multi-select VOL / MACD / both / none --------------------
  drawTrendSubcharts({
    ctx,
    plotL,
    plotW,
    totalSlots,
    layout: subLayout,
    points,
    volumeItems,
    xOf,
    hoverSlot: opts.hoverSlot,
    isGlobal,
    useFullSpectrum,
    volumeScaleMode: opts.volumeScaleMode ?? 'linear',
    macdParams: opts.macdParams,
  })

  // --- crosshair on hover -------------------------------------------------
  if (opts.hoverSlot != null && pricePoints.length > 0) {
    let closest = pricePoints[0]
    let minDiff = 999
    for (const p of pricePoints) {
      const diff = Math.abs(p.slot - opts.hoverSlot)
      if (diff < minDiff) {
        minDiff = diff
        closest = p
      }
    }
    const hx = xOf(closest.slot)
    const hy = yOf(closest.price)

    drawCrosshair(ctx, {
      x: hx,
      y: hy,
      plotL,
      plotW,
      plotT,
      plotH: totalH,
      color: 'rgba(255,255,255,0.45)',
      dash: [2, 2],
      dotRadius: 2.5,
    })

    if (isIdx && closest.avgPrice && closest.avgPrice > 0) {
      const hyYellow = yOf(closest.avgPrice)
      ctx.save()
      ctx.fillStyle = theme.indexYellow
      ctx.beginPath()
      ctx.arc(hx, hyYellow, 2.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }

  // Draw cost & price levels
  const costLabel = !opts.costPrice || opts.costPrice <= 0 ? undefined : (opts.lastPrice && opts.lastPrice > 0
    ? `成本 ${opts.costPrice.toFixed(2)} (${opts.lastPrice >= opts.costPrice ? '+' : ''}${(((opts.lastPrice - opts.costPrice) / opts.costPrice) * 100).toFixed(2)}%)`
    : `成本 ${opts.costPrice.toFixed(2)}`)

  drawHorizontalLevel(ctx, {
    price: opts.costPrice && opts.costPrice > 0 ? opts.costPrice : null,
    yMin,
    yTop,
    yOf,
    plotL,
    plotW,
    plotT,
    plotH: priceH,
    color: theme.costLine,
    dash: [5, 2, 1, 2],
    label: costLabel,
  })

  for (const pl of opts.priceLines ?? []) {
    drawHorizontalLevel(ctx, {
      price: pl.price,
      yMin,
      yTop,
      yOf,
      plotL,
      plotW,
      plotT,
      plotH: priceH,
      color: theme.lineColor,
      dash: [2, 3],
      label: pl.label ?? undefined,
    })
  }

  const hasPastOrb = points.length > 0 && points[points.length - 1].time > 945
  if (hasPastOrb && opts.orbHigh && opts.orbHigh > 0) {
    drawHorizontalLevel(ctx, {
      price: opts.orbHigh,
      yMin,
      yTop,
      yOf,
      plotL,
      plotW,
      plotT,
      plotH: priceH,
      color: 'rgba(248, 113, 113, 0.45)',
      dash: [3, 2],
      label: 'H15',
    })
  }
  if (hasPastOrb && opts.orbLow && opts.orbLow > 0) {
    drawHorizontalLevel(ctx, {
      price: opts.orbLow,
      yMin,
      yTop,
      yOf,
      plotL,
      plotW,
      plotT,
      plotH: priceH,
      color: 'rgba(74, 222, 128, 0.45)',
      dash: [3, 2],
      label: 'L15',
    })
  }

  // --- Trade Markers (B / S / T) ------------------------------------------
  if (opts.trades && opts.trades.length > 0) {
    const chartDate = isStaleTrend
      ? opts.auction?.date
      : (opts.trend?.date || opts.auction?.date)
    drawTradePoints({
      ctx,
      trades: opts.trades,
      tradeDate: chartDate,
      xOf,
      yOf,
      plotL,
      plotW,
      plotT,
      priceH,
      useFullSpectrum,
      isGlobal,
      hoverSlot: opts.hoverSlot,
    })
  }
}
