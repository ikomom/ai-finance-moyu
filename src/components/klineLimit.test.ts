import { describe, expect, it } from 'vitest'
import type { KLineBar } from '../types'
import { calcDailyLimitPrices, detectDailyLimitBar, resolveDailyLimitRatio } from './klineLimit'

function bar(date: string, open: number, close: number, high = Math.max(open, close), low = Math.min(open, close)): KLineBar {
  return { date, open, close, high, low, volume: 1000 }
}

describe('klineLimit — A-share daily K-line limit-board detection', () => {
  it('resolves exact board limit ratios matching exchange rules', () => {
    expect(resolveDailyLimitRatio('sh600000', '浦发银行')).toBe(0.10)
    expect(resolveDailyLimitRatio('sz000001', '平安银行')).toBe(0.10)
    expect(resolveDailyLimitRatio('sz300750', '宁德时代')).toBe(0.20)
    expect(resolveDailyLimitRatio('sh688981', '中芯国际')).toBe(0.20)
    expect(resolveDailyLimitRatio('bj830799', '艾融软件')).toBe(0.30)
    expect(resolveDailyLimitRatio('bj920001', '北交新股')).toBe(0.30)
    expect(resolveDailyLimitRatio('sh600123', '*ST测试')).toBe(0.05)

    // Excluded instruments: indices, global symbols, unrestricted N/C IPOs
    expect(resolveDailyLimitRatio('sh000001', '上证指数')).toBeNull()
    expect(resolveDailyLimitRatio('sz399006', '创业板指')).toBeNull()
    expect(resolveDailyLimitRatio('bj899050', '北证50')).toBeNull()
    expect(resolveDailyLimitRatio('usIXIC', '纳斯达克')).toBeNull()
    expect(resolveDailyLimitRatio('sh601234', 'N新股')).toBeNull()
    expect(resolveDailyLimitRatio('sz301234', 'C次新')).toBeNull()
  })

  it('rounds exchange limit prices accurately to 0.01 CNY', () => {
    // 平安银行 golden fixture: 9.45 -> 10.40 / 8.50 (matches market/tests.rs)
    expect(calcDailyLimitPrices(9.45, 0.10)).toEqual({ limitUp: 10.40, limitDown: 8.50 })
    expect(calcDailyLimitPrices(10.00, 0.10)).toEqual({ limitUp: 11.00, limitDown: 9.00 })
    expect(calcDailyLimitPrices(200.00, 0.20)).toEqual({ limitUp: 240.00, limitDown: 160.00 })
    expect(calcDailyLimitPrices(5.00, 0.05)).toEqual({ limitUp: 5.25, limitDown: 4.75 })
  })

  it('classifies daily limit-up and limit-down candles accurately including 一字板', () => {
    const prev = bar('2026-12-28', 9.20, 9.45)

    // Main board limit-up (9.45 -> 10.40)
    expect(
      detectDailyLimitBar({
        bar: bar('2026-12-29', 9.60, 10.40, 10.40, 9.55),
        prevBar: prev,
        code: 'sz000001',
        name: '平安银行',
        period: 'day',
      })
    ).toBe('limit_up')

    // 一字涨停
    expect(
      detectDailyLimitBar({
        bar: bar('2026-12-29', 10.40, 10.40, 10.40, 10.40),
        prevBar: prev,
        code: 'sz000001',
        name: '平安银行',
      })
    ).toBe('limit_up')

    // Main board limit-down (9.45 -> 8.50)
    expect(
      detectDailyLimitBar({
        bar: bar('2026-12-29', 9.10, 8.50, 9.15, 8.50),
        prevBar: prev,
        code: 'sz000001',
        name: '平安银行',
        period: 'day',
      })
    ).toBe('limit_down')

    // Near limit (+9.5%) must NOT false-trigger
    expect(
      detectDailyLimitBar({
        bar: bar('2026-12-29', 9.50, 10.35, 10.40, 9.50),
        prevBar: prev,
        code: 'sz000001',
        name: '平安银行',
        period: 'day',
      })
    ).toBeNull()
  })

  it('supports ChiNext 20%, BSE 30%, ST 5% and ignores non-daily K-line periods', () => {
    const gemPrev = bar('2026-12-28', 195, 200)
    expect(
      detectDailyLimitBar({
        bar: bar('2026-12-29', 210, 240),
        prevBar: gemPrev,
        code: 'sz300750',
        name: '宁德时代',
        period: 'day',
      })
    ).toBe('limit_up')

    // +10% on ChiNext is NOT a limit-up
    expect(
      detectDailyLimitBar({
        bar: bar('2026-12-29', 202, 220),
        prevBar: gemPrev,
        code: 'sz300750',
        name: '宁德时代',
        period: 'day',
      })
    ).toBeNull()

    // ST 5% limit-down
    expect(
      detectDailyLimitBar({
        bar: bar('2026-12-29', 4.90, 4.75),
        prevBar: bar('2026-12-28', 5.05, 5.00),
        code: 'sh600123',
        name: '*ST测试',
        period: 'day',
      })
    ).toBe('limit_down')

    // Non-daily periods (week / 60m) and intraday timestamps are excluded
    expect(
      detectDailyLimitBar({
        bar: bar('2026-12-29', 210, 240),
        prevBar: gemPrev,
        code: 'sz300750',
        name: '宁德时代',
        period: 'week',
      })
    ).toBeNull()
    expect(
      detectDailyLimitBar({
        bar: bar('2026-12-29 14:30', 210, 240),
        prevBar: gemPrev,
        code: 'sz300750',
        name: '宁德时代',
        period: 'day',
      })
    ).toBeNull()
  })
})
