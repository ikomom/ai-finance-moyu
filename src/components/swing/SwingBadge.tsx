import { createSignal, onCleanup, Show } from 'solid-js'
import './SwingBadge.css'
import type { SwingSignal } from '../../types/swing'
import { swingBadgeTone } from './swingHelpers'

export interface SwingBadgeProps {
  signal?: SwingSignal | null
  name?: string
}

export function SwingBadge(props: SwingBadgeProps) {
  const [open, setOpen] = createSignal(false)
  let rootRef: HTMLSpanElement | undefined

  const sig = () => props.signal
  const visible = () => {
    const s = sig()
    return Boolean(s && s.action !== 'none' && s.badge)
  }

  const handleDocClick = (e: MouseEvent) => {
    if (open() && rootRef && !rootRef.contains(e.target as Node)) {
      setOpen(false)
    }
  }
  document.addEventListener('click', handleDocClick)
  onCleanup(() => document.removeEventListener('click', handleDocClick))

  return (
    <Show when={visible() && sig()}>
      {(s) => (
        <span
          ref={rootRef}
          class="swing-badge-wrap"
          onClick={(e) => {
            e.stopPropagation()
            setOpen((v) => !v)
          }}
        >
          <span
            class={`swing-badge tone-${swingBadgeTone(s())}`}
            title="点击查看波段与做 T 诊断"
          >
            {s().badge}
          </span>

          <Show when={open()}>
            <div class="swing-popover" onClick={(e) => e.stopPropagation()}>
              <div class="swing-pop-head">
                <span>
                  {props.name ?? s().code} · 建议份数 {s().suggestedPct}%
                </span>
                <span class="swing-pop-tag">{s().isT0 ? 'T+0' : 'T+1'}</span>
              </div>
              <div class="swing-pop-line">
                <strong>大盘与期货：</strong>
                {s().macroLine}
              </div>
              <div class="swing-pop-line">
                <strong>所属板块：</strong>
                {s().sectorLine}
              </div>
              <div class="swing-pop-line">
                <strong>技术与历史：</strong>
                {s().techLine}
              </div>
              <Show when={s().jevNote}>
                <div class="swing-pop-jev">{s().jevNote}</div>
              </Show>
            </div>
          </Show>
        </span>
      )}
    </Show>
  )
}
