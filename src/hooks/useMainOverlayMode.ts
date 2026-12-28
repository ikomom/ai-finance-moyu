import { createSignal } from 'solid-js'
import type { MainOverlayMode } from '../types'

const STORAGE_KEY_MAIN_OVERLAY = 'kline_main_overlay_mode'

function readSavedOverlay(fallback?: MainOverlayMode): MainOverlayMode {
  try {
    const val = localStorage.getItem(STORAGE_KEY_MAIN_OVERLAY)
    if (val === 'ma' || val === 'expma') return val
  } catch {}
  return fallback === 'expma' ? 'expma' : 'ma'
}

/**
 * Local persistent toggle between simple MA and EXPMA on K-line main chart.
 * Falls back to `config.indicatorConfig.mainOverlay` when unset in localStorage.
 */
export function useMainOverlayMode(defaultMode?: () => MainOverlayMode | undefined) {
  const [overlayMode, setOverlayModeSignal] = createSignal<MainOverlayMode>(
    readSavedOverlay(defaultMode?.())
  )

  const setOverlayMode = (mode: MainOverlayMode) => {
    setOverlayModeSignal(mode)
    try {
      localStorage.setItem(STORAGE_KEY_MAIN_OVERLAY, mode)
    } catch {}
  }

  const toggleOverlayMode = () => {
    setOverlayMode(overlayMode() === 'expma' ? 'ma' : 'expma')
  }

  return { overlayMode, setOverlayMode, toggleOverlayMode }
}
