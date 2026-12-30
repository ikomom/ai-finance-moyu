import { describe, expect, it } from 'vitest'
import type { KLineBar } from '../types'
import { computeKLineExpma, diagnoseExpma } from './expma'
import { resolveIndicatorParams } from './indicators'

function makeBars(closes: number[]): KLineBar[] {
  return closes.map((close, idx) => ({
    date: `2026-12-${String((idx % 28) + 1).padStart(2, '0')}`,
    open: close,
    close,
    high: close + 0.5,
    low: close - 0.5,
    volume: 1000,
  }))
}

describe('computeKLineExpma', () => {
  it('computes standard exponential moving averages accurately', () => {
    const bars = makeBars([10, 11, 12, 13])
    computeKLineExpma(bars, [3, 5])
    // For period 3: k = 2/(3+1) = 0.5
    // i=0: 10
    // i=1: 10*0.5 + 11*0.5 = 10.5
    // i=2: 10.5*0.5 + 12*0.5 = 11.25
    // i=3: 11.25*0.5 + 13*0.5 = 12.125 -> 12.13
    expect(bars[0].exp1).toBe(10)
    expect(bars[1].exp1).toBe(10.5)
    expect(bars[2].exp1).toBe(11.25)
    expect(bars[3].exp1).toBe(12.13)

    // For period 5: k = 2/(5+1) = 1/3
    // i=0: 10, i=1: 10.3333 -> 10.33
    expect(bars[0].exp2).toBe(10)
    expect(bars[1].exp2).toBe(10.33)
  })

  it('handles empty bar list safely', () => {
    const bars: KLineBar[] = []
    computeKLineExpma(bars)
    expect(bars).toEqual([])
  })

  it('computes dynamic 4-line EXPMA into expmaValues and syncs exp1/exp2', () => {
    const bars = makeBars([10, 11, 12, 13, 14, 15])
    computeKLineExpma(bars, [3, 5, 10, 20])
    const last = bars[bars.length - 1]
    expect(last.expmaValues).toHaveLength(4)
    expect(last.expmaValues![0]).toBe(last.exp1)
    expect(last.expmaValues![1]).toBe(last.exp2)
    // Shorter period tracks rising close more closely than longer period
    expect(last.expmaValues![0]!).toBeGreaterThan(last.expmaValues![1]!)
    expect(last.expmaValues![1]!).toBeGreaterThan(last.expmaValues![2]!)
    expect(last.expmaValues![2]!).toBeGreaterThan(last.expmaValues![3]!)
  })

  it('handles single-line EXPMA cleanly in compute and diagnose', () => {
    const bars = makeBars([10, 11, 12, 13, 14])
    computeKLineExpma(bars, [5])
    expect(bars[4].expmaValues).toHaveLength(1)
    expect(bars[4].exp1).toBe(bars[4].expmaValues![0])
    expect(bars[4].exp2).toBeNull()
    const diag = diagnoseExpma(bars, 15, [5])
    expect(diag).not.toBeNull()
    expect(diag!.tone).toBe('bull')
    expect(diag!.fastPeriod).toBe(5)
    expect(diag!.slowPeriod).toBe(5)
  })
})

describe('diagnoseExpma', () => {
  it('detects bull alignment and pullback near fast line', () => {
    const closes = Array.from({ length: 40 }, (_, i) => 10 + i * 0.25)
    const bars = makeBars(closes)
    const diag = diagnoseExpma(bars, closes[closes.length - 1], [12, 50])
    expect(diag).not.toBeNull()
    expect(diag!.tone).toBe('bull')
    expect(diag!.status).toBe('多头排列')
    expect(diag!.fast).toBeGreaterThan(diag!.slow)
  })

  it('detects bear alignment and weak breakdown below slow line', () => {
    const closes = Array.from({ length: 40 }, (_, i) => 30 - i * 0.35)
    const bars = makeBars(closes)
    const diag = diagnoseExpma(bars, closes[closes.length - 1] - 1, [12, 50])
    expect(diag).not.toBeNull()
    expect(diag!.tone).toBe('bear')
    expect(diag!.status).toBe('空头排列')
    expect(diag!.hint).toContain('防守')
  })

  it('detects golden cross and death cross transitions', () => {
    const upCloses = [...Array(20).fill(20), ...Array(10).fill(18), 26]
    const golden = diagnoseExpma(makeBars(upCloses), 26, [3, 10])
    expect(golden?.status).toBe('金叉走强')

    const downCloses = [...Array(20).fill(10), ...Array(10).fill(12), 4]
    const death = diagnoseExpma(makeBars(downCloses), 4, [3, 10])
    expect(death?.status).toBe('死叉转弱')
  })

  it('detects flat convergence when prices stay unchanged', () => {
    const bars = makeBars(Array(15).fill(15))
    const diag = diagnoseExpma(bars, 15, [12, 50])
    expect(diag?.status).toBe('均线粘合')
    expect(diag?.tone).toBe('neutral')
  })
})

describe('resolveIndicatorParams EXPMA support', () => {
  it('returns preset EXPMA periods and defaults mainOverlay to ma for legacy configs', () => {
    const classic = resolveIndicatorParams(undefined, {
      preset: 'classic',
      ma: [5, 10, 20],
      macd: [12, 26, 9],
    })
    expect(classic.expma).toEqual([12, 50])
    expect(classic.mainOverlay).toBe('ma')

    const ultra = resolveIndicatorParams(
      { code: 'sh600000', indicatorMode: 'ultra_short' },
      { preset: 'classic', ma: [5, 10, 20], macd: [12, 26, 9], mainOverlay: 'expma' }
    )
    expect(ultra.expma).toEqual([5, 20])
    expect(ultra.mainOverlay).toBe('expma')

    const swing = resolveIndicatorParams({ code: 'sh600000', indicatorMode: 'swing' })
    expect(swing.expma).toEqual([12, 60])

    const custom = resolveIndicatorParams({
      code: 'sh600000',
      indicatorMode: 'custom',
      customExpma: [7, 25],
    })
    expect(custom.expma).toEqual([7, 25])
  })
})
