import { createSignal } from 'solid-js'

export type SubchartIndicator = 'vol' | 'macd'
export type SubchartMode = 'none' | 'vol' | 'macd' | 'both'

const STORAGE_KEY = 'moyu_subchart_mode'

const VALID_MODES: ReadonlySet<string> = new Set(['none', 'vol', 'macd', 'both'])

export function hasSubchart(mode: SubchartMode | undefined, indicator: SubchartIndicator): boolean {
  const resolved = mode ?? 'vol'
  if (resolved === 'both') return true
  return resolved === indicator
}

export function toggleSubchartIndicator(
  current: SubchartMode,
  indicator: SubchartIndicator
): SubchartMode {
  const nextVol = indicator === 'vol' ? !hasSubchart(current, 'vol') : hasSubchart(current, 'vol')
  const nextMacd = indicator === 'macd' ? !hasSubchart(current, 'macd') : hasSubchart(current, 'macd')
  if (nextVol && nextMacd) return 'both'
  if (nextVol) return 'vol'
  if (nextMacd) return 'macd'
  return 'none'
}

/**
 * 集中管理副图多选模式 ('none' | 'vol' | 'macd' | 'both') 并持久化至 localStorage.
 */
export function useSubchartMode(defaultMode: SubchartMode = 'vol') {
  const initialMode = (): SubchartMode => {
    try {
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem(STORAGE_KEY)
        if (saved && VALID_MODES.has(saved)) {
          return saved as SubchartMode
        }
      }
    } catch {}
    return defaultMode
  }

  const [subchartMode, setSubchartModeSignal] = createSignal<SubchartMode>(initialMode())

  const persist = (mode: SubchartMode) => {
    setSubchartModeSignal(mode)
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, mode)
      }
    } catch {}
  }

  const toggleSubchart = (indicator: SubchartIndicator) => {
    persist(toggleSubchartIndicator(subchartMode(), indicator))
  }

  return {
    subchartMode,
    setSubchartMode: persist,
    toggleSubchart,
  }
}
