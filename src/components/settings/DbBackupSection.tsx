//! SQLite rolling backup controls in StorageTab.
//!
//! Complies with AGENTS.md §11 (isolated <=300 lines) and §15 (reuses semantic classes).

import { createSignal } from 'solid-js'
import { backupDatabase, openBackupsFolder } from '../../tauri'
import { useSettings } from './SettingsContext'

interface DbBackupSectionProps {
  onBackedUp?: () => void
}

function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function DbBackupSection(props: DbBackupSectionProps) {
  const { say } = useSettings()
  const [backingUp, setBackingUp] = createSignal(false)

  const handleBackup = async () => {
    setBackingUp(true)
    try {
      const info = await backupDatabase()
      say(
        `备份成功：${info.fileName} (${fmtBytes(info.sizeBytes)}，当前保留 ${info.backupCount} 份)`,
        'ok'
      )
      props.onBackedUp?.()
    } catch (e) {
      say(`数据库备份失败: ${e}`, 'bad')
    } finally {
      setBackingUp(false)
    }
  }

  return (
    <div class="storage-card">
      <div class="storage-card-header">
        <div class="storage-card-title">
          <span>📦 数据库备份 (SQLite)</span>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            class="btn-ghost"
            onClick={() => void openBackupsFolder()}
            title="打开 backups 备份目录"
          >
            📂 打开备份目录
          </button>
          <button
            type="button"
            class="btn-primary"
            disabled={backingUp()}
            onClick={() => void handleBackup()}
          >
            {backingUp() ? '备份中…' : '立即备份'}
          </button>
        </div>
      </div>

      <div class="storage-hint-box">
        <span>
          🛡️ 模拟账本、波段策略日志与历史分时已存储于 moyu.db；每日首次启动自动生成压缩快照并滚动保留最新 3 份。
        </span>
      </div>
    </div>
  )
}
