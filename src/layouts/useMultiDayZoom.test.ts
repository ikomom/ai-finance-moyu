// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot, createSignal } from 'solid-js'
import { STORAGE_KEY_TREND_SUBMODE } from '../components/FooterControls'
import type { DayTrend, MultiDayTrend, Trend } from '../types'
import type { MiniMode } from './MiniBody'
import {
  clampTrendDays,
  MAX_TREND_DAYS,
  MIN_TREND_DAYS,
  sliceMultiDayTrend,
  stepTrendDays,
  useMultiDayZoom,
} from './useMultiDayZoom'

function makeDay(date: string, prices: number[], preClose = 10): DayTrend {
  return {
    date,
    preClose,
    points: prices.map((price, idx) => ({
      time: 930 + idx,
      price,
      avgPrice: price,
      cumVolume: (idx + 1) * 100,
      cumAmount: (idx + 1) * 1000,
    })),
  }
}

describe('useMultiDayZoom pure helpers', () => {
  it('clamps day counts strictly within 1..5 and availableMax', () => {
    expect(clampTrendDays(0)).toBe(1)
    expect(clampTrendDays(1)).toBe(1)
    expect(clampTrendDays(3)).toBe(3)
    expect(clampTrendDays(5)).toBe(5)
    expect(clampTrendDays(8)).toBe(5)
    expect(clampTrendDays(5, 3)).toBe(3)
  })

  it('steps days down-to-expand and up-to-collapse within bounds', () => {
    expect(stepTrendDays(1, 100)).toBe(2)
    expect(stepTrendDays(2, 100)).toBe(3)
    expect(stepTrendDays(4, 100)).toBe(5)
    expect(stepTrendDays(5, 100)).toBe(5)
    expect(stepTrendDays(5, -100)).toBe(4)
    expect(stepTrendDays(2, -100)).toBe(1)
    expect(stepTrendDays(1, -100)).toBe(1)
    expect(stepTrendDays(3, 0)).toBe(3)
  })

  it('slices trailing N days in chronological left-to-right order', () => {
    const mt: MultiDayTrend = {
      code: 'sh600000',
      days: [
        makeDay('20261226', [10.3]),
        makeDay('20261224', [10.1]),
        makeDay('20261229', [10.5]),
        makeDay('20261225', [10.2]),
        makeDay('20261230', [10.6]),
      ],
    }

    const two = sliceMultiDayTrend(mt, 2)
    expect(two?.days.map((d) => d.date)).toEqual(['20261229', '20261230'])

    const three = sliceMultiDayTrend(mt, 3)
    expect(three?.days.map((d) => d.date)).toEqual(['20261226', '20261229', '20261230'])

    const five = sliceMultiDayTrend(mt, 5)
    expect(five?.days.map((d) => d.date)).toEqual([
      '20261224',
      '20261225',
      '20261226',
      '20261229',
      '20261230',
    ])
  })

  it('merges fresher live intraday points into the rightmost day', () => {
    const mt: MultiDayTrend = {
      code: 'sh600000',
      days: [makeDay('20261229', [10.1, 10.2]), makeDay('20261230', [10.3])],
    }
    const live: Trend = {
      code: 'sh600000',
      date: '20261230',
      preClose: 10.2,
      points: [
        { time: 930, price: 10.3, avgPrice: 10.3, cumVolume: 100, cumAmount: 1030 },
        { time: 931, price: 10.45, avgPrice: 10.38, cumVolume: 250, cumAmount: 2595 },
      ],
    }

    const sliced = sliceMultiDayTrend(mt, 2, live)
    expect(sliced?.days).toHaveLength(2)
    expect(sliced?.days[1].points).toHaveLength(2)
    expect(sliced?.days[1].points[1].price).toBe(10.45)
  })

  it('appends live today trend when multi-day cache ends at yesterday', () => {
    const mt: MultiDayTrend = {
      code: 'sh600000',
      days: [makeDay('20261226', [10.0]), makeDay('20261229', [10.2])],
    }
    const live: Trend = {
      code: 'sh600000',
      date: '2026-12-30',
      preClose: 10.2,
      points: [{ time: 930, price: 10.35, avgPrice: 10.35, cumVolume: 100, cumAmount: 1035 }],
    }

    const sliced = sliceMultiDayTrend(mt, 2, live)
    expect(sliced?.days.map((d) => d.date)).toEqual(['20261229', '20261230'])
    expect(sliced?.days[1].points[0].price).toBe(10.35)
  })
})

describe('useMultiDayZoom hook', () => {
  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEY_TREND_SUBMODE)
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-30T10:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('expands 1->2->3->4->5 on wheel down and collapses back to 1 on wheel up', () => {
    createRoot((dispose) => {
      const [mode, setMode] = createSignal<MiniMode>('trend')
      const clearHover = vi.fn()

      const zoom = useMultiDayZoom({
        activeMode: mode,
        setManualMode: setMode,
        isDrilling: () => false,
        availableDays: () => MAX_TREND_DAYS,
        onClearHover: clearHover,
        throttleMs: 100,
      })

      expect(zoom.trendDays()).toBe(MIN_TREND_DAYS)

      const fireWheel = (deltaY: number) => {
        const ev = new WheelEvent('wheel', { deltaY, cancelable: true })
        const stopProp = vi.spyOn(ev, 'stopPropagation')
        zoom.handleChartWheel(ev)
        return { ev, stopProp }
      }

      // 1 -> 2
      const r1 = fireWheel(120)
      expect(r1.ev.defaultPrevented).toBe(true)
      expect(r1.stopProp).toHaveBeenCalled()
      expect(zoom.trendDays()).toBe(2)
      expect(mode()).toBe('five_day')

      // Rapid wheel within throttle window is ignored
      vi.advanceTimersByTime(50)
      fireWheel(120)
      expect(zoom.trendDays()).toBe(2)

      // 2 -> 3 -> 4 -> 5 -> stays 5
      for (const expected of [3, 4, 5, 5]) {
        vi.advanceTimersByTime(150)
        fireWheel(120)
        expect(zoom.trendDays()).toBe(expected)
        expect(mode()).toBe('five_day')
      }

      // Collapse 5 -> 4 -> 3 -> 2 -> 1
      for (const expected of [4, 3, 2]) {
        vi.advanceTimersByTime(150)
        fireWheel(-120)
        expect(zoom.trendDays()).toBe(expected)
        expect(mode()).toBe('five_day')
      }

      vi.advanceTimersByTime(150)
      fireWheel(-120)
      expect(zoom.trendDays()).toBe(1)
      expect(mode()).toBe('trend')
      expect(clearHover).toHaveBeenCalled()

      dispose()
    })
  })

  it('yields wheel event in kline mode and during history drill-down', () => {
    createRoot((dispose) => {
      const [mode, setMode] = createSignal<MiniMode>('kline')
      const [drilling, setDrilling] = createSignal(false)

      const zoom = useMultiDayZoom({
        activeMode: mode,
        setManualMode: setMode,
        isDrilling: drilling,
        availableDays: () => MAX_TREND_DAYS,
        onClearHover: () => {},
      })

      const klineEv = new WheelEvent('wheel', { deltaY: 120, cancelable: true })
      zoom.handleChartWheel(klineEv)
      expect(klineEv.defaultPrevented).toBe(false)
      expect(zoom.trendDays()).toBe(1)

      setMode('trend')
      setDrilling(true)
      const drillEv = new WheelEvent('wheel', { deltaY: 120, cancelable: true })
      zoom.handleChartWheel(drillEv)
      expect(drillEv.defaultPrevented).toBe(false)
      expect(zoom.trendDays()).toBe(1)

      dispose()
    })
  })

  it('preserves multi-day count when switching to kline and back', () => {
    createRoot((dispose) => {
      const [mode, setMode] = createSignal<MiniMode>('trend')
      const zoom = useMultiDayZoom({
        activeMode: mode,
        setManualMode: setMode,
        isDrilling: () => false,
        availableDays: () => MAX_TREND_DAYS,
        onClearHover: () => {},
      })

      zoom.selectTrendDays(3)
      expect(mode()).toBe('five_day')
      expect(zoom.trendDays()).toBe(3)

      zoom.selectMode('kline')
      expect(mode()).toBe('kline')
      expect(zoom.trendDays()).toBe(3)

      zoom.selectMode('five_day')
      expect(mode()).toBe('five_day')
      expect(zoom.trendDays()).toBe(3)

      dispose()
    })
  })

  it('respects off, trend_kline, and cycle wheel modes', () => {
    createRoot((dispose) => {
      const [mode, setMode] = createSignal<MiniMode>('trend')
      const [period, setPeriod] = createSignal<'day' | 'week'>('day')

      const offZoom = useMultiDayZoom({
        activeMode: mode,
        setManualMode: setMode,
        isDrilling: () => false,
        availableDays: () => MAX_TREND_DAYS,
        onClearHover: () => {},
        wheelMode: () => 'off',
      })
      const evOff = new WheelEvent('wheel', { deltaY: 120, cancelable: true })
      offZoom.handleChartWheel(evOff)
      expect(evOff.defaultPrevented).toBe(false)
      expect(mode()).toBe('trend')

      const tkZoom = useMultiDayZoom({
        activeMode: mode,
        setManualMode: setMode,
        isDrilling: () => false,
        availableDays: () => MAX_TREND_DAYS,
        onClearHover: () => {},
        wheelMode: () => 'trend_kline',
        throttleMs: 0,
        klinePeriod: period,
        onSelectPeriod: (p) => setPeriod(p === 'week' ? 'week' : 'day'),
      })
      tkZoom.handleChartWheel(new WheelEvent('wheel', { deltaY: 120, cancelable: true }))
      expect(mode()).toBe('kline')
      expect(period()).toBe('day')
      tkZoom.handleChartWheel(new WheelEvent('wheel', { deltaY: -120, cancelable: true }))
      expect(mode()).toBe('trend')

      const cycZoom = useMultiDayZoom({
        activeMode: mode,
        setManualMode: setMode,
        isDrilling: () => false,
        availableDays: () => MAX_TREND_DAYS,
        onClearHover: () => {},
        wheelMode: () => 'cycle',
        throttleMs: 0,
        klinePeriod: period,
        onSelectPeriod: (p) => setPeriod(p === 'week' ? 'week' : 'day'),
      })
      cycZoom.handleChartWheel(new WheelEvent('wheel', { deltaY: 120, cancelable: true }))
      expect(mode()).toBe('five_day')
      cycZoom.handleChartWheel(new WheelEvent('wheel', { deltaY: 120, cancelable: true }))
      expect(mode()).toBe('kline')
      expect(period()).toBe('day')
      cycZoom.handleChartWheel(new WheelEvent('wheel', { deltaY: 120, cancelable: true }))
      expect(mode()).toBe('kline')
      expect(period()).toBe('week')
      cycZoom.handleChartWheel(new WheelEvent('wheel', { deltaY: -120, cancelable: true }))
      expect(period()).toBe('day')

      dispose()
    })
  })

  it('switches stocks in switch_stock mode regardless of trend or kline mode', () => {
    createRoot((dispose) => {
      const [mode, setMode] = createSignal<MiniMode>('trend')
      const onStepStock = vi.fn()
      const onClearHover = vi.fn()

      const zoom = useMultiDayZoom({
        activeMode: mode,
        setManualMode: setMode,
        isDrilling: () => false,
        availableDays: () => MAX_TREND_DAYS,
        onClearHover,
        wheelMode: () => 'switch_stock',
        throttleMs: 0,
        onStepStock,
      })

      zoom.handleChartWheel(new WheelEvent('wheel', { deltaY: 120, cancelable: true }))
      expect(onStepStock).toHaveBeenLastCalledWith(1)
      zoom.handleChartWheel(new WheelEvent('wheel', { deltaY: -120, cancelable: true }))
      expect(onStepStock).toHaveBeenLastCalledWith(-1)

      setMode('kline')
      zoom.handleChartWheel(new WheelEvent('wheel', { deltaY: 120, cancelable: true }))
      expect(onStepStock).toHaveBeenLastCalledWith(1)
      zoom.handleChartWheel(new WheelEvent('wheel', { deltaY: -120, cancelable: true }))
      expect(onStepStock).toHaveBeenLastCalledWith(-1)
      expect(onClearHover).toHaveBeenCalledTimes(4)

      dispose()
    })
  })
})
