//! Environment behavior card (e.g. system autostart).
//!
//! Complies with AGENTS.md §11 (isolated component, <=300 lines).

import { useSettings } from './SettingsContext'

export function EnvironmentCard() {
  const { form, setForm } = useSettings()

  return (
    <>
      <div class="seq-inset-label">
        <span>启动行为</span>
      </div>
      <div class="seq-inset-group">
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">开机自动启动挂件</div>
            <div class="seq-row-desc">登录后在后台静默就绪。</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={form.autostart}
            aria-label="开机自动启动挂件"
            class="seq-switch"
            classList={{ on: form.autostart }}
            onClick={() => setForm('autostart', !form.autostart)}
          />
        </div>
      </div>
    </>
  )
}
