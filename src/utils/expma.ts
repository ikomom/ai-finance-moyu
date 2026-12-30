//! Exponential Moving Average (EXPMA) computation and diagnostic helpers.
//!
//! Kept isolated from `indicators.ts` to respect the 300-line budget (AGENTS.md §11).

import type { KLineBar } from '../types'
import { MAX_MA_COUNT } from './maPalette'

export interface ExpmaDiagnosis {
  status: string
  tone: 'bull' | 'bear' | 'neutral'
  fast: number
  slow: number
  fastPeriod: number
  slowPeriod: number
  biasFastPct: number
  biasSlowPct: number
  hint: string
}

/**
 * 为 K 线序列计算 1~8 条指数平滑移动平均线 (EXPMA)。
 * 默认周期为 [12, 50]（与同花顺/通达信标准一致）。
 * 结果写入每根柱线的 `expmaValues`，并同步首两条至 `exp1`/`exp2` 保持兼容。
 */
export function computeKLineExpma(
  bars: KLineBar[],
  periods: ReadonlyArray<number> = [12, 50]
): void {
  const n = bars.length
  if (n === 0) return

  const raw = periods.length > 0 ? periods.slice(0, MAX_MA_COUNT) : [12, 50]
  const safePeriods = raw.map((p, idx) => Math.max(1, Math.round(p || (idx === 0 ? 12 : 50))))
  const ks = safePeriods.map((p) => 2 / (p + 1))
  const m = safePeriods.length
  const emas = new Array<number>(m).fill(bars[0].close)

  for (let i = 0; i < n; i++) {
    const c = bars[i].close
    const vals: Array<number | null> = new Array(m)
    for (let j = 0; j < m; j++) {
      emas[j] = i === 0 ? c : emas[j] * (1 - ks[j]) + c * ks[j]
      vals[j] = Math.round(emas[j] * 100) / 100
    }
    bars[i].expmaValues = vals
    bars[i].exp1 = vals[0] ?? null
    bars[i].exp2 = vals[1] ?? null
  }
}

/**
 * 诊断最新 K 线的 EXPMA 排列与现价偏离/支撑状态，供悬停气泡展示。
 * 当配置 2 条及以上时取首两条作为快/慢参考；单条配置时以现价与该条均线关系研判。
 */
export function diagnoseExpma(
  bars: KLineBar[],
  price: number,
  periods: ReadonlyArray<number> = [12, 50]
): ExpmaDiagnosis | null {
  if (!bars || bars.length === 0) return null

  const clean = periods.length > 0 ? periods : [12, 50]
  const pFast = Math.max(1, Math.round(clean[0] || 12))
  const isSingle = clean.length === 1
  const pSlow = isSingle ? pFast : Math.max(1, Math.round(clean[1] || 50))

  // Work on a lightweight copy so we never mutate caller's bar array unexpectedly
  const kFast = 2 / (pFast + 1)
  const kSlow = 2 / (pSlow + 1)
  let emaFast = bars[0].close
  let emaSlow = bars[0].close
  let prevFast = emaFast
  let prevSlow = emaSlow

  for (let i = 1; i < bars.length; i++) {
    prevFast = emaFast
    prevSlow = emaSlow
    const c = bars[i].close
    emaFast = emaFast * (1 - kFast) + c * kFast
    emaSlow = emaSlow * (1 - kSlow) + c * kSlow
  }

  const fast = Math.round(emaFast * 100) / 100
  const slow = Math.round(emaSlow * 100) / 100
  const refPrice = price > 0 ? price : bars[bars.length - 1].close
  const biasFastPct = fast > 0 ? ((refPrice - fast) / fast) * 100 : 0
  const biasSlowPct = slow > 0 ? ((refPrice - slow) / slow) * 100 : 0

  if (isSingle) {
    const tone: 'bull' | 'bear' | 'neutral' =
      biasFastPct > 0.3 ? 'bull' : biasFastPct < -0.3 ? 'bear' : 'neutral'
    const status = tone === 'bull' ? '均线上方' : tone === 'bear' ? '均线承压' : '贴近均线'
    const hint =
      tone === 'bull'
        ? `站稳 EXP${pFast} 上方，顺势观察`
        : tone === 'bear'
          ? `受制于 EXP${pFast} 压制，注意防守`
          : `围绕 EXP${pFast} 震荡选择方向`
    return {
      status,
      tone,
      fast,
      slow: fast,
      fastPeriod: pFast,
      slowPeriod: pFast,
      biasFastPct: Math.round(biasFastPct * 100) / 100,
      biasSlowPct: Math.round(biasFastPct * 100) / 100,
      hint,
    }
  }

  const hasCrossRef = bars.length >= 2
  const diff = emaFast - emaSlow
  const eps = slow > 0 ? slow * 0.0005 : 0.001

  let status = '均线粘合'
  let tone: 'bull' | 'bear' | 'neutral' = 'neutral'
  let hint = `关注 EXP${pFast}/EXP${pSlow} 方向选择`

  if (hasCrossRef && prevFast <= prevSlow && emaFast > emaSlow) {
    status = '金叉走强'
    tone = 'bull'
    hint = `快线上穿慢线，关注回踩 EXP${pFast} 确认`
  } else if (hasCrossRef && prevFast >= prevSlow && emaFast < emaSlow) {
    status = '死叉转弱'
    tone = 'bear'
    hint = `快线下穿慢线，反抽 EXP${pFast} 注意减仓`
  } else if (diff > eps) {
    status = '多头排列'
    tone = 'bull'
    if (biasFastPct >= -1.5 && biasFastPct <= 2.0) {
      hint = `回踩 EXP${pFast} 支撑附近`
    } else if (refPrice < slow) {
      hint = `短线跌破 EXP${pSlow}，注意承接`
    } else {
      hint = `站稳 EXP${pSlow} 上方，顺势持有`
    }
  } else if (diff < -eps) {
    status = '空头排列'
    tone = 'bear'
    if (refPrice < slow * 0.985) {
      hint = `处于 EXP${pSlow} 下方，谨慎防守`
    } else if (biasFastPct > 0) {
      hint = `反抽至 EXP${pFast} 上方，留意压力`
    } else {
      hint = `受制于 EXP${pFast} 压制，多看少动`
    }
  }

  return {
    status,
    tone,
    fast,
    slow,
    fastPeriod: pFast,
    slowPeriod: pSlow,
    biasFastPct: Math.round(biasFastPct * 100) / 100,
    biasSlowPct: Math.round(biasSlowPct * 100) / 100,
    hint,
  }
}
