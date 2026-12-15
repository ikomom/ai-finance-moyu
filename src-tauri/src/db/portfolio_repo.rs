//! SQLite repository for the simulated portfolio ledger.

use rusqlite::{params, Connection};

use crate::portfolio::types::{
    BrokerAccount, BrokerFeeConfig, PendingOrder, PortfolioData, PortfolioPosition, TradeAction,
    TradeRecord, TradeRecordStatus, PORTFOLIO_SCHEMA_VERSION,
};

fn action_to_str(action: TradeAction) -> &'static str {
    match action {
        TradeAction::Buy => "Buy",
        TradeAction::Sell => "Sell",
    }
}

fn str_to_action(s: &str) -> TradeAction {
    if s.eq_ignore_ascii_case("sell") {
        TradeAction::Sell
    } else {
        TradeAction::Buy
    }
}

fn status_to_str(status: TradeRecordStatus) -> &'static str {
    match status {
        TradeRecordStatus::Filled => "Filled",
        TradeRecordStatus::Pending => "Pending",
        TradeRecordStatus::Cancelled => "Cancelled",
        TradeRecordStatus::Expired => "Expired",
    }
}

fn str_to_status(s: &str) -> TradeRecordStatus {
    match s {
        "Pending" => TradeRecordStatus::Pending,
        "Cancelled" => TradeRecordStatus::Cancelled,
        "Expired" => TradeRecordStatus::Expired,
        _ => TradeRecordStatus::Filled,
    }
}

pub fn load_portfolio(conn: &Connection) -> Result<PortfolioData, String> {
    let mut data = PortfolioData::default();

    let mut meta_stmt = conn
        .prepare("SELECT key, value FROM portfolio_meta")
        .map_err(|e| format!("读取账本元数据失败: {e}"))?;
    let meta_rows = meta_stmt
        .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))
        .map_err(|e| format!("查询账本元数据失败: {e}"))?;
    for row in meta_rows.flatten() {
        match row.0.as_str() {
            "active_broker_id" if !row.1.is_empty() => data.active_broker_id = Some(row.1),
            "strict_mode" => data.strict_mode = row.1 != "0" && !row.1.eq_ignore_ascii_case("false"),
            "schema_version" => {
                if let Ok(v) = row.1.parse::<u32>() {
                    data.schema_version = v;
                }
            }
            _ => {}
        }
    }
    if data.schema_version == 0 {
        data.schema_version = PORTFOLIO_SCHEMA_VERSION;
    }

    let mut b_stmt = conn
        .prepare(
            "SELECT id, name, initial_cash, available_cash, fee_config_json, created_at
             FROM portfolio_brokers ORDER BY sort_order ASC",
        )
        .map_err(|e| format!("查询券商账户失败: {e}"))?;
    let brokers = b_stmt
        .query_map([], |row| {
            let fee_json: String = row.get(4)?;
            let fee_config = serde_json::from_str::<BrokerFeeConfig>(&fee_json).unwrap_or_default();
            Ok(BrokerAccount {
                id: row.get(0)?,
                name: row.get(1)?,
                initial_cash: row.get(2)?,
                available_cash: row.get(3)?,
                fee_config,
                created_at: row.get(5)?,
            })
        })
        .map_err(|e| format!("映射券商账户失败: {e}"))?;
    data.brokers = brokers.filter_map(Result::ok).collect();

    let mut p_stmt = conn
        .prepare(
            "SELECT broker_id, code, name, shares, cost_price, avg_buy_price, updated_at
             FROM portfolio_positions",
        )
        .map_err(|e| format!("查询持仓失败: {e}"))?;
    let positions = p_stmt
        .query_map([], |row| {
            let shares: i64 = row.get(3)?;
            Ok(PortfolioPosition {
                broker_id: row.get(0)?,
                code: row.get(1)?,
                name: row.get(2)?,
                shares: shares.max(0) as u32,
                cost_price: row.get(4)?,
                avg_buy_price: row.get(5)?,
                updated_at: row.get(6)?,
            })
        })
        .map_err(|e| format!("映射持仓失败: {e}"))?;
    data.positions = positions.filter_map(Result::ok).collect();

    let mut t_stmt = conn
        .prepare(
            "SELECT id, broker_id, broker_name, code, name, action, price, shares,
                    amount, fee, realized_pnl, realized_pct, timestamp, status
             FROM portfolio_trades ORDER BY seq ASC",
        )
        .map_err(|e| format!("查询成交流水失败: {e}"))?;
    let trades = t_stmt
        .query_map([], |row| {
            let action_s: String = row.get(5)?;
            let shares: i64 = row.get(7)?;
            let status_s: String = row.get(13)?;
            Ok(TradeRecord {
                id: row.get(0)?,
                broker_id: row.get(1)?,
                broker_name: row.get(2)?,
                code: row.get(3)?,
                name: row.get(4)?,
                action: str_to_action(&action_s),
                price: row.get(6)?,
                shares: shares.max(0) as u32,
                amount: row.get(8)?,
                fee: row.get(9)?,
                realized_pnl: row.get(10)?,
                realized_pct: row.get(11)?,
                timestamp: row.get(12)?,
                status: str_to_status(&status_s),
            })
        })
        .map_err(|e| format!("映射成交流水失败: {e}"))?;
    data.trades = trades.filter_map(Result::ok).collect();

    let mut o_stmt = conn
        .prepare(
            "SELECT id, broker_id, broker_name, code, name, action, price, shares, frozen_cash, created_at
             FROM portfolio_pending_orders ORDER BY seq ASC",
        )
        .map_err(|e| format!("查询挂单失败: {e}"))?;
    let orders = o_stmt
        .query_map([], |row| {
            let action_s: String = row.get(5)?;
            let shares: i64 = row.get(7)?;
            Ok(PendingOrder {
                id: row.get(0)?,
                broker_id: row.get(1)?,
                broker_name: row.get(2)?,
                code: row.get(3)?,
                name: row.get(4)?,
                action: str_to_action(&action_s),
                price: row.get(6)?,
                shares: shares.max(0) as u32,
                frozen_cash: row.get(8)?,
                created_at: row.get(9)?,
            })
        })
        .map_err(|e| format!("映射挂单失败: {e}"))?;
    data.pending_orders = orders.filter_map(Result::ok).collect();

    Ok(data)
}

pub fn save_portfolio(conn: &mut Connection, data: &PortfolioData) -> Result<(), String> {
    let tx = conn
        .transaction()
        .map_err(|e| format!("开启账本事务失败: {e}"))?;

    tx.execute("DELETE FROM portfolio_meta", [])
        .map_err(|e| format!("清理账本元数据失败: {e}"))?;
    tx.execute("DELETE FROM portfolio_brokers", [])
        .map_err(|e| format!("清理券商表失败: {e}"))?;
    tx.execute("DELETE FROM portfolio_positions", [])
        .map_err(|e| format!("清理持仓表失败: {e}"))?;
    tx.execute("DELETE FROM portfolio_trades", [])
        .map_err(|e| format!("清理成交表失败: {e}"))?;
    tx.execute("DELETE FROM portfolio_pending_orders", [])
        .map_err(|e| format!("清理挂单表失败: {e}"))?;

    let active_val = data.active_broker_id.as_deref().unwrap_or("");
    tx.execute(
        "INSERT INTO portfolio_meta (key, value) VALUES ('active_broker_id', ?1)",
        params![active_val],
    )
    .map_err(|e| format!("写入活跃券商失败: {e}"))?;
    tx.execute(
        "INSERT INTO portfolio_meta (key, value) VALUES ('strict_mode', ?1)",
        params![if data.strict_mode { "1" } else { "0" }],
    )
    .map_err(|e| format!("写入严格模式失败: {e}"))?;
    tx.execute(
        "INSERT INTO portfolio_meta (key, value) VALUES ('schema_version', ?1)",
        params![data.schema_version.to_string()],
    )
    .map_err(|e| format!("写入账本版本失败: {e}"))?;

    for (idx, b) in data.brokers.iter().enumerate() {
        let fee_json = serde_json::to_string(&b.fee_config)
            .map_err(|e| format!("序列化费率配置失败: {e}"))?;
        tx.execute(
            "INSERT INTO portfolio_brokers
             (id, name, initial_cash, available_cash, fee_config_json, created_at, sort_order)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![b.id, b.name, b.initial_cash, b.available_cash, fee_json, b.created_at, idx as i64],
        )
        .map_err(|e| format!("写入券商账户失败: {e}"))?;
    }

    for p in &data.positions {
        tx.execute(
            "INSERT INTO portfolio_positions
             (broker_id, code, name, shares, cost_price, avg_buy_price, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![p.broker_id, p.code, p.name, p.shares as i64, p.cost_price, p.avg_buy_price, p.updated_at],
        )
        .map_err(|e| format!("写入持仓失败: {e}"))?;
    }

    for (idx, t) in data.trades.iter().enumerate() {
        tx.execute(
            "INSERT INTO portfolio_trades
             (id, seq, broker_id, broker_name, code, name, action, price, shares,
              amount, fee, realized_pnl, realized_pct, timestamp, status)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
            params![
                t.id,
                idx as i64,
                t.broker_id,
                t.broker_name,
                t.code,
                t.name,
                action_to_str(t.action),
                t.price,
                t.shares as i64,
                t.amount,
                t.fee,
                t.realized_pnl,
                t.realized_pct,
                t.timestamp,
                status_to_str(t.status),
            ],
        )
        .map_err(|e| format!("写入成交流水失败: {e}"))?;
    }

    for (idx, o) in data.pending_orders.iter().enumerate() {
        tx.execute(
            "INSERT INTO portfolio_pending_orders
             (id, seq, broker_id, broker_name, code, name, action, price, shares, frozen_cash, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![
                o.id,
                idx as i64,
                o.broker_id,
                o.broker_name,
                o.code,
                o.name,
                action_to_str(o.action),
                o.price,
                o.shares as i64,
                o.frozen_cash,
                o.created_at,
            ],
        )
        .map_err(|e| format!("写入挂单失败: {e}"))?;
    }

    tx.commit()
        .map_err(|e| format!("提交账本事务失败: {e}"))?;
    Ok(())
}
