//! SQLite repository for swing radar audit & execution logs (permanent retention).

use rusqlite::{params, Connection, Transaction};

use crate::swing_engine::types::{SwingAutoLog, SwingMetricSnapshot};

fn insert_with_seq(tx: &Transaction<'_>, seq: i64, item: &SwingAutoLog) -> Result<(), String> {
    let reason_lines_json = serde_json::to_string(&item.reason_lines)
        .map_err(|e| format!("序列化波段日志原因失败: {e}"))?;
    let snapshot_json = item
        .snapshot
        .as_ref()
        .map(serde_json::to_string)
        .transpose()
        .map_err(|e| format!("序列化波段日志快照失败: {e}"))?;

    tx.execute(
        "INSERT OR REPLACE INTO swing_logs
         (id, seq, ts, code, name, is_t0, action_label, price, shares, pct_tier,
          category, status, pnl, reason_lines_json, skip_reason, snapshot_json)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
        params![
            item.id,
            seq,
            item.timestamp,
            item.code,
            item.name,
            if item.is_t0 { 1i64 } else { 0i64 },
            item.action_label,
            item.price,
            item.shares as i64,
            item.pct_tier as i64,
            item.category,
            item.status,
            item.pnl,
            reason_lines_json,
            item.skip_reason,
            snapshot_json,
        ],
    )
    .map_err(|e| format!("写入波段日志失败: {e}"))?;
    Ok(())
}

pub fn load_logs(conn: &Connection, limit: usize) -> Result<Vec<SwingAutoLog>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, ts, code, name, is_t0, action_label, price, shares, pct_tier,
                    category, status, pnl, reason_lines_json, skip_reason, snapshot_json
             FROM swing_logs ORDER BY seq DESC LIMIT ?1",
        )
        .map_err(|e| format!("查询波段日志失败: {e}"))?;

    let rows = stmt
        .query_map(params![limit.max(1) as i64], |row| {
            let is_t0_i: i64 = row.get(4)?;
            let shares_i: i64 = row.get(7)?;
            let pct_i: i64 = row.get(8)?;
            let reasons_s: String = row.get(12)?;
            let snapshot_s: Option<String> = row.get(14)?;

            let reason_lines = serde_json::from_str::<Vec<String>>(&reasons_s).unwrap_or_default();
            let snapshot = snapshot_s
                .and_then(|s| serde_json::from_str::<SwingMetricSnapshot>(&s).ok());

            Ok(SwingAutoLog {
                id: row.get(0)?,
                timestamp: row.get(1)?,
                code: row.get(2)?,
                name: row.get(3)?,
                is_t0: is_t0_i != 0,
                action_label: row.get(5)?,
                price: row.get(6)?,
                shares: shares_i.max(0) as u32,
                pct_tier: pct_i.clamp(0, 100) as u8,
                category: row.get(9)?,
                status: row.get(10)?,
                pnl: row.get(11)?,
                reason_lines,
                skip_reason: row.get(13)?,
                snapshot,
            })
        })
        .map_err(|e| format!("映射波段日志失败: {e}"))?;

    Ok(rows.filter_map(Result::ok).collect())
}

pub fn insert_log(conn: &mut Connection, item: &SwingAutoLog) -> Result<(), String> {
    let tx = conn
        .transaction()
        .map_err(|e| format!("开启波段日志事务失败: {e}"))?;
    let next_seq: i64 = tx
        .query_row("SELECT COALESCE(MAX(seq), 0) + 1 FROM swing_logs", [], |r| r.get(0))
        .map_err(|e| format!("分配波段日志序号失败: {e}"))?;
    insert_with_seq(&tx, next_seq, item)?;
    tx.commit()
        .map_err(|e| format!("提交波段日志事务失败: {e}"))?;
    Ok(())
}

/// Bulk-insert legacy newest-first logs so index 0 receives the highest seq.
pub fn bulk_insert_logs(conn: &mut Connection, items: &[SwingAutoLog]) -> Result<(), String> {
    if items.is_empty() {
        return Ok(());
    }
    let tx = conn
        .transaction()
        .map_err(|e| format!("开启批量波段日志事务失败: {e}"))?;
    let base_seq: i64 = tx
        .query_row("SELECT COALESCE(MAX(seq), 0) FROM swing_logs", [], |r| r.get(0))
        .map_err(|e| format!("读取波段日志基准序号失败: {e}"))?;

    let total = items.len() as i64;
    for (idx, item) in items.iter().enumerate() {
        let seq = base_seq + (total - idx as i64);
        insert_with_seq(&tx, seq, item)?;
    }

    tx.commit()
        .map_err(|e| format!("提交批量波段日志事务失败: {e}"))?;
    Ok(())
}
