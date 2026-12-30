//! Hotkey settings card for configuring global shortcuts.
//!
//! Complies with AGENTS.md §11 (isolated component, <=300 lines).

import { For } from 'solid-js'
import { HOTKEY_FIELDS, useSettings } from './SettingsContext'

export function HotkeySettingsCard() {
  const { form, setForm } = useSettings()

  return (
    <>
      <div class="seq-inset-label">
        <span>全局热键</span>
        <span>推荐 Ctrl+Alt 避免与输入法冲突</span>
      </div>
      <div class="seq-inset-group">
        <For each={HOTKEY_FIELDS}>
          {([key, label, desc]) => (
            <div class="seq-row stack-narrow">
              <div class="seq-row-text">
                <label class="seq-row-title" for={`key-${key}`}>
                  {label}
                </label>
                <div class="seq-row-desc">{desc}</div>
              </div>
              <input
                id={`key-${key}`}
                type="text"
                class="seq-hotkey-input"
                spellcheck={false}
                value={form.hotkeys[key]}
                onInput={(e) => setForm('hotkeys', key, e.currentTarget.value)}
              />
            </div>
          )}
        </For>
      </div>
    </>
  )
}
