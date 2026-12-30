// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { computeTrendSubchartLayout } from './trendSubchart'
import { computeFiveDayLayout } from './fiveDaySubchart'

describe('computeTrendSubchartLayout', () => {
  it('allocates full height to price in none mode', () => {
    const l = computeTrendSubchartLayout(8, 120, 'none')
    expect(l.hasVol).toBe(false)
    expect(l.hasMacd).toBe(false)
    expect(l.priceH).toBe(120)
    expect(l.volH).toBe(0)
    expect(l.macdH).toBe(0)
    expect(l.totalH).toBe(120)
  })

  it('stacks VOL above MACD without overlap in both mode', () => {
    const l = computeTrendSubchartLayout(8, 140, 'both')
    expect(l.hasVol).toBe(true)
    expect(l.hasMacd).toBe(true)
    expect(l.priceH).toBeGreaterThanOrEqual(34)
    expect(l.volH).toBeGreaterThanOrEqual(12)
    expect(l.macdH).toBeGreaterThanOrEqual(12)
    expect(l.volT).toBeGreaterThan(8 + l.priceH)
    expect(l.macdT).toBeGreaterThan(l.volT + l.volH)
    expect(l.totalH).toBe(l.macdT + l.macdH - 8)
  })

  it('matches single-pane split for vol-only and macd-only', () => {
    const v = computeTrendSubchartLayout(8, 120, 'vol')
    expect(v.hasVol).toBe(true)
    expect(v.hasMacd).toBe(false)
    expect(v.volH).toBeGreaterThan(0)
    expect(v.macdH).toBe(0)

    const m = computeTrendSubchartLayout(8, 120, 'macd')
    expect(m.hasVol).toBe(false)
    expect(m.hasMacd).toBe(true)
    expect(m.volH).toBe(0)
    expect(m.macdH).toBeGreaterThan(0)
    expect(m.macdT).toBe(v.volT)
  })
})

describe('computeFiveDayLayout', () => {
  it('stacks VOL and MACD cleanly in both mode and expands price in none mode', () => {
    const none = computeFiveDayLayout(160, 'none')
    expect(none.volHeight).toBe(0)
    expect(none.macdHeight).toBe(0)
    expect(none.mainHeight).toBeGreaterThan(120)

    const both = computeFiveDayLayout(160, 'both')
    expect(both.hasVol).toBe(true)
    expect(both.hasMacd).toBe(true)
    expect(both.volTop).toBeGreaterThan(both.mainBottom)
    expect(both.macdTop).toBeGreaterThan(both.volBottom)
    expect(both.macdBottom).toBe(both.bottomY)
  })
})
