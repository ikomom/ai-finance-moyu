import { For } from 'solid-js'
import { LAYOUTS, THEMES, VISIBILITIES, useSettings } from './SettingsContext'
import './AppearanceTab.css'

const SHORT_LAYOUT_LABELS: Record<string, string> = {
  bar: '数字条',
  mini: '迷你图',
  list: '列表',
  market: '大盘',
  global: '全球',
}

const SHORT_VIS_LABELS: Record<string, string> = {
  always: '常驻',
  hover: '悬停展开',
  dblclick: '双击展开',
  hotkey: '仅热键',
}

export function AppearanceTab() {
  const { form, setForm, say, sizesText } = useSettings()

  const activeTheme = () => form.theme ?? 'dark'
  const activeLayoutDesc = () => LAYOUTS.find((l) => l.value === form.layout)?.desc ?? ''
  const activeVisDesc = () => VISIBILITIES.find((v) => v.value === form.visibilityMode)?.desc ?? ''
  const activeThemeDesc = () => THEMES.find((t) => t.value === activeTheme())?.desc ?? ''

  return (
    <div class="tab-pane">
      <div class="seq-pane-head">
        <h2 class="seq-pane-title">外观悬浮</h2>
      </div>

      {/* 1. 视觉与形态 */}
      <div class="seq-inset-label">
        <span>视觉与形态</span>
      </div>
      <div class="seq-inset-group">
        <div class="seq-row stack-narrow">
          <div class="seq-row-text">
            <div class="seq-row-title">视觉主题</div>
            <div class="seq-row-desc">{activeThemeDesc()}</div>
          </div>
          <div class="seq-seg" role="group" aria-label="视觉主题">
            <For each={THEMES}>
              {(theme) => (
                <button
                  type="button"
                  classList={{ active: activeTheme() === theme.value }}
                  aria-pressed={activeTheme() === theme.value}
                  onClick={() => {
                    setForm('theme', theme.value)
                    say(`已应用「${theme.name}」皮肤，点击下方保存即可持久化`, 'ok')
                  }}
                >
                  {theme.name}
                </button>
              )}
            </For>
          </div>
        </div>

        <div class="seq-row stack-narrow">
          <div class="seq-row-text">
            <div class="seq-row-title">默认挂件形态</div>
            <div class="seq-row-desc">{activeLayoutDesc()}</div>
          </div>
          <div class="seq-seg" role="group" aria-label="默认挂件形态">
            <For each={LAYOUTS}>
              {(lay) => (
                <button
                  type="button"
                  classList={{ active: form.layout === lay.value }}
                  aria-pressed={form.layout === lay.value}
                  onClick={() => setForm('layout', lay.value)}
                >
                  {SHORT_LAYOUT_LABELS[lay.value] ?? lay.name}
                </button>
              )}
            </For>
          </div>
        </div>
      </div>

      {/* 2. 贴边收起与窗口尺寸 */}
      <div class="seq-inset-label">
        <span>贴边收起与窗口尺寸</span>
      </div>
      <div class="seq-inset-group">
        <div class="seq-row stack-narrow">
          <div class="seq-row-text">
            <div class="seq-row-title">显隐与贴边策略</div>
            <div class="seq-row-desc">{activeVisDesc()}</div>
          </div>
          <div class="seq-seg" role="group" aria-label="显隐与贴边策略">
            <For each={VISIBILITIES}>
              {(vis) => (
                <button
                  type="button"
                  classList={{ active: form.visibilityMode === vis.value }}
                  aria-pressed={form.visibilityMode === vis.value}
                  onClick={() => setForm('visibilityMode', vis.value)}
                >
                  {SHORT_VIS_LABELS[vis.value] ?? vis.name}
                </button>
              )}
            </For>
          </div>
        </div>

        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">窗口不透明度</div>
            <div class="seq-row-desc">办公防窥建议保持 75% ~ 92%。</div>
          </div>
          <div class="seq-opacity-ctrl">
            <input
              id="opacity"
              type="range"
              min="0.3"
              max="1"
              step="0.01"
              value={form.opacity}
              onInput={(e) => setForm('opacity', Number(e.currentTarget.value))}
            />
            <span>{Math.round(form.opacity * 100)}%</span>
          </div>
        </div>

        <div class="seq-row stack-narrow">
          <div class="seq-row-text">
            <div class="seq-row-title">已记忆窗口尺寸</div>
            <div class="seq-row-desc">{sizesText()}</div>
          </div>
          <button
            type="button"
            class="btn-ghost"
            style={{ padding: '4px 10px', 'font-size': '11.5px', 'border-radius': '7px' }}
            onClick={() => {
              setForm('layoutSizes', {})
              say('已重置各形态尺寸记忆，保存后生效', 'ok')
            }}
          >
            重置尺寸
          </button>
        </div>
      </div>
    </div>
  )
}
