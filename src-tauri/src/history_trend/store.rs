//! SQLite-backed persistent storage for multi-year historical intraday trends.

use std::path::PathBuf;
use tauri::AppHandle;

use crate::quote::types::DayTrend;

pub fn history_trend_root(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(crate::config::config_dir(app)?.join("history_trend"))
}

pub fn security_dir(app: &AppHandle, code: &str) -> Result<PathBuf, String> {
    Ok(history_trend_root(app)?.join(code.to_lowercase()))
}

/// Archive a batch of daily trends for a security into SQLite.
pub fn archive_days(app: &AppHandle, code: &str, days: &[DayTrend]) {
    if let Err(e) = crate::db::with_conn(app, |conn| {
        crate::db::history_repo::upsert_days(conn, code, days)
    }) {
        log::warn!(target: "SYSTEM", "归档历史分时至 SQLite 失败 ({code}): {e}");
    }
}

/// Retrieve all available historical dates for a security in chronological order (YYYY-MM-DD).
pub fn get_available_dates(app: &AppHandle, code: &str) -> Vec<String> {
    crate::db::with_conn(app, |conn| {
        crate::db::history_repo::get_available_dates(conn, code)
    })
    .unwrap_or_default()
}

/// Retrieve a single day's historical trend from SQLite.
pub fn get_day_trend(app: &AppHandle, code: &str, date_str: &str) -> Option<DayTrend> {
    crate::db::with_conn(app, |conn| {
        crate::db::history_repo::get_day_trend(conn, code, date_str)
    })
    .ok()
    .flatten()
}

/// Get history trend cache stats from SQLite: (total_bytes, total_days_count).
pub fn get_history_stats(app: &AppHandle) -> (u64, usize) {
    crate::db::with_conn(app, |conn| {
        crate::db::history_repo::get_history_stats(conn)
    })
    .unwrap_or((0, 0))
}

/// Clear all history trend records from SQLite and reclaim disk space via VACUUM.
pub fn clear_history(app: &AppHandle) -> Result<(), String> {
    crate::db::with_conn(app, crate::db::history_repo::clear_history)
}
