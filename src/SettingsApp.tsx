import { createEffect, createSignal, For, onCleanup, onMount, Show } from 'solid-js'
import { getCurrentWindow } from '@tauri-apps/api/window'

import { UpdateModal } from './components/UpdateModal'
import { createLinearHistory } from './services/tabHistory'
import { setSkippedVersion } from './services/updater'
import {
  SettingsProvider,
  useSettings,
  TABS,
  TAB_GROUPS,
  type TabKey,
} from './components/settings/SettingsContext'
import { setupWidgetNavigation } from './utils/widgetInteraction'
import { WatchlistTab } from './components/settings/WatchlistTab'
import { AppearanceTab } from './components/settings/AppearanceTab'
import { InteractionTab } from './components/settings/InteractionTab'
import { AlertsTab } from './components/settings/AlertsTab'
import { PortfolioTab } from './components/settings/PortfolioTab'
import { AiDecisionTab } from './components/settings/AiDecisionTab'
import { SeatsTab } from './components/settings/SeatsTab'
import { StorageTab } from './components/settings/StorageTab'
import { SystemTab } from './components/settings/SystemTab'
import { LogsTab } from './components/settings/LogsTab'
import { SettingsTitlebar } from './components/settings/SettingsTitlebar'
import { SearchIcon, SettingsTabIcon } from './components/settings/SettingsIcons'
import './components/settings/sequoia.css'

function SettingsContent() {
  const {
    ready,
    activeTab,
    setActiveTab,
    hasNewBadge,
    markTabSeen,
    msg,
    currentAppVersion,
    updateResult,
    setUpdateResult,
    isCheckingUpdate,
    handleManualCheckUpdate,
    isUpdateModalOpen,
    setIsUpdateModalOpen,
    say,
    save,
  } = useSettings()

  const [navQuery, setNavQuery] = createSignal('')
  const tabHistory = createLinearHistory<TabKey>(activeTab())

  const switchTab = (next: TabKey) => {
    const prev = activeTab()
    if (next === prev) return
    markTabSeen(prev)
    setActiveTab(next)
  }

  createEffect(() => {
    tabHistory.push(activeTab())
  })

  const filteredTabs = () => {
    const q = navQuery().trim().toLowerCase()
    if (!q) return TABS
    return TABS.filter(
      (t) => t.label.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q)
    )
  }

  onMount(() => {
    const cleanupNav = setupWidgetNavigation({
      onBack: () => {
        const prev = tabHistory.back()
        if (prev) switchTab(prev)
      },
      onForward: () => {
        const next = tabHistory.forward()
        if (next) switchTab(next)
      },
    })
    onCleanup(cleanupNav)
  })

  return (
    <div id="settings-root">
      <SettingsTitlebar />

      <Show
        when={ready()}
        fallback={<div class="loading-state">{msg().text || '正在载入参数配置…'}</div>}
      >
        <div id="settings-layout">
          {/* Left Sequoia Grouped Sidebar */}
          <aside id="sidebar" class="seq-sidebar">
            <div class="seq-search-box">
              <SearchIcon />
              <input
                type="text"
                value={navQuery()}
                onInput={(e) => setNavQuery(e.currentTarget.value)}
                placeholder="筛选…"
                aria-label="筛选设置菜单"
              />
            </div>

            <nav class="sidebar-nav" aria-label="配置菜单">
              <Show
                when={filteredTabs().length > 0}
                fallback={<div class="seq-nav-empty">无匹配菜单</div>}
              >
                <Show
                  when={!navQuery().trim()}
                  fallback={
                    <For each={filteredTabs()}>
                      {(tab) => (
                        <button
                          type="button"
                          class="seq-nav-btn"
                          classList={{ active: activeTab() === tab.id }}
                          onClick={() => switchTab(tab.id)}
                        >
                          <SettingsTabIcon tab={tab.id} />
                          <span>{tab.label}</span>
                          <Show when={hasNewBadge(tab.id)}>
                            <span class="seq-nav-badge">新</span>
                          </Show>
                        </button>
                      )}
                    </For>
                  }
                >
                  <For each={TAB_GROUPS}>
                    {(grp) => (
                      <>
                        <div class="seq-grp-label">{grp.label}</div>
                        <For each={TABS.filter((t) => t.group === grp.id)}>
                          {(tab) => (
                            <button
                              type="button"
                              class="seq-nav-btn"
                              classList={{ active: activeTab() === tab.id }}
                              onClick={() => switchTab(tab.id)}
                            >
                              <SettingsTabIcon tab={tab.id} />
                              <span>{tab.label}</span>
                              <Show when={hasNewBadge(tab.id)}>
                                <span class="seq-nav-badge">新</span>
                              </Show>
                            </button>
                          )}
                        </For>
                      </>
                    )}
                  </For>
                </Show>
              </Show>
            </nav>
          </aside>

          {/* Right Main Content Panel */}
          <section id="main-panel">
            <div class="content-body">
              <Show when={activeTab() === 'watchlist'}>
                <WatchlistTab />
              </Show>
              <Show when={activeTab() === 'appearance'}>
                <AppearanceTab />
              </Show>
              <Show when={activeTab() === 'interaction'}>
                <InteractionTab />
              </Show>
              <Show when={activeTab() === 'alerts'}>
                <AlertsTab />
              </Show>
              <Show when={activeTab() === 'portfolio'}>
                <PortfolioTab />
              </Show>
              <Show when={activeTab() === 'ai'}>
                <AiDecisionTab />
              </Show>
              <Show when={activeTab() === 'seats'}>
                <SeatsTab />
              </Show>
              <Show when={activeTab() === 'storage'}>
                <StorageTab />
              </Show>
              <Show when={activeTab() === 'system'}>
                <SystemTab />
              </Show>
              <Show when={activeTab() === 'logs'}>
                <LogsTab />
              </Show>
            </div>
          </section>
        </div>

        {/* Unified 44px Bottom Bar (version + update + status + actions) */}
        <footer id="footer-bar" class="seq-footer">
          <div class="seq-footer-left">
            <div class="seq-footer-ver">
              <span>
                v{currentAppVersion()}
                <Show when={updateResult()?.hasUpdate}>
                  <span class="update-available-dot" title="有新版本可用" />
                </Show>
              </span>
              <button
                type="button"
                class="seq-ver-btn"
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
                    ? '发现新版'
                    : '检查更新'}
              </button>
            </div>
            <span class="seq-footer-sep" aria-hidden="true" />
            <div id="status-msg" class={msg().kind}>
              {msg().text}
            </div>
          </div>
          <div class="footer-btns">
            <button
              type="button"
              class="btn-ghost"
              onClick={() => void getCurrentWindow().close()}
            >
              关闭
            </button>
            <button
              type="button"
              class="btn-primary"
              disabled={!ready()}
              onClick={() => void save()}
            >
              保存并生效
            </button>
          </div>
        </footer>
      </Show>

      <UpdateModal
        isOpen={isUpdateModalOpen()}
        result={updateResult()}
        currentVersion={currentAppVersion()}
        onClose={() => setIsUpdateModalOpen(false)}
        onSkipVersion={(v) => {
          setSkippedVersion(v)
          setUpdateResult((prev) => (prev ? { ...prev, hasUpdate: false } : null))
          say(`已跳过版本 v${v}，可在设置面板中重新检查`, 'ok')
        }}
      />
    </div>
  )
}

export function Settings() {
  return (
    <SettingsProvider>
      <SettingsContent />
    </SettingsProvider>
  )
}
