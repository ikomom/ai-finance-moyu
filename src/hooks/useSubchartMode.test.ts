// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { createRoot } from 'solid-js'
import {
  hasSubchart,
  toggleSubchartIndicator,
  useSubchartMode,
} from './useSubchartMode'

describe('useSubchartMode multi-select helpers', () => {
  beforeEach(() => {
    localStorage.removeItem('moyu_subchart_mode')
  })

  it('evaluates hasSubchart accurately across all four states', () => {
    expect(hasSubchart('vol', 'vol')).toBe(true)
    expect(hasSubchart('vol', 'macd')).toBe(false)
    expect(hasSubchart('macd', 'vol')).toBe(false)
    expect(hasSubchart('macd', 'macd')).toBe(true)
    expect(hasSubchart('both', 'vol')).toBe(true)
    expect(hasSubchart('both', 'macd')).toBe(true)
    expect(hasSubchart('none', 'vol')).toBe(false)
    expect(hasSubchart('none', 'macd')).toBe(false)
  })

  it('toggles VOL and MACD independently without forcing single-select', () => {
    expect(toggleSubchartIndicator('vol', 'macd')).toBe('both')
    expect(toggleSubchartIndicator('both', 'vol')).toBe('macd')
    expect(toggleSubchartIndicator('macd', 'macd')).toBe('none')
    expect(toggleSubchartIndicator('none', 'vol')).toBe('vol')
    expect(toggleSubchartIndicator('vol', 'vol')).toBe('none')
    expect(toggleSubchartIndicator('none', 'macd')).toBe('macd')
    expect(toggleSubchartIndicator('macd', 'vol')).toBe('both')
    expect(toggleSubchartIndicator('both', 'macd')).toBe('vol')
  })

  it('persists and restores multi-select state via localStorage', () => {
    createRoot((dispose) => {
      const hook = useSubchartMode('vol')
      expect(hook.subchartMode()).toBe('vol')

      hook.toggleSubchart('macd')
      expect(hook.subchartMode()).toBe('both')
      expect(localStorage.getItem('moyu_subchart_mode')).toBe('both')

      hook.toggleSubchart('vol')
      expect(hook.subchartMode()).toBe('macd')

      hook.toggleSubchart('macd')
      expect(hook.subchartMode()).toBe('none')
      expect(localStorage.getItem('moyu_subchart_mode')).toBe('none')

      dispose()
    })

    createRoot((dispose) => {
      const restored = useSubchartMode('vol')
      expect(restored.subchartMode()).toBe('none')
      dispose()
    })
  })
})
