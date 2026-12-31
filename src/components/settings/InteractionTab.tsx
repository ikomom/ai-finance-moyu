import { For, Show } from 'solid-js'
import type { MiniWheelMode } from '../../types'
import { useSettings } from './SettingsContext'

const WHEEL_OPTIONS: { value: MiniWheelMode; label: string; desc: string }[] = [
  {
    value: 'off',
    label: '关闭',
    desc: '当前效果：画布区滚轮不切换周期；悬停顶部标签栏或标头价格区可滚轮切股。',
  },
  {
    value: 'multiday',
    label: '1~5日叠加',
    desc: '当前效果：向下滚轮依次展开 当日 → 2日 → 3日 → 4日 → 5日 分时，向上收回。',
  },
  {
    value: 'trend_kline',
    label: '分时↔日K',
    desc: '当前效果：在 当日分时 与 日K 之间直接互切。',
  },
  {
    value: 'cycle',
    label: '全周期',
    desc: '当前效果：按 当日分时 → 5日分时 → 日K → 周K 顺序逐级切换。',
  },
  {
    value: 'switch_stock',
    label: '组内切股',
    desc: '当前效果：在画布区滚动滚轮直接切换当前分组内的个股（含临时预览标签）。',
  },
]

export function InteractionTab() {
  const { form, setForm, hasNewBadge } = useSettings()

  const wheelMode = (): MiniWheelMode => form.miniWheelMode ?? 'off'
  const showSearch = (): boolean => form.miniShowSearch ?? true
  const wheelDesc = () =>
    WHEEL_OPTIONS.find((o) => o.value === wheelMode())?.desc ?? WHEEL_OPTIONS[0].desc

  return (
    <div class="tab-pane">
      <div class="seq-pane-head">
        <h2 class="seq-pane-title">交互偏好</h2>
      </div>

      <div class="seq-inset-label">
        <span>迷你图 · 滚轮与周期</span>
      </div>
      <div class="seq-inset-group">
        <div class="seq-row stack-narrow">
          <div class="seq-row-text">
            <div class="seq-row-title">
              行情区滚轮行为
              <Show when={hasNewBadge('interaction')}>
                <span class="new-pill">新</span>
              </Show>
            </div>
            <div class="seq-row-desc">顶部标签栏与标头价格区滚轮始终切股。</div>
          </div>
          <div class="seq-seg" role="group" aria-label="行情区滚轮行为">
            <For each={WHEEL_OPTIONS}>
              {(opt) => (
                <button
                  type="button"
                  classList={{ active: wheelMode() === opt.value }}
                  aria-pressed={wheelMode() === opt.value}
                  onClick={() => setForm('miniWheelMode', opt.value)}
                >
                  {opt.label}
                </button>
              )}
            </For>
          </div>
        </div>
        <div class="seq-row-note">{wheelDesc()}</div>
      </div>

      <div class="seq-inset-label">
        <span>迷你图 · 搜索与预览</span>
      </div>
      <div class="seq-inset-group">
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">
              显示右上角搜股框
              <Show when={hasNewBadge('interaction')}>
                <span class="new-pill">新</span>
              </Show>
            </div>
            <div class="seq-row-desc">
              关闭后隐藏搜索框，并清理已打开的临时预览标签。
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={showSearch()}
            aria-label="显示右上角搜股框"
            class="seq-switch"
            classList={{ on: showSearch() }}
            onClick={() => setForm('miniShowSearch', !showSearch())}
          />
        </div>
      </div>
    </div>
  )
}
