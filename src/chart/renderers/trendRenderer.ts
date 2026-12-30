import { AVG, DOWN, UP, getChartTheme } from '../theme'
import { isValidAvg } from '../scale'
import type { UnifiedPricePoint } from './trendData'

export interface DrawTrendPriceOptions {
  ctx: CanvasRenderingContext2D
  points: UnifiedPricePoint[]
  preClose: number
  lastPrice?: number
  xOf: (slot: number) => number
  yOf: (price: number) => number
  yPre: number
  isIndex?: boolean
}

export function drawTrendPrice(
  opts: DrawTrendPriceOptions
): { lastX: number; lastY: number; priceColor: string } | null {
  const { ctx, points, preClose, lastPrice, xOf, yOf, yPre, isIndex } = opts
  if (points.length === 0) return null

  const theme = getChartTheme()
  const lastPt = points[points.length - 1]
  const currentPrice = lastPrice ?? lastPt.price
  const up = currentPrice >= preClose
  const priceColor = isIndex ? theme.indexWhite : (up ? UP : DOWN)
  const avgColor = isIndex ? theme.indexYellow : AVG

  const path = new Path2D()
  const fill = new Path2D()

  points.forEach((p, i) => {
    const x = xOf(p.slot)
    const y = yOf(p.price)
    if (i === 0) {
      path.moveTo(x, y)
      fill.moveTo(x, yPre)
      fill.lineTo(x, y)
    } else {
      path.lineTo(x, y)
      fill.lineTo(x, y)
    }
  })

  const lastX = xOf(lastPt.slot)
  fill.lineTo(lastX, yPre)
  fill.closePath()

  ctx.save()
  ctx.globalAlpha = 0.16
  ctx.fillStyle = priceColor
  ctx.fill(fill)
  ctx.restore()

  ctx.strokeStyle = priceColor
  ctx.lineWidth = 1.2
  ctx.lineJoin = 'round'
  ctx.stroke(path)

  // 均价线 / 指数领先黄线（遇到缺失或无效点时断开，不强行拉直线桥接）
  const avgPath = new Path2D()
  let inSegment = false
  let validAvgCount = 0
  for (let i = 0; i < points.length; i++) {
    const p = points[i]
    if (p.avgPrice && isValidAvg(p.avgPrice, preClose)) {
      const x = xOf(p.slot)
      const y = yOf(p.avgPrice)
      if (!inSegment) {
        avgPath.moveTo(x, y)
        inSegment = true
      } else {
        avgPath.lineTo(x, y)
      }
      validAvgCount++
    } else {
      inSegment = false
    }
  }
  if (validAvgCount >= 2) {
    ctx.strokeStyle = avgColor
    ctx.lineWidth = isIndex ? 1.2 : 1
    ctx.stroke(avgPath)
  }

  // 最新价格圆点及动态光晕 (Real-time live tick halo)
  const lastY = yOf(lastPt.price)
  ctx.save()
  ctx.fillStyle = priceColor
  ctx.globalAlpha = 0.25
  ctx.beginPath()
  ctx.arc(lastX, lastY, 4.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.beginPath()
  ctx.arc(lastX, lastY, 2, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  return { lastX, lastY, priceColor }
}
