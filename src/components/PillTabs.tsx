import { createEffect, Index, type JSX, Show } from 'solid-js'
import './PillTabs.css'

export interface PillTabItem {
  id: string | number
  label: string
  title?: string
  preview?: boolean
  onClose?: () => void
}

export interface PillTabsProps {
  items: PillTabItem[]
  selectedIndex: number
  onSelect: (index: number) => void
  onItemContextMenu?: (item: PillTabItem, index: number, event: MouseEvent) => void
  onWheel?: (event: WheelEvent) => void
  prefix?: JSX.Element
  suffix?: JSX.Element
  class?: string
}

/**
 * 迷你/看板通用的横向滚动胶囊标签栏 (自动边缘吸附对齐、连续切换即时定位).
 */
export function PillTabs(props: PillTabsProps) {
  let tabsContainerRef: HTMLDivElement | undefined
  const tabRefs: (HTMLElement | undefined)[] = []
  let lastScrollAt = 0

  const scrollToActiveTab = (idx: number, smooth: boolean = true) => {
    if (!tabsContainerRef) return
    const el = tabRefs[idx]
    if (!el) return

    const now = Date.now()
    const behavior: ScrollBehavior = smooth && now - lastScrollAt >= 220 ? 'smooth' : 'auto'
    lastScrollAt = now

    const containerRect = tabsContainerRef.getBoundingClientRect()
    const elRect = el.getBoundingClientRect()

    if (elRect.left < containerRect.left) {
      const diff = containerRect.left - elRect.left + 8
      tabsContainerRef.scrollBy({ left: -diff, behavior })
    } else if (elRect.right > containerRect.right) {
      const diff = elRect.right - containerRect.right + 8
      tabsContainerRef.scrollBy({ left: diff, behavior })
    }
  }

  createEffect(() => {
    const len = props.items.length
    if (tabRefs.length > len) tabRefs.length = len
  })

  createEffect(() => {
    const idx = props.selectedIndex
    requestAnimationFrame(() => {
      scrollToActiveTab(idx, true)
    })
  })

  return (
    <div
      class={`mini-tabs-bar ${props.class ?? ''}`}
      data-tauri-drag-region
      onWheel={(e) => props.onWheel?.(e)}
    >
      <Show when={props.prefix}>
        <div class="mini-tabs-prefix" data-tauri-drag-region="none">{props.prefix}</div>
      </Show>
      <div
        class="mini-tabs"
        ref={tabsContainerRef}
        data-tauri-drag-region
      >
        <Index each={props.items}>
          {(item, i) => (
            <Show
              when={item().preview && item().onClose}
              fallback={
                <button
                  ref={(el) => (tabRefs[i] = el)}
                  type="button"
                  class="mini-tab stock-tab"
                  classList={{ active: i === props.selectedIndex }}
                  onClick={() => props.onSelect(i)}
                  onContextMenu={(e) => {
                    if (props.onItemContextMenu) {
                      e.preventDefault()
                      e.stopPropagation()
                      props.onItemContextMenu(item(), i, e)
                    }
                  }}
                  title={item().title ?? item().label}
                >
                  {item().label}
                </button>
              }
            >
              <div
                ref={(el) => (tabRefs[i] = el)}
                role="button"
                tabIndex={0}
                class="mini-tab stock-tab preview-tab"
                classList={{ active: i === props.selectedIndex }}
                data-tauri-drag-region="none"
                onClick={() => props.onSelect(i)}
                onAuxClick={(e) => {
                  if (e.button === 1) {
                    e.preventDefault()
                    e.stopPropagation()
                    item().onClose?.()
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    props.onSelect(i)
                  }
                }}
                title={item().title ?? `${item().label}（预览标签页，中键或点×关闭）`}
              >
                <span class="preview-tab-dot" aria-hidden="true" />
                <span class="preview-tab-label">{item().label}</span>
                <button
                  type="button"
                  class="preview-tab-close"
                  title={`关闭「${item().label}」预览标签`}
                  onClick={(e) => {
                    e.stopPropagation()
                    item().onClose?.()
                  }}
                >
                  ×
                </button>
              </div>
            </Show>
          )}
        </Index>
      </div>
      <Show when={props.suffix}>
        <div class="mini-tabs-suffix" data-tauri-drag-region="none">{props.suffix}</div>
      </Show>
    </div>
  )
}
