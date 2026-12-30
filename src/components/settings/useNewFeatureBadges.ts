import { createSignal } from 'solid-js'
import type { TabKey } from './settingsMeta'

const STORAGE_KEY = 'settings_seen_new_tabs_v1'

/** Tabs containing newly introduced features in the current release cycle. */
const ACTIVE_NEW_TABS: readonly TabKey[] = ['interaction', 'alerts', 'watchlist']

function loadSeenTabs(): Set<TabKey> {
  try {
    if (typeof localStorage === 'undefined') return new Set()
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((x): x is TabKey => typeof x === 'string'))
    }
  } catch {}
  return new Set()
}

function persistSeenTabs(seen: Set<TabKey>): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...seen]))
    }
  } catch {}
}

/**
 * Track per-tab "新" badges for newly added settings.
 * Badges remain visible while reading the tab and disappear after leaving it.
 */
export function useNewFeatureBadges() {
  const [seen, setSeen] = createSignal<Set<TabKey>>(loadSeenTabs())

  const hasNewBadge = (tab: TabKey): boolean => {
    return ACTIVE_NEW_TABS.includes(tab) && !seen().has(tab)
  }

  const markTabSeen = (tab: TabKey): void => {
    if (!ACTIVE_NEW_TABS.includes(tab) || seen().has(tab)) return
    const next = new Set(seen())
    next.add(tab)
    setSeen(next)
    persistSeenTabs(next)
  }

  return { hasNewBadge, markTabSeen }
}
