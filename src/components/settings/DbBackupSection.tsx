//! SQLite rolling backup row inside StorageTab's directory & backup group.
//!
//! Complies with AGENTS.md §11 (isolated <=300 lines) and §15 (semantic tokens).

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
    <div class="seq-row stack-narrow">
      <div class="seq-row-text">
        <div class="seq-row-title">数据库滚动备份（SQLite）</div>
        <div class="seq-row-desc">每日首次启动自动快照，滚动保留最新 3 份。</div>
      </div>
      <div style={{ display: 'flex', gap: '6px', 'flex-shrink': '0' }}>
        <button
          type="button"
          class="btn-ghost"
          onClick={() => void openBackupsFolder()}
          title="打开 backups 备份目录"
        >
          打开目录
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
  )
}
