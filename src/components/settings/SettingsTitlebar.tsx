import { getCurrentWindow } from '@tauri-apps/api/window'
import { inTauri } from '../../tauri'
import { BrandTrendIcon, WinControlIcon } from './SettingsIcons'

/**
 * Frameless 36px integrated titlebar matching macOS Sequoia Settings.
 * Left shows brand mark + `A股摸鱼 | 配置中心`; center is clean drag region;
 * right renders crisp 12x12 SVG minimize / maximize / close controls.
 */
export function SettingsTitlebar() {
  const withWindow = (action: (win: ReturnType<typeof getCurrentWindow>) => Promise<void>) => {
    if (!inTauri()) return
    try {
      void action(getCurrentWindow())
    } catch {}
  }

  const handleDragStart = (e: MouseEvent) => {
    if (e.buttons !== 1) return
    const target = e.target as HTMLElement | null
    if (target?.closest('.seq-tb-actions')) return
    withWindow((w) => w.startDragging())
  }

  const handleToggleMax = (e: MouseEvent) => {
    const target = e.target as HTMLElement | null
    if (target?.closest('.seq-tb-actions')) return
    withWindow((w) => w.toggleMaximize())
  }

  return (
    <header
      class="seq-titlebar"
      data-tauri-drag-region
      onMouseDown={handleDragStart}
      onDblClick={handleToggleMax}
    >
      <div class="seq-tb-left" data-tauri-drag-region>
        <span class="seq-tb-mark" aria-hidden="true">
          <BrandTrendIcon />
        </span>
        <span class="seq-tb-brand">A股摸鱼</span>
        <span class="seq-tb-sep" aria-hidden="true" />
        <span class="seq-tb-sub">配置中心</span>
      </div>

      <div class="seq-tb-actions">
        <button
          type="button"
          class="seq-tb-btn"
          title="最小化"
          aria-label="最小化"
          onClick={() => withWindow((w) => w.minimize())}
        >
          <WinControlIcon kind="min" />
        </button>
        <button
          type="button"
          class="seq-tb-btn"
          title="最大化"
          aria-label="最大化"
          onClick={() => withWindow((w) => w.toggleMaximize())}
        >
          <WinControlIcon kind="max" />
        </button>
        <button
          type="button"
          class="seq-tb-btn close"
          title="关闭"
          aria-label="关闭"
          onClick={() => withWindow((w) => w.close())}
        >
          <WinControlIcon kind="close" />
        </button>
      </div>
    </header>
  )
}
