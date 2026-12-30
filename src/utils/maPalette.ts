//! Moving average count limits, default color palette, and hex color helpers.
//!
//! Shared across Settings (`MaListEditor`), K-line rendering (`klineBarsOverlay`),
//! and indicator resolution (`indicators.ts`).

export const MIN_MA_COUNT = 1
export const MAX_MA_COUNT = 8

export const DEFAULT_MA_COLORS: readonly string[] = [
  '#f59e0b', // MA1 (琥珀金黄)
  '#c084fc', // MA2 (薰衣草紫)
  '#38bdf8', // MA3 (天蓝)
  '#fb7185', // MA4 (玫瑰粉)
  '#34d399', // MA5 (翡翠绿)
  '#94a3b8', // MA6 (石板灰)
  '#fb923c', // MA7 (亮橙)
  '#facc15', // MA8 (柠檬金)
]

export const DEFAULT_EXPMA_COLORS: readonly string[] = [
  '#f59e0b', // EXP1 (琥珀金黄)
  '#a855f7', // EXP2 (电光紫)
  '#38bdf8', // EXP3 (天蓝)
  '#fb7185', // EXP4 (玫瑰粉)
  '#34d399', // EXP5 (翡翠绿)
  '#94a3b8', // EXP6 (石板灰)
  '#fb923c', // EXP7 (亮橙)
  '#facc15', // EXP8 (柠檬金)
]

export const COMMON_MA_PERIODS: readonly number[] = [5, 10, 20, 30, 60, 120, 250, 3]
export const COMMON_EXPMA_PERIODS: readonly number[] = [12, 50, 5, 20, 60, 120, 250, 10]

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/

export function isValidHexColor(c?: string | null): c is string {
  return typeof c === 'string' && HEX_COLOR_RE.test(c.trim())
}

export function resolveMaColors(
  count: number,
  customColors?: ReadonlyArray<string> | null,
  palette: ReadonlyArray<string> = DEFAULT_MA_COLORS
): string[] {
  const n = Math.max(0, Math.min(MAX_MA_COUNT, count))
  const out: string[] = []
  for (let i = 0; i < n; i++) {
    const raw = customColors?.[i]
    out.push(
      isValidHexColor(raw)
        ? raw.trim().toLowerCase()
        : palette[i % palette.length]
    )
  }
  return out
}

export function resolveExpmaColors(
  count: number,
  customColors?: ReadonlyArray<string> | null
): string[] {
  return resolveMaColors(count, customColors, DEFAULT_EXPMA_COLORS)
}

export function nextSuggestedPeriod(
  existing: ReadonlyArray<number>,
  suggestions: ReadonlyArray<number> = COMMON_MA_PERIODS
): number {
  for (const p of suggestions) {
    if (!existing.includes(p)) return p
  }
  const max = existing.length > 0 ? Math.max(...existing) : 20
  return Math.min(250, max + 10)
}

export const nextSuggestedMaPeriod = (existing: ReadonlyArray<number>): number =>
  nextSuggestedPeriod(existing, COMMON_MA_PERIODS)
