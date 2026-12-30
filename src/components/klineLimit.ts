//! Daily K-line A-share limit-up / limit-down detection.
//!
//! Mirrors backend `market::calculate_limit_prices` (AGENTS.md §16):
//! - Main board (`sh60*`, `sz00*`): ±10%
//! - ChiNext (`sz30*`) & STAR (`sh68*`): ±20%
//! - Beijing Stock Exchange (`bj8*`, `bj43*`, `bj92*`): ±30%
//! - ST stocks (`name` contains "ST"): ±5%
//! Indices, global symbols, N/C IPO stocks, and non-daily periods are excluded.

import { isIndexCode, type KLineBar } from '../types'

export type DailyLimitKind = 'limit_up' | 'limit_down'

const PRICE_EPSILON = 0.005

/**
 * Determine A-share daily price limit ratio for a security, or `null` if
 * price limits do not apply (indices, global markets, N/C unrestricted IPOs).
 */
export function resolveDailyLimitRatio(code?: string, name?: string): number | null {
  if (!code) return null
  const c = code.trim().toLowerCase()
  if (!c || isIndexCode(c)) return null
  if (!(c.startsWith('sh') || c.startsWith('sz') || c.startsWith('bj'))) return null

  const cleanName = (name ?? '').trim().toUpperCase()
  // Exclude unrestricted IPO trading days (N = day 1, C = days 2..5)
  if (cleanName.startsWith('N') || cleanName.startsWith('C')) return null

  if (c.startsWith('bj8') || c.startsWith('bj43') || c.startsWith('bj92')) return 0.30
  if (c.startsWith('sz30') || c.startsWith('sh68')) return 0.20
  if (cleanName.includes('ST')) return 0.05
  if (c.startsWith('sh60') || c.startsWith('sz00')) return 0.10
  return null
}

/**
 * Exact exchange-rounded upper and lower limit prices (rounded to 0.01 CNY).
 */
export function calcDailyLimitPrices(
  preClose: number,
  ratio: number
): { limitUp: number; limitDown: number } | null {
  if (!Number.isFinite(preClose) || preClose <= 0 || ratio <= 0) return null
  const limitUp = Math.round(preClose * (1 + ratio) * 100) / 100
  const limitDown = Math.round(preClose * (1 - ratio) * 100) / 100
  return { limitUp, limitDown }
}

/**
 * Classify whether a daily K-line bar closed at limit-up or limit-down.
 * Strictly active only for daily K-line (`!period || period === 'day'`).
 */
export function detectDailyLimitBar(params: {
  bar: KLineBar
  prevBar?: KLineBar | null
  fallbackPreClose?: number | null
  code?: string
  name?: string
  period?: string
}): DailyLimitKind | null {
  const { bar, prevBar, fallbackPreClose, code, name, period } = params
  if (period && period !== 'day') return null
  // Guard against minute-level timestamp dates (e.g. "2026-10-30 14:30")
  if (bar.date.includes(':') || bar.date.includes(' ')) return null

  const ratio = resolveDailyLimitRatio(code, name)
  if (ratio == null) return null

  const preClose = prevBar && prevBar.close > 0 ? prevBar.close : (fallbackPreClose ?? 0)
  const limits = calcDailyLimitPrices(preClose, ratio)
  if (!limits) return null

  if (bar.close >= limits.limitUp - PRICE_EPSILON) return 'limit_up'
  if (bar.close <= limits.limitDown + PRICE_EPSILON) return 'limit_down'
  return null
}
