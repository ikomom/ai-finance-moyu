import { describe, expect, it } from 'vitest'
import {
  defaultSwingConfig,
  filterSwingLogs,
  inferIsT0,
  settlementBadgeText,
  swingBadgeTone,
} from './swingHelpers'

describe('swingHelpers', () => {
  it('provides sensible default config', () => {
    const cfg = defaultSwingConfig()
    expect(cfg.mode).toBe('off')
    expect(cfg.autoTrade).toBe(false)
    expect(cfg.maxBudget).toBe(20000)
    expect(cfg.stopLossPct).toBe(6)
    expect(cfg.winNotify).toBe(true)
  })

  it('distinguishes T+0 vs T+1 securities accurately', () => {
    expect(inferIsT0('sh600519')).toBe(false)
    expect(inferIsT0('sh510300')).toBe(false)
    expect(inferIsT0('sz159915')).toBe(false)
    expect(inferIsT0('sh513100')).toBe(true)
    expect(inferIsT0('sh518880')).toBe(true)
    expect(inferIsT0('sh113009')).toBe(true)
    expect(inferIsT0('sh510300', 't0')).toBe(true)
    expect(inferIsT0('sh513100', 't1')).toBe(false)
  })

  it('formats settlement pill and badge tones', () => {
    expect(settlementBadgeText('sh513100', 'auto')).toBe('自动识别：T+0 ⇄')
    expect(settlementBadgeText('sh510300', 't1')).toBe('手动指定：T+1 ⇄')
    expect(swingBadgeTone({ action: 'buy' } as any)).toBe('buy')
    expect(swingBadgeTone({ action: 'sell' } as any)).toBe('sell')
    expect(swingBadgeTone({ action: 'watch_buy' } as any)).toBe('warn')
    expect(swingBadgeTone({ action: 'locked' } as any)).toBe('muted')
  })

  it('filters swing logs by category accurately', () => {
    const logs = [
      { id: '1', category: 'filled', status: 'filled' },
      { id: '2', category: 'alert', status: 'filled' },
      { id: '3', category: 'blocked', status: 'skipped' },
      { id: '4', category: 'skipped', status: 'skipped' },
    ] as any[]
    expect(filterSwingLogs(logs, 'all')).toHaveLength(4)
    expect(filterSwingLogs(logs, 'filled').map((l) => l.id)).toEqual(['1'])
    expect(filterSwingLogs(logs, 'alert').map((l) => l.id)).toEqual(['2'])
    expect(filterSwingLogs(logs, 'blocked').map((l) => l.id)).toEqual(['3', '4'])
  })
})
