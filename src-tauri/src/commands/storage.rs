//! Tauri commands for storage stats, cache clearing, directory migration and historical trend.

use tauri::AppHandle;

use crate::history_trend;
use crate::quote::types::DayTrend;
use crate::storage::{self, MigrateResult, StorageStats};

#[tauri::command]
pub async fn backup_database(app: AppHandle) -> Result<crate::db::backup::BackupInfo, String> {
    tokio::task::spawn_blocking(move || storage::backup_database(&app))
        .await
        .map_err(|e| format!("存储任务执行失败: {e}"))?
}

#[tauri::command]
pub async fn open_backups_folder(app: AppHandle) -> Result<(), String> {
    storage::open_backups_folder(&app)
}

#[tauri::command]
pub async fn get_storage_stats(app: AppHandle) -> Result<StorageStats, String> {
    Ok(storage::get_storage_stats(&app))
}

#[tauri::command]
pub async fn clear_cache(app: AppHandle, category: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || storage::clear_cache(&app, &category))
        .await
        .map_err(|e| format!("存储任务执行失败: {e}"))?
}

#[tauri::command]
pub async fn migrate_data_dir(app: AppHandle, target: String) -> Result<MigrateResult, String> {
    tokio::task::spawn_blocking(move || storage::migrate_data_dir(&app, &target))
        .await
        .map_err(|e| format!("存储任务执行失败: {e}"))?
}

#[tauri::command]
pub async fn open_data_folder(app: AppHandle) -> Result<(), String> {
    storage::open_data_folder(&app)
}

#[tauri::command]
pub async fn select_folder() -> Result<Option<String>, String> {
    storage::select_folder()
}

#[tauri::command]
pub async fn get_available_history_dates(app: AppHandle, code: String) -> Result<Vec<String>, String> {
    let norm = crate::market::normalize_code(&code)?;
    Ok(history_trend::get_available_dates(&app, &norm))
}

#[tauri::command]
pub async fn get_historical_day_trend(
    app: AppHandle,
    code: String,
    date: String,
) -> Result<Option<DayTrend>, String> {
    let norm = crate::market::normalize_code(&code)?;
    Ok(history_trend::get_day_trend(&app, &norm, &date))
}
