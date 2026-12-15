//! Unit tests for SQLite persistence, lossless JSON migration, rolling backups,
//! and corruption self-healing (isolated per-test temp directories).

use std::fs;
use std::path::PathBuf;

use crate::history_trend::types::{day_trend_to_stored, YearArchive};
use crate::quote::types::{DayTrend, TrendPoint};
use crate::swing_engine::types::SwingAutoLog;

use super::{backup, history_repo, migrate, open_connection, portfolio_repo, swing_repo};

fn temp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!(
        "moyu_db_test_{}_{}_{}",
        name,
        std::process::id(),
        chrono::Local::now().timestamp_nanos_opt().unwrap_or(0)
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn test_portfolio_roundtrip_and_legacy_v1_migration() {
    let dir = temp_dir("portfolio");
    let legacy_json = r#"{
        "activeBrokerId": "auto_swing",
        "brokers": [{
            "id": "auto_swing",
            "name": "自动跟单",
            "initialCash": 100000.0,
            "availableCash": 90000.0,
            "feeConfig": {
                "preset": "vip_low",
                "stockRate": 0.0001,
                "stockMinFee": 0.5,
                "etfRate": 0.00005,
                "etfMinFee": 0.25,
                "bondRate": 0.00005,
                "stampDutyRate": 0.0005
            },
            "createdAt": "2026-12-01 09:30:00"
        }],
        "positions": [{
            "brokerId": "auto_swing",
            "code": "sh600522",
            "name": "中天科技",
            "shares": 500,
            "costPrice": 20.0,
            "updatedAt": "2026-12-01 14:50:00"
        }],
        "trades": [{
            "id": "tr_1",
            "brokerId": "auto_swing",
            "brokerName": "自动跟单",
            "code": "sh600522",
            "name": "中天科技",
            "action": "Buy",
            "price": 20.0,
            "shares": 500,
            "amount": 10000.0,
            "fee": 1.0,
            "timestamp": "2026-12-01 14:50:00"
        }]
    }"#;
    fs::write(dir.join("portfolio.json"), legacy_json).unwrap();

    let mut conn = open_connection(&dir.join("moyu.db")).unwrap();
    migrate::run_legacy_migrations(&mut conn, &dir, &dir);

    assert!(!dir.join("portfolio.json").exists(), "legacy file should be archived");
    assert!(dir.join("legacy_json_backup/portfolio.json").exists());

    let loaded = portfolio_repo::load_portfolio(&conn).unwrap();
    assert_eq!(loaded.active_broker_id.as_deref(), Some("auto_swing"));
    assert_eq!(loaded.brokers.len(), 1);
    assert_eq!(loaded.positions.len(), 1);
    assert_eq!(loaded.positions[0].shares, 500);
    assert_eq!(loaded.trades.len(), 1);
    assert_eq!(loaded.trades[0].id, "tr_1");

    // Re-running migration must be idempotent
    migrate::run_legacy_migrations(&mut conn, &dir, &dir);
    let loaded2 = portfolio_repo::load_portfolio(&conn).unwrap();
    assert_eq!(loaded2, loaded);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn test_swing_logs_permanent_retention_and_migration() {
    let dir = temp_dir("swing_logs");
    let logs = vec![
        SwingAutoLog {
            id: "sw_2".into(),
            timestamp: "12-15 10:00".into(),
            code: "sh600522".into(),
            name: "中天科技".into(),
            is_t0: false,
            action_label: "尾盘买入".into(),
            price: 20.5,
            shares: 200,
            pct_tier: 30,
            category: "filled".into(),
            status: "filled".into(),
            pnl: None,
            reason_lines: vec!["大盘偏强".into(), "板块共振".into(), "60m金叉".into()],
            skip_reason: None,
            snapshot: None,
        },
        SwingAutoLog {
            id: "sw_1".into(),
            timestamp: "12-14 14:40".into(),
            code: "sh600522".into(),
            name: "中天科技".into(),
            is_t0: false,
            action_label: "观察".into(),
            price: 20.1,
            shares: 0,
            pct_tier: 0,
            category: "alert".into(),
            status: "skipped".into(),
            pnl: None,
            reason_lines: vec!["早盘观察".into()],
            skip_reason: Some("T+1 等待尾盘".into()),
            snapshot: None,
        },
    ];
    fs::write(dir.join("swing_logs.json"), serde_json::to_string(&logs).unwrap()).unwrap();

    let mut conn = open_connection(&dir.join("moyu.db")).unwrap();
    migrate::run_legacy_migrations(&mut conn, &dir, &dir);

    assert!(!dir.join("swing_logs.json").exists());
    assert!(dir.join("legacy_json_backup/swing_logs.json").exists());

    // Insert 550 more logs to prove permanent retention (>500)
    for i in 0..550 {
        let mut item = logs[1].clone();
        item.id = format!("sw_extra_{i}");
        swing_repo::insert_log(&mut conn, &item).unwrap();
    }

    let total: i64 = conn
        .query_row("SELECT COUNT(*) FROM swing_logs", [], |r| r.get(0))
        .unwrap();
    assert_eq!(total, 552);

    let recent_500 = swing_repo::load_logs(&conn, 500).unwrap();
    assert_eq!(recent_500.len(), 500);
    assert_eq!(recent_500[0].id, "sw_extra_549");

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn test_history_trend_migration_stats_and_clear_vacuum() {
    let dir = temp_dir("history");
    let sec_dir = dir.join("history_trend/sh600522");
    fs::create_dir_all(&sec_dir).unwrap();

    let day = DayTrend {
        date: "2026-12-14".into(),
        pre_close: 20.0,
        points: vec![
            TrendPoint {
                time: 930,
                price: 20.1,
                cum_volume: 100.0,
                cum_amount: 201000.0,
                avg_price: 20.1,
            },
            TrendPoint {
                time: 931,
                price: 20.2,
                cum_volume: 200.0,
                cum_amount: 403000.0,
                avg_price: 20.15,
            },
        ],
    };
    let mut archive = YearArchive::new("sh600522".into(), 2026);
    archive.days.insert("20261214".into(), day_trend_to_stored(&day));
    fs::write(sec_dir.join("2026.json"), serde_json::to_string(&archive).unwrap()).unwrap();

    let mut conn = open_connection(&dir.join("moyu.db")).unwrap();
    migrate::run_legacy_migrations(&mut conn, &dir, &dir);

    assert!(!dir.join("history_trend").exists());
    assert!(dir.join("legacy_json_backup/history_trend/sh600522/2026.json").exists());

    let dates = history_repo::get_available_dates(&conn, "sh600522").unwrap();
    assert_eq!(dates, vec!["2026-12-14".to_string()]);

    let loaded_day = history_repo::get_day_trend(&conn, "sh600522", "2026-12-14").unwrap().unwrap();
    assert_eq!(loaded_day.points.len(), 2);
    assert!((loaded_day.pre_close - 20.0).abs() < 1e-6);

    let (bytes, count) = history_repo::get_history_stats(&conn).unwrap();
    assert!(bytes > 0);
    assert_eq!(count, 1);

    history_repo::clear_history(&mut conn).unwrap();
    let (bytes_after, count_after) = history_repo::get_history_stats(&conn).unwrap();
    assert_eq!(bytes_after, 0);
    assert_eq!(count_after, 0);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn test_daily_backup_and_3_copy_rotation() {
    let dir = temp_dir("backup");
    let backups_dir = dir.join("backups");
    let conn = open_connection(&dir.join("moyu.db")).unwrap();

    // Seed older daily + same-day manual backups to verify sort key normalization
    fs::create_dir_all(&backups_dir).unwrap();
    for name in [
        "moyu-20261201.db",
        "moyu-20261202.db",
        "moyu-20261203.db",
        "moyu-20261203-090000.db",
    ] {
        fs::write(backups_dir.join(name), b"old").unwrap();
    }

    let info = backup::create_manual_backup(&conn, &backups_dir).unwrap();
    assert_eq!(info.backup_count, 3);
    assert!(info.size_bytes > 0);
    assert!(!backups_dir.join("moyu-20261201.db").exists(), "oldest backup must be pruned");
    assert!(!backups_dir.join("moyu-20261202.db").exists(), "second oldest backup must be pruned");
    assert!(
        backups_dir.join("moyu-20261203-090000.db").exists(),
        "same-day manual backup must rank newer than daily backup"
    );
    assert!(backups_dir.join(&info.file_name).exists());

    // Consecutive swing log IDs within the same millisecond must remain distinct
    let id1 = crate::swing_engine::types::next_swing_log_id();
    let id2 = crate::swing_engine::types::next_swing_log_id();
    assert_ne!(id1, id2);

    let _ = fs::remove_dir_all(&dir);
}

#[test]
fn test_corrupt_db_self_heals_without_panic() {
    let dir = temp_dir("corrupt");
    let db_file = dir.join("moyu.db");
    fs::write(&db_file, b"not a valid sqlite database file at all").unwrap();

    let conn = open_connection(&db_file).unwrap();
    let check: String = conn.query_row("PRAGMA quick_check;", [], |r| r.get(0)).unwrap();
    assert_eq!(check.to_lowercase(), "ok");

    let has_corrupt_bak = fs::read_dir(&dir)
        .unwrap()
        .flatten()
        .any(|e| e.file_name().to_string_lossy().contains("moyu.corrupted."));
    assert!(has_corrupt_bak, "corrupt db must be quarantined, not deleted");

    let _ = fs::remove_dir_all(&dir);
}
