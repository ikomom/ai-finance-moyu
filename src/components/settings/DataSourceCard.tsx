//! Full-width Sequoia Inset Grouped section for market data source and API key configuration.
//!
//! Complies with AGENTS.md §2 (fallback cascade), §11 (<=300 lines), and §15 (theme-adaptive).

import { createSignal, For, Show } from 'solid-js'
import { invoke } from '@tauri-apps/api/core'
import { useSettings } from './SettingsContext'

export function DataSourceCard() {
  const { form, setForm, sources, hasIwenCaiKey } = useSettings()
  const [isCleared, setIsCleared] = createSignal(false)
  const [inputValue, setInputValue] = createSignal('')

  const hasStoredKey = () => hasIwenCaiKey() && !isCleared()

  const handleInput = (val: string) => {
    setInputValue(val)
    setForm('iwencaiApiKey', val)
    if (val.trim()) setIsCleared(false)
  }

  const handleClear = () => {
    setInputValue('')
    setForm('iwencaiApiKey', '')
    setIsCleared(true)
  }

  const handleOpenConsole = async (e: MouseEvent) => {
    e.preventDefault()
    const url = 'https://fuyao.aicubes.cn/admin'
    try {
      await invoke('open_url', { url })
    } catch {
      window.open(url, '_blank')
    }
  }

  return (
    <>
      <div class="seq-inset-label">
        <span>行情数据源与 API</span>
      </div>
      <div class="seq-inset-group">
        <div class="seq-row stack-narrow">
          <div class="seq-row-text">
            <div class="seq-row-title">公开行情数据源</div>
          </div>
          <div class="seq-seg" role="group" aria-label="公开行情数据源">
            <For each={sources()}>
              {([value, label]) => (
                <button
                  type="button"
                  classList={{ active: form.dataSource === value }}
                  aria-pressed={form.dataSource === value}
                  onClick={() => setForm('dataSource', value)}
                >
                  {label}
                </button>
              )}
            </For>
          </div>
        </div>

        <div class="seq-row seq-api-row">
          <div class="seq-api-head">
            <div class="seq-api-status">
              <span class="seq-row-title">同花顺问财 API Key</span>
              <span class="seq-status-dot" classList={{ ok: hasStoredKey() }} aria-hidden="true" />
              <span class="seq-inset-hint">
                {hasStoredKey() ? '已配置' : '未配置 · 本地保底'}
              </span>
            </div>
            <a
              href="https://fuyao.aicubes.cn/admin"
              class="api-key-link"
              style={{ 'font-size': '11.5px', 'white-space': 'nowrap' }}
              onClick={handleOpenConsole}
            >
              获取 Key ↗
            </a>
          </div>
          <div class="seq-row-desc">
            用于拉取题材概念、资金排位、全市场全景与异动归因；未配置时自动使用本地保底，也支持
            FUYAO_API_KEY / IWENCAI_API_KEY 环境变量。
          </div>
          <div class="seq-api-controls">
            <input
              type="password"
              class="seq-api-input"
              value={inputValue()}
              placeholder={
                hasStoredKey()
                  ? '已安全保存（留空保持不变）'
                  : '输入同花顺 API Key (如 sk-fuyao-... 或问财 Token)'
              }
              onInput={(e) => handleInput(e.currentTarget.value)}
            />
            <Show when={hasStoredKey()}>
              <button
                type="button"
                class="btn-danger"
                style={{ padding: '5px 12px', 'font-size': '12px' }}
                onClick={handleClear}
              >
                清空
              </button>
            </Show>
          </div>
        </div>
      </div>
    </>
  )
}
