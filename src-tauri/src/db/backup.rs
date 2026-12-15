//! Rolling online SQLite backups (`VACUUM INTO`), keeping the latest 3 copies.

use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

pub const MAX_BACKUPS: usize = 3;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub file_name: String,
    pub path: String,
    pub size_bytes: u64,
    pub backup_count: usize,
}

fn is_backup_db(path: &Path) -> bool {
    let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    name.starts_with("moyu-") && name.ends_with(".db")
}

/// Normalize `moyu-YYYYMMDD.db` -> `moyu-YYYYMMDD-000000` so daily backups
/// always sort older than same-day manual backups (`moyu-YYYYMMDD-HHMMSS`).
fn backup_sort_key(file_name: &str) -> String {
    let stem = file_name.strip_suffix(".db").unwrap_or(file_name);
    if stem.len() == 13 {
        format!("{stem}-000000")
    } else {
        stem.to_string()
    }
}

/// Remove oldest `moyu-*.db` files beyond `keep` and return the remaining count.
pub fn prune_backups(backups_dir: &Path, keep: usize) -> usize {
    let Ok(entries) = fs::read_dir(backups_dir) else {
        return 0;
    };
    let mut files: Vec<(String, PathBuf)> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.is_file() && is_backup_db(p))
        .filter_map(|p| {
            let name = p.file_name()?.to_str()?;
            Some((backup_sort_key(name), p))
        })
        .collect();

    files.sort_by(|a, b| b.0.cmp(&a.0));

    for (_, old_path) in files.iter().skip(keep) {
        let _ = fs::remove_file(old_path);
    }

    files.len().min(keep)
}

fn run_vacuum_into(conn: &Connection, target: &Path) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建备份目录失败: {e}"))?;
    }
    if target.exists() {
        let _ = fs::remove_file(target);
    }
    let target_str = target.to_string_lossy().to_string();
    conn.execute("VACUUM INTO ?1", params![target_str])
        .map_err(|e| format!("生成 SQLite 备份快照失败: {e}"))?;
    Ok(())
}

/// Create at most one daily rolling backup (`moyu-YYYYMMDD.db`) on startup.
pub fn maybe_daily_backup(conn: &Connection, backups_dir: &Path) -> Result<Option<PathBuf>, String> {
    let today = chrono::Local::now().format("%Y%m%d").to_string();
    let target = backups_dir.join(format!("moyu-{today}.db"));
    if target.exists() {
        return Ok(None);
    }
    run_vacuum_into(conn, &target)?;
    let count = prune_backups(backups_dir, MAX_BACKUPS);
    log::info!(
        target: "SYSTEM",
        "已自动生成每日数据库备份 {:?}（当前保留 {} 份）",
        target.file_name().unwrap_or_default(),
        count
    );
    Ok(Some(target))
}

/// Create an on-demand backup (`moyu-YYYYMMDD-HHMMSS.db`) and prune to latest 3.
pub fn create_manual_backup(conn: &Connection, backups_dir: &Path) -> Result<BackupInfo, String> {
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let file_name = format!("moyu-{stamp}.db");
    let target = backups_dir.join(&file_name);
    run_vacuum_into(conn, &target)?;
    let size_bytes = fs::metadata(&target).map(|m| m.len()).unwrap_or(0);
    let backup_count = prune_backups(backups_dir, MAX_BACKUPS);

    log::info!(
        target: "USER",
        "手动备份数据库成功: {} ({} 字节，当前保留 {} 份)",
        file_name,
        size_bytes,
        backup_count
    );

    Ok(BackupInfo {
        file_name,
        path: target.to_string_lossy().to_string(),
        size_bytes,
        backup_count,
    })
}
