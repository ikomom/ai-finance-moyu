//! System Settings Tab (2-column wide layout: Hotkeys | Autostart + Updates).
//!
//! Complies with AGENTS.md §11 (isolated module, <=300 lines).

import { HotkeySettingsCard } from './HotkeySettingsCard'
import { EnvironmentCard } from './EnvironmentCard'
import { AppUpdateCard } from './AppUpdateCard'
import './SystemTab.css'

export function SystemTab() {
  return (
    <div class="tab-pane">
      <div class="seq-pane-head">
        <h2 class="seq-pane-title">系统设置</h2>
      </div>
      <div class="seq-sys-grid">
        <div>
          <HotkeySettingsCard />
        </div>
        <div class="seq-sys-side">
          <EnvironmentCard />
          <AppUpdateCard />
        </div>
      </div>
    </div>
  )
}
