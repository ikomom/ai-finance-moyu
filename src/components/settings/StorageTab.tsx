//! Storage & Cache Management Tab in Settings (summary strip + usage bar + deduped path).
//!
//! Complies with AGENTS.md §11 (isolated module, <=300 lines) and §15 (theme-adaptive).

import { createSignal, onMount, Show } from 'solid-js'
import {
  clearCacheCategory,
  fetchStorageStats,
  migrateStorageDir,
  openDataFolder,
  selectFolder,
} from '../../tauri'
import type { StorageStats } from '../../types'
import { DbBackupSection } from './DbBackupSection'
import { useSettings } from './SettingsContext'
import './StorageTab.css'

function fmtBytes(bytes: number): string {
  if (bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function StorageTab() {
  const { say } = useSettings()
  const [stats, setStats] = createSignal<StorageStats | null>(null)
  const [targetPath, setTargetPath] = createSignal('')
  const [showMigrate, setShowMigrate] = createSignal(false)
  const [loading, setLoading] = createSignal(false)
  const [migrating, setMigrating] = createSignal(false)

  const loadStats = async () => {
    setLoading(true)
    try {
      const s = await fetchStorageStats()
      if (s) {
        setStats(s)
        if (!targetPath()) setTargetPath(s.dataDir)
      }
    } finally {
      setLoading(false)
    }
  }

  onMount(() => {
    void loadStats()
  })

  const cleanableBytes = () => {
    const s = stats()
    if (!s) return 0
    return s.historyTrendSizeBytes + s.baselineCacheSizeBytes + s.logsSizeBytes + s.klineCacheSizeBytes
  }

  const barPct = (part: number) => {
    const total = (stats()?.historyTrendSizeBytes ?? 0) + (stats()?.logsSizeBytes ?? 0) + (stats()?.baselineCacheSizeBytes ?? 0)
    if (total <= 0 || part <= 0) return '0%'
    return `${Math.max(3, (part / total) * 100).toFixed(1)}%`
  }

  const handlePickFolder = async () => {
    const picked = await selectFolder()
    if (picked) setTargetPath(picked)
  }

  const handleMigrate = async () => {
    const target = targetPath().trim()
    const current = stats()?.dataDir
    if (!target) {
      say('目标目录路径不能为空', 'bad')
      return
    }
    if (target === current) {
      say('目标路径与当前路径相同，无需迁移', 'bad')
      return
    }
    if (!window.confirm(`确定将全部数据（${fmtBytes(stats()?.totalSizeBytes ?? 0)}）迁移至：\n${target}？`)) {
      return
    }
    setMigrating(true)
    say('正在迁移数据文件，请稍候…', '')
    try {
      const res = await migrateStorageDir(target)
      if (res.success) {
        say(`迁移成功：${res.fileCount} 个文件 (${fmtBytes(res.totalBytes)})`, 'ok')
        setShowMigrate(false)
        await loadStats()
      }
    } catch (e) {
      say(`数据迁移失败: ${e}`, 'bad')
    } finally {
      setMigrating(false)
    }
  }

  const handleClear = async (category: string, label: string) => {
    if (!window.confirm(`确定清除【${label}】吗？此操作不可逆。`)) return
    const ok = await clearCacheCategory(category)
    if (ok) {
      say(`已清理【${label}】`, 'ok')
      await loadStats()
    } else {
      say(`清理【${label}】失败`, 'bad')
    }
  }

  return (
    <div class="storage-pane">
      <div class="seq-pane-head" style={{ display: 'flex', 'align-items': 'center', 'justify-content': 'space-between', gap: '10px', 'flex-wrap': 'wrap' }}>
        <h2 class="seq-pane-title">存储缓存</h2>
        <div style={{ display: 'flex', gap: '6px' }}>
          <button type="button" class="btn-ghost" onClick={() => void loadStats()} disabled={loading()}>
            刷新占用
          </button>
          <button
            type="button"
            class="btn-danger"
            onClick={() => void handleClear('all_cache', '全部可再生缓存')}
          >
            一键清理缓存
          </button>
        </div>
      </div>

      {/* 顶部 3 项汇总指标 + 容量占比条 */}
      <div class="seq-storage-stats">
        <div class="seq-stat-box">
          <div class="seq-stat-k">总占用</div>
          <div class="seq-stat-v">{fmtBytes(stats()?.totalSizeBytes ?? 0)}</div>
        </div>
        <div class="seq-stat-box">
          <div class="seq-stat-k">可清理缓存</div>
          <div class="seq-stat-v">{fmtBytes(cleanableBytes())}</div>
        </div>
        <div class="seq-stat-box">
          <div class="seq-stat-k">历史分时天数</div>
          <div class="seq-stat-v">{stats()?.historyTrendDayCount ?? 0} 天</div>
        </div>
      </div>

      <div class="seq-usage-bar" title="蓝：历史分时 · 橙：运行日志 · 绿：保底缓存">
        <div class="seq-usage-seg-trend" style={{ width: barPct(stats()?.historyTrendSizeBytes ?? 0) }} />
        <div class="seq-usage-seg-log" style={{ width: barPct(stats()?.logsSizeBytes ?? 0) }} />
        <div class="seq-usage-seg-base" style={{ width: barPct(stats()?.baselineCacheSizeBytes ?? 0) }} />
      </div>

      {/* 目录与备份（路径只展示 1 次） */}
      <div class="seq-inset-label">
        <span>目录与备份</span>
        <span>{stats()?.isCustomDir ? '自定义目录' : '默认系统目录'}</span>
      </div>
      <div class="seq-inset-group" style={{ 'margin-bottom': '12px' }}>
        <div class="seq-row stack-narrow">
          <div class="seq-row-text">
            <div class="seq-row-title">数据根目录</div>
            <div class="seq-path-inline" title={stats()?.dataDir || ''}>
              {stats()?.dataDir || '正在检测…'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '6px', 'flex-shrink': '0' }}>
            <button type="button" class="btn-ghost" onClick={() => void openDataFolder()}>
              打开
            </button>
            <button type="button" class="btn-ghost" onClick={() => setShowMigrate((v) => !v)}>
              {showMigrate() ? '收起' : '迁移目录'}
            </button>
          </div>
        </div>
        <Show when={showMigrate()}>
          <div class="seq-row stack-narrow" style={{ background: 'var(--seq-group-sub)' }}>
            <input
              type="text"
              class="seq-hotkey-input"
              style={{ width: '100%', 'text-align': 'left', flex: '1' }}
              placeholder="输入或选择目标绝对路径 (如 D:\FinanceData)"
              value={targetPath()}
              onInput={(e) => setTargetPath(e.currentTarget.value)}
            />
            <div style={{ display: 'flex', gap: '6px', 'flex-shrink': '0' }}>
              <button type="button" class="btn-ghost" onClick={handlePickFolder}>
                浏览…
              </button>
              <button
                type="button"
                class="btn-primary"
                disabled={migrating() || loading()}
                onClick={handleMigrate}
              >
                {migrating() ? '迁移中…' : '确认迁移'}
              </button>
            </div>
          </div>
        </Show>
        <DbBackupSection onBackedUp={() => void loadStats()} />
      </div>

      {/* 缓存明细 */}
      <div class="seq-inset-label">
        <span>缓存明细</span>
        <span>自选、配置与账本不受清理影响</span>
      </div>
      <div class="seq-inset-group">
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">
              <span class="seq-ind-dot" style={{ background: '#3b82f6', 'margin-right': '6px' }} />
              历史分时归档
            </div>
            <div class="seq-row-desc">{stats()?.historyTrendDayCount ?? 0} 个单日 240 点分时</div>
          </div>
          <div class="seq-inline-unit">
            <span class="mono" style={{ color: 'var(--fg)' }}>{fmtBytes(stats()?.historyTrendSizeBytes ?? 0)}</span>
            <button type="button" class="btn-ghost" onClick={() => void handleClear('history_trend', '历史分时归档')}>
              清理
            </button>
          </div>
        </div>
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">
              <span class="seq-ind-dot" style={{ background: '#f59e0b', 'margin-right': '6px' }} />
              运行与审计日志
            </div>
            <div class="seq-row-desc">保留当前活跃会话日志</div>
          </div>
          <div class="seq-inline-unit">
            <span class="mono" style={{ color: 'var(--fg)' }}>{fmtBytes(stats()?.logsSizeBytes ?? 0)}</span>
            <button type="button" class="btn-ghost" onClick={() => void handleClear('logs', '归档日志文件')}>
              清理
            </button>
          </div>
        </div>
        <div class="seq-row">
          <div class="seq-row-text">
            <div class="seq-row-title">
              <span class="seq-ind-dot" style={{ background: '#10b981', 'margin-right': '6px' }} />
              离线行情保底缓存
            </div>
            <div class="seq-row-desc">弱网与秒开保底报价</div>
          </div>
          <div class="seq-inline-unit">
            <span class="mono" style={{ color: 'var(--fg)' }}>{fmtBytes(stats()?.baselineCacheSizeBytes ?? 0)}</span>
            <button type="button" class="btn-ghost" onClick={() => void handleClear('baseline', '离线行情保底缓存')}>
              重置
            </button>
          </div>
        </div>
        <Show when={(stats()?.aiModelsSizeBytes ?? 0) > 0}>
          <div class="seq-row">
            <div class="seq-row-text">
              <div class="seq-row-title">本地 AI 决策模型</div>
              <div class="seq-row-desc">已下载的离线模型权重</div>
            </div>
            <div class="seq-inline-unit">
              <span class="mono" style={{ color: 'var(--fg)' }}>{fmtBytes(stats()?.aiModelsSizeBytes ?? 0)}</span>
              <button type="button" class="btn-ghost" onClick={() => void handleClear('ai_models', '本地 AI 决策模型')}>
                清理
              </button>
            </div>
          </div>
        </Show>
      </div>
    </div>
  )
}
