//! SQLite repository for daily historical intraday trends.

use rusqlite::{params, Connection, OptionalExtension, Transaction};

use crate::history_trend::types::{day_trend_to_stored, stored_to_day_trend, StoredDayTrend};
use crate::quote::types::DayTrend;

pub fn normalize_trade_date(date_str: &str) -> Option<String> {
    let clean = date_str.replace('-', "");
    if clean.len() < 8 {
        return None;
    }
    Some(clean[..8].to_string())
}

pub fn format_trade_date(key: &str) -> String {
    if key.len() == 8 {
        format!("{}-{}-{}", &key[..4], &key[4..6], &key[6..8])
    } else {
        key.to_string()
    }
}

pub fn upsert_stored_day(
    tx: &Transaction<'_>,
    code: &str,
    trade_date: &str,
    stored: &StoredDayTrend,
    updated_at: &str,
) -> Result<(), String> {
    let norm_code = code.trim().to_lowercase();
    let Some(key) = normalize_trade_date(trade_date) else {
        return Ok(());
    };

    let existing: Option<(i64, i64)> = tx
        .query_row(
            "SELECT complete, point_count FROM history_trend_days WHERE code = ?1 AND trade_date = ?2",
            params![norm_code, key],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .optional()
        .map_err(|e| format!("查询历史分时记录失败: {e}"))?;

    if let Some((ext_complete, ext_count)) = existing {
        let ext_complete_b = ext_complete != 0;
        let new_count = stored.point_count as i64;
        if ext_complete_b && !stored.complete && new_count < ext_count {
            return Ok(());
        }
        if ext_count == new_count && ext_complete_b == stored.complete {
            return Ok(());
        }
    }

    let rows_json = serde_json::to_string(&stored.rows)
        .map_err(|e| format!("序列化历史分时点失败: {e}"))?;

    tx.execute(
        "INSERT INTO history_trend_days
         (code, trade_date, pre_close, point_count, complete, rows_json, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(code, trade_date) DO UPDATE SET
           pre_close = excluded.pre_close,
           point_count = excluded.point_count,
           complete = excluded.complete,
           rows_json = excluded.rows_json,
           updated_at = excluded.updated_at",
        params![
            norm_code,
            key,
            stored.pre_close,
            stored.point_count as i64,
            if stored.complete { 1i64 } else { 0i64 },
            rows_json,
            updated_at,
        ],
    )
    .map_err(|e| format!("写入历史分时记录失败: {e}"))?;

    Ok(())
}

pub fn upsert_days(conn: &mut Connection, code: &str, days: &[DayTrend]) -> Result<(), String> {
    if days.is_empty() {
        return Ok(());
    }
    let updated_at = chrono::Local::now().to_rfc3339();
    let tx = conn
        .transaction()
        .map_err(|e| format!("开启历史分时事务失败: {e}"))?;

    for d in days {
        if d.points.is_empty() {
            continue;
        }
        let stored = day_trend_to_stored(d);
        upsert_stored_day(&tx, code, &d.date, &stored, &updated_at)?;
    }

    tx.commit()
        .map_err(|e| format!("提交历史分时事务失败: {e}"))?;
    Ok(())
}

pub fn get_available_dates(conn: &Connection, code: &str) -> Result<Vec<String>, String> {
    let norm_code = code.trim().to_lowercase();
    let mut stmt = conn
        .prepare("SELECT trade_date FROM history_trend_days WHERE code = ?1 ORDER BY trade_date ASC")
        .map_err(|e| format!("查询历史分时日期失败: {e}"))?;
    let rows = stmt
        .query_map(params![norm_code], |row| row.get::<_, String>(0))
        .map_err(|e| format!("读取历史分时日期失败: {e}"))?;
    Ok(rows.filter_map(Result::ok).map(|k| format_trade_date(&k)).collect())
}

pub fn get_day_trend(conn: &Connection, code: &str, date_str: &str) -> Result<Option<DayTrend>, String> {
    let norm_code = code.trim().to_lowercase();
    let Some(key) = normalize_trade_date(date_str) else {
        return Ok(None);
    };

    let row: Option<(f64, i64, i64, String)> = conn
        .query_row(
            "SELECT pre_close, complete, point_count, rows_json
             FROM history_trend_days WHERE code = ?1 AND trade_date = ?2",
            params![norm_code, key],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()
        .map_err(|e| format!("读取单日历史分时失败: {e}"))?;

    let Some((pre_close, complete, point_count, rows_json)) = row else {
        return Ok(None);
    };

    let rows = serde_json::from_str::<Vec<String>>(&rows_json)
        .map_err(|e| format!("解析单日历史分时点失败: {e}"))?;
    let stored = StoredDayTrend {
        pre_close,
        complete: complete != 0,
        point_count: point_count.max(0) as usize,
        rows,
    };
    Ok(Some(stored_to_day_trend(date_str, &stored)))
}

pub fn get_history_stats(conn: &Connection) -> Result<(u64, usize), String> {
    let (bytes, count): (i64, i64) = conn
        .query_row(
            "SELECT COALESCE(SUM(LENGTH(rows_json)), 0), COUNT(*) FROM history_trend_days",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|e| format!("统计历史分时占用失败: {e}"))?;
    Ok((bytes.max(0) as u64, count.max(0) as usize))
}

pub fn clear_history(conn: &mut Connection) -> Result<(), String> {
    conn.execute("DELETE FROM history_trend_days", [])
        .map_err(|e| format!("清空历史分时表失败: {e}"))?;
    conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE); VACUUM;")
        .map_err(|e| format!("压缩历史分时空间失败: {e}"))?;
    Ok(())
}
