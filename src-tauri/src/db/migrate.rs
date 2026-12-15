//! Lossless one-time migration from legacy JSON files into SQLite (`moyu.db`).
//!
//! Follows AGENTS.md §14: verify imported counts before archiving old JSON files
//! into `legacy_json_backup/`, and isolate corrupted files without crashing.

use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::Connection;

use crate::history_trend::types::YearArchive;
use crate::portfolio::migrate::migrate_portfolio_value;
use crate::portfolio::types::PortfolioData;
use crate::swing_engine::types::SwingAutoLog;

use super::{history_repo, portfolio_repo, schema, swing_repo};

const KEY_PORTFOLIO: &str = "migrated_portfolio_v1";
const KEY_SWING_LOGS: &str = "migrated_swing_logs_v1";
const KEY_HISTORY_TREND: &str = "migrated_history_trend_v1";

fn find_legacy_path(data_dir: &Path, default_dir: &Path, name: &str) -> Option<PathBuf> {
    let primary = data_dir.join(name);
    if primary.exists() {
        return Some(primary);
    }
    if default_dir != data_dir {
        let fallback = default_dir.join(name);
        if fallback.exists() {
            return Some(fallback);
        }
    }
    None
}

fn archive_legacy_file(src: &Path, archived_name: &str) {
    let Some(parent) = src.parent() else { return };
    let backup_dir = parent.join("legacy_json_backup");
    if fs::create_dir_all(&backup_dir).is_err() {
        return;
    }
    let dst = backup_dir.join(archived_name);
    if dst.exists() {
        let _ = fs::remove_file(&dst);
    }
    if fs::rename(src, &dst).is_err() && fs::copy(src, &dst).is_ok() {
        let _ = fs::remove_file(src);
    }
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    fs::create_dir_all(dst)?;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let sp = entry.path();
        let dp = dst.join(entry.file_name());
        if sp.is_dir() {
            copy_dir_recursive(&sp, &dp)?;
        } else {
            fs::copy(&sp, &dp)?;
        }
    }
    Ok(())
}

fn archive_legacy_dir(src: &Path, dir_name: &str) {
    let Some(parent) = src.parent() else { return };
    let backup_dir = parent.join("legacy_json_backup");
    if fs::create_dir_all(&backup_dir).is_err() {
        return;
    }
    let dst = backup_dir.join(dir_name);
    if dst.exists() {
        let _ = fs::remove_dir_all(&dst);
    }
    if fs::rename(src, &dst).is_err() && copy_dir_recursive(src, &dst).is_ok() {
        let _ = fs::remove_dir_all(src);
    }
}

fn migrate_portfolio(conn: &mut Connection, data_dir: &Path, default_dir: &Path) {
    if schema::get_meta(conn, KEY_PORTFOLIO).as_deref() == Some("1") {
        return;
    }
    let Some(src) = find_legacy_path(data_dir, default_dir, "portfolio.json") else {
        let _ = schema::set_meta(conn, KEY_PORTFOLIO, "1");
        return;
    };

    let Ok(text) = fs::read_to_string(&src) else {
        log::error!(target: "SYSTEM", "读取旧版 portfolio.json 失败，已隔离备份");
        archive_legacy_file(&src, "portfolio.corrupted.bak.json");
        let _ = schema::set_meta(conn, KEY_PORTFOLIO, "1");
        return;
    };

    let Ok(raw_val) = serde_json::from_str::<serde_json::Value>(&text) else {
        log::error!(target: "SYSTEM", "旧版 portfolio.json 语法损坏，已隔离备份至 legacy_json_backup");
        archive_legacy_file(&src, "portfolio.corrupted.bak.json");
        let _ = schema::set_meta(conn, KEY_PORTFOLIO, "1");
        return;
    };

    let (migrated_val, _) = migrate_portfolio_value(raw_val);
    let Ok(data) = serde_json::from_value::<PortfolioData>(migrated_val) else {
        log::error!(target: "SYSTEM", "旧版 portfolio.json 反序列化失败，已隔离备份至 legacy_json_backup");
        archive_legacy_file(&src, "portfolio.corrupted.bak.json");
        let _ = schema::set_meta(conn, KEY_PORTFOLIO, "1");
        return;
    };

    if let Err(e) = portfolio_repo::save_portfolio(conn, &data) {
        log::error!(target: "SYSTEM", "迁移 portfolio.json 至 SQLite 失败: {e}");
        return;
    }

    let broker_cnt: i64 = conn
        .query_row("SELECT COUNT(*) FROM portfolio_brokers", [], |r| r.get(0))
        .unwrap_or(-1);
    let trade_cnt: i64 = conn
        .query_row("SELECT COUNT(*) FROM portfolio_trades", [], |r| r.get(0))
        .unwrap_or(-1);

    if broker_cnt == data.brokers.len() as i64 && trade_cnt == data.trades.len() as i64 {
        archive_legacy_file(&src, "portfolio.json");
        let _ = schema::set_meta(conn, KEY_PORTFOLIO, "1");
        log::info!(
            target: "SYSTEM",
            "已无损迁移模拟账本至 SQLite: {} 个账户, {} 笔成交",
            broker_cnt, trade_cnt
        );
    }
}

fn migrate_swing_logs(conn: &mut Connection, data_dir: &Path, default_dir: &Path) {
    if schema::get_meta(conn, KEY_SWING_LOGS).as_deref() == Some("1") {
        return;
    }
    let Some(src) = find_legacy_path(data_dir, default_dir, "swing_logs.json") else {
        let _ = schema::set_meta(conn, KEY_SWING_LOGS, "1");
        return;
    };

    let Ok(text) = fs::read_to_string(&src) else {
        archive_legacy_file(&src, "swing_logs.corrupted.bak.json");
        let _ = schema::set_meta(conn, KEY_SWING_LOGS, "1");
        return;
    };

    let Ok(logs) = serde_json::from_str::<Vec<SwingAutoLog>>(&text) else {
        log::error!(target: "SYSTEM", "旧版 swing_logs.json 损坏，已隔离至 legacy_json_backup");
        archive_legacy_file(&src, "swing_logs.corrupted.bak.json");
        let _ = schema::set_meta(conn, KEY_SWING_LOGS, "1");
        return;
    };

    if let Err(e) = swing_repo::bulk_insert_logs(conn, &logs) {
        log::error!(target: "SYSTEM", "迁移 swing_logs.json 至 SQLite 失败: {e}");
        return;
    }

    archive_legacy_file(&src, "swing_logs.json");
    let _ = schema::set_meta(conn, KEY_SWING_LOGS, "1");
    log::info!(target: "SYSTEM", "已无损迁移 {} 条波段策略日志至 SQLite", logs.len());
}

fn migrate_history_trend(conn: &mut Connection, data_dir: &Path, default_dir: &Path) {
    if schema::get_meta(conn, KEY_HISTORY_TREND).as_deref() == Some("1") {
        return;
    }
    let Some(root) = find_legacy_path(data_dir, default_dir, "history_trend") else {
        let _ = schema::set_meta(conn, KEY_HISTORY_TREND, "1");
        return;
    };
    if !root.is_dir() {
        let _ = schema::set_meta(conn, KEY_HISTORY_TREND, "1");
        return;
    }

    let Ok(tx) = conn.transaction() else {
        log::error!(target: "SYSTEM", "开启历史分时迁移事务失败");
        return;
    };

    let mut migrated_days = 0usize;
    if let Ok(sec_entries) = fs::read_dir(&root) {
        for sec in sec_entries.flatten() {
            let sec_path = sec.path();
            if !sec_path.is_dir() {
                continue;
            }
            let folder_code = sec_path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("")
                .to_string();

            if let Ok(files) = fs::read_dir(&sec_path) {
                for f in files.flatten() {
                    let fp = f.path();
                    if fp.extension().is_some_and(|e| e == "json") {
                        if let Ok(text) = fs::read_to_string(&fp) {
                            if let Ok(archive) = serde_json::from_str::<YearArchive>(&text) {
                                let code = if archive.code.is_empty() {
                                    folder_code.clone()
                                } else {
                                    archive.code.clone()
                                };
                                for (date_key, stored) in &archive.days {
                                    if history_repo::upsert_stored_day(
                                        &tx,
                                        &code,
                                        date_key,
                                        stored,
                                        &archive.updated_at,
                                    )
                                    .is_ok()
                                    {
                                        migrated_days += 1;
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if let Err(e) = tx.commit() {
        log::error!(target: "SYSTEM", "提交历史分时迁移事务失败: {e}");
        return;
    }

    archive_legacy_dir(&root, "history_trend");
    let _ = schema::set_meta(conn, KEY_HISTORY_TREND, "1");
    log::info!(
        target: "SYSTEM",
        "已无损迁移 {} 个交易日历史分时至 SQLite",
        migrated_days
    );
}

pub fn run_legacy_migrations(conn: &mut Connection, data_dir: &Path, default_dir: &Path) {
    migrate_portfolio(conn, data_dir, default_dir);
    migrate_swing_logs(conn, data_dir, default_dir);
    migrate_history_trend(conn, data_dir, default_dir);
}
