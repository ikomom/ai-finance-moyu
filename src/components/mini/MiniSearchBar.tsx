//! Compact top-right stock search bar for Mini layout preview & quick-add.
//!
//! Shares backend `search_securities` with Settings WatchSearchBox, but clicking
//! a match opens an instant preview tab in Mini (or jumps to it if already in
//! watchlist), with a one-click `＋` button to add directly to watchlist.
//! Complies with AGENTS.md §11 (isolated module <=300 lines) and §15 (themes).

import { createSignal, For, onCleanup, onMount, Show } from 'solid-js'
import { Portal } from 'solid-js/web'
import { useBackInterceptor } from '../../services/backInterceptor'
import { searchSecurities } from '../../tauri'
import type { SearchResult, WatchItem } from '../../types'
import { sameCode, type PreviewStock } from './usePreviewTabs'
import './MiniSearchBar.css'

export interface MiniSearchBarProps {
  watchlist: WatchItem[]
  previewTabs: PreviewStock[]
  onSelectResult: (result: SearchResult) => void
  onQuickAdd?: (result: SearchResult) => void
}

function categoryClass(cat: string): string {
  switch (cat) {
    case '指数':
      return 'msb-cat-index'
    case 'ETF':
      return 'msb-cat-etf'
    case '北交':
      return 'msb-cat-bj'
    default:
      return 'msb-cat-ashare'
  }
}

export function MiniSearchBar(props: MiniSearchBarProps) {
  const [query, setQuery] = createSignal('')
  const [results, setResults] = createSignal<SearchResult[]>([])
  const [searching, setSearching] = createSignal(false)
  const [open, setOpen] = createSignal(false)
  const [focused, setFocused] = createSignal(false)
  const [highlighted, setHighlighted] = createSignal(0)
  const [dropdownStyle, setDropdownStyle] = createSignal<Record<string, string>>({})

  let wrapRef: HTMLDivElement | undefined
  let inputRef: HTMLInputElement | undefined
  let dropdownRef: HTMLDivElement | undefined
  let debounceTimer: number | undefined
  let searchSeq = 0

  const updateDropdownPos = () => {
    if (!wrapRef) return
    const rect = wrapRef.getBoundingClientRect()
    const width = Math.min(260, Math.max(200, window.innerWidth - 12))
    const left = Math.max(6, Math.min(rect.right - width, window.innerWidth - width - 6))
    const top = Math.min(rect.bottom + 4, window.innerHeight - 60)
    const maxHeight = Math.max(96, Math.min(210, window.innerHeight - top - 8))
    setDropdownStyle({
      position: 'fixed',
      top: `${top}px`,
      left: `${left}px`,
      width: `${width}px`,
      'max-height': `${maxHeight}px`,
    })
  }

  const closeDropdown = (blurInput = false) => {
    setOpen(false)
    if (blurInput) {
      setFocused(false)
      inputRef?.blur()
    }
  }

  useBackInterceptor(open, () => closeDropdown(true))

  onMount(() => {
    const onOutsideDown = (e: MouseEvent) => {
      const target = e.target as Node | null
      if (!target) return
      if (wrapRef?.contains(target) || dropdownRef?.contains(target)) return
      closeDropdown(false)
    }
    const onResize = () => {
      if (open()) updateDropdownPos()
    }
    window.addEventListener('mousedown', onOutsideDown, true)
    window.addEventListener('resize', onResize)
    onCleanup(() => {
      window.removeEventListener('mousedown', onOutsideDown, true)
      window.removeEventListener('resize', onResize)
      if (debounceTimer) window.clearTimeout(debounceTimer)
    })
  })

  const runSearch = async (trimmed: string): Promise<SearchResult[]> => {
    const seq = ++searchSeq
    setSearching(true)
    try {
      const res = await searchSecurities(trimmed)
      if (seq !== searchSeq) return []
      setResults(res)
      setHighlighted(0)
      updateDropdownPos()
      setOpen(true)
      return res
    } finally {
      if (seq === searchSeq) setSearching(false)
    }
  }

  const handleInput = (val: string) => {
    setQuery(val)
    if (debounceTimer) window.clearTimeout(debounceTimer)
    const trimmed = val.trim()
    if (!trimmed) {
      searchSeq++
      setResults([])
      setSearching(false)
      setOpen(false)
      return
    }
    setSearching(true)
    debounceTimer = window.setTimeout(() => {
      void runSearch(trimmed)
    }, 200)
  }

  const pickResult = (item: SearchResult) => {
    props.onSelectResult(item)
    setQuery('')
    setResults([])
    closeDropdown(true)
  }

  const handleKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation()
    const list = results()
    if (e.key === 'Escape') {
      e.preventDefault()
      closeDropdown(true)
      return
    }
    if (e.key === 'ArrowDown' && open() && list.length > 0) {
      e.preventDefault()
      setHighlighted((i) => (i + 1) % list.length)
      return
    }
    if (e.key === 'ArrowUp' && open() && list.length > 0) {
      e.preventDefault()
      setHighlighted((i) => (i - 1 + list.length) % list.length)
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      if (open() && list.length > 0) {
        const target = list[highlighted()] ?? list[0]
        if (target) pickResult(target)
      } else if (query().trim()) {
        void runSearch(query().trim()).then((res) => {
          if (res.length > 0) pickResult(res[0])
        })
      }
    }
  }

  const inWatchlist = (code: string) => props.watchlist.some((w) => sameCode(w.code, code))
  const inPreview = (code: string) => props.previewTabs.some((p) => sameCode(p.code, code))

  return (
    <div
      ref={wrapRef}
      class="mini-search-bar"
      classList={{ expanded: focused() || query().length > 0 || open() }}
      data-tauri-drag-region="none"
      onClick={() => inputRef?.focus()}
      onWheel={(e) => e.stopPropagation()}
    >
      <span class="mini-search-icon" aria-hidden="true">🔍</span>
      <input
        ref={inputRef}
        type="text"
        class="mini-search-input"
        spellcheck={false}
        autocomplete="off"
        placeholder="搜股..."
        title="输入代码、中文名称或拼音搜索并预览个股"
        value={query()}
        onFocus={() => {
          setFocused(true)
          if (query().trim() && results().length > 0) {
            updateDropdownPos()
            setOpen(true)
          }
        }}
        onBlur={() => setFocused(false)}
        onInput={(e) => handleInput(e.currentTarget.value)}
        onKeyDown={handleKeyDown}
      />
      <Show when={searching()}>
        <span class="mini-search-spinner" title="搜索中…">⏳</span>
      </Show>
      <Show when={query().length > 0 && !searching()}>
        <button
          type="button"
          class="mini-search-clear"
          title="清空搜索"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setQuery('')
            setResults([])
            setOpen(false)
            inputRef?.focus()
          }}
        >
          ×
        </button>
      </Show>

      <Show when={open()}>
        <Portal>
          <div
            ref={dropdownRef}
            class="mini-search-dropdown"
            style={dropdownStyle()}
            data-tauri-drag-region="none"
            onWheel={(e) => e.stopPropagation()}
          >
            <Show
              when={results().length > 0}
              fallback={
                <div class="mini-search-empty">
                  {searching() ? '搜索中…' : `未找到「${query().trim()}」相关标的`}
                </div>
              }
            >
              <div class="mini-search-list">
                <For each={results()}>
                  {(item, i) => {
                    const isWatch = () => inWatchlist(item.code)
                    const isPrev = () => inPreview(item.code)
                    const shortCode = () => item.code.replace(/^(sh|sz|bj)/i, '')
                    return (
                      <div
                        class="mini-search-item"
                        classList={{ highlighted: i() === highlighted() }}
                        onMouseEnter={() => setHighlighted(i())}
                        onClick={() => pickResult(item)}
                      >
                        <span class={`msb-cat ${categoryClass(item.category)}`}>{item.category}</span>
                        <span class="msb-name">{item.name}</span>
                        <span class="msb-code">{shortCode()}</span>
                        <span class="msb-actions">
                          <Show
                            when={isWatch()}
                            fallback={
                              <>
                                <span class="msb-tag" classList={{ 'in-preview': isPrev() }}>
                                  {isPrev() ? '预览中' : '预览'}
                                </span>
                                <Show when={props.onQuickAdd}>
                                  <button
                                    type="button"
                                    class="msb-add-btn"
                                    title="直接加入自选"
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      props.onQuickAdd?.(item)
                                      setQuery('')
                                      setResults([])
                                      closeDropdown(true)
                                    }}
                                  >
                                    ＋
                                  </button>
                                </Show>
                              </>
                            }
                          >
                            <span class="msb-tag in-watch">自选</span>
                          </Show>
                        </span>
                      </div>
                    )
                  }}
                </For>
              </div>
            </Show>
          </div>
        </Portal>
      </Show>
    </div>
  )
}
