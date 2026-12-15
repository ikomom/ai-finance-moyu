import type { SettlementOverride, SwingAutoLog, SwingConfig, SwingSignal } from '../../types/swing'

export type SwingLogFilter = 'all' | 'filled' | 'alert' | 'blocked'

export function filterSwingLogs(logs: SwingAutoLog[], filter: SwingLogFilter): SwingAutoLog[] {
  if (filter === 'all') return logs
  return logs.filter((l) => {
    const cat = l.category ?? (l.status === 'skipped' ? 'skipped' : 'filled')
    if (filter === 'blocked') return cat === 'blocked' || cat === 'skipped'
    return cat === filter
  })
}

export function defaultSwingConfig(): SwingConfig {
  return {
    mode: 'off',
    autoTrade: false,
    settlement: 'auto',
    sizingMode: 'jev_dynamic',
    maxBudget: 20_000,
    stopLossPct: 6,
    winNotify: true,
  }
}

export function inferIsT0(code: string, override: SettlementOverride = 'auto'): boolean {
  if (override === 't0') return true
  if (override === 't1') return false
  const clean = code.trim().toLowerCase()
  if (clean.startsWith('hk') || clean.startsWith('us')) return true
  const num = clean.replace(/^[a-z]+/, '')
  if (num.startsWith('11') || num.startsWith('12')) return true
  if (num.startsWith('511') || num.startsWith('1590') || num === '159650' || num === '159816') {
    return true
  }
  if (
    num.startsWith('518') ||
    ['159934', '159937', '159980', '159981', '159985'].includes(num)
  ) {
    return true
  }
  if (
    num.startsWith('513') ||
    num.startsWith('520') ||
    num.startsWith('1595') ||
    num.startsWith('1596') ||
    num.startsWith('1597') ||
    num === '159941'
  ) {
    return true
  }
  return false
}

export function settlementBadgeText(code: string, override: SettlementOverride = 'auto'): string {
  const isT0 = inferIsT0(code, override)
  const prefix = override === 'auto' ? '自动识别' : '手动指定'
  return `${prefix}：${isT0 ? 'T+0' : 'T+1'} ⇄`
}

export function swingBadgeTone(signal?: SwingSignal | null): 'buy' | 'sell' | 'warn' | 'muted' {
  if (!signal) return 'muted'
  switch (signal.action) {
    case 'buy':
      return 'buy'
    case 'sell':
    case 'stop_loss':
      return 'sell'
    case 'watch_buy':
      return 'warn'
    default:
      return 'muted'
  }
}
