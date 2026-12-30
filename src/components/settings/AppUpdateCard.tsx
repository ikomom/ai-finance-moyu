//! App version and auto-updater card.
//!
//! Complies with AGENTS.md §11 (isolated component, <=300 lines).

import { Show } from 'solid-js'
import { useSettings } from './SettingsContext'

export function AppUpdateCard() {
  const {
    currentAppVersion,
    updateResult,
    updateCheckMsg,
    isCheckingUpdate,
    setIsUpdateModalOpen,
    handleOpenReleasePage,
    handleManualCheckUpdate,
  } = useSettings()

  return (
    <>
      <div class="seq-inset-label">
        <span>版本与更新</span>
        <span>正式发布通道</span>
      </div>
      <div class="seq-inset-group">
        <div class="seq-row stack-narrow">
          <div class="seq-row-text">
            <div class="seq-row-title">
              当前版本 <span class="mono" style={{ color: 'var(--seq-accent)' }}>v{currentAppVersion()}</span>
            </div>
            <Show when={updateCheckMsg()}>
              <div class="seq-row-desc">{updateCheckMsg()}</div>
            </Show>
          </div>
          <div style={{ display: 'flex', gap: '8px', 'flex-shrink': '0' }}>
            <button
              type="button"
              class="btn-ghost"
              onClick={() => void handleOpenReleasePage()}
            >
              发布页面
            </button>
            <button
              type="button"
              class="btn-primary"
              disabled={isCheckingUpdate()}
              onClick={() => {
                if (updateResult()?.hasUpdate) {
                  setIsUpdateModalOpen(true)
                } else {
                  void handleManualCheckUpdate()
                }
              }}
            >
              {isCheckingUpdate()
                ? '检查中…'
                : updateResult()?.hasUpdate
                  ? '查看新版'
                  : '检查更新'}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
