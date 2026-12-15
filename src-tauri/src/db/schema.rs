//! SQLite schema initialization and metadata helpers.

use rusqlite::{params, Connection};

pub const DB_SCHEMA_VERSION: u32 = 1;

const SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS schema_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS history_trend_days (
    code TEXT NOT NULL,
    trade_date TEXT NOT NULL,
    pre_close REAL NOT NULL,
    point_count INTEGER NOT NULL,
    complete INTEGER NOT NULL,
    rows_json TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (code, trade_date)
);

CREATE TABLE IF NOT EXISTS swing_logs (
    id TEXT PRIMARY KEY,
    seq INTEGER NOT NULL,
    ts TEXT NOT NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    is_t0 INTEGER NOT NULL,
    action_label TEXT NOT NULL,
    price REAL NOT NULL,
    shares INTEGER NOT NULL,
    pct_tier INTEGER NOT NULL,
    category TEXT NOT NULL,
    status TEXT NOT NULL,
    pnl REAL,
    reason_lines_json TEXT NOT NULL,
    skip_reason TEXT,
    snapshot_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_swing_logs_seq ON swing_logs(seq DESC);
CREATE INDEX IF NOT EXISTS idx_swing_logs_code_seq ON swing_logs(code, seq DESC);

CREATE TABLE IF NOT EXISTS portfolio_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS portfolio_brokers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    initial_cash REAL NOT NULL,
    available_cash REAL NOT NULL,
    fee_config_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS portfolio_positions (
    broker_id TEXT NOT NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    shares INTEGER NOT NULL,
    cost_price REAL NOT NULL,
    avg_buy_price REAL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (broker_id, code)
);

CREATE TABLE IF NOT EXISTS portfolio_trades (
    id TEXT PRIMARY KEY,
    seq INTEGER NOT NULL,
    broker_id TEXT NOT NULL,
    broker_name TEXT NOT NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    action TEXT NOT NULL,
    price REAL NOT NULL,
    shares INTEGER NOT NULL,
    amount REAL NOT NULL,
    fee REAL NOT NULL,
    realized_pnl REAL,
    realized_pct REAL,
    timestamp TEXT NOT NULL,
    status TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_portfolio_trades_broker_seq
    ON portfolio_trades(broker_id, seq);

CREATE TABLE IF NOT EXISTS portfolio_pending_orders (
    id TEXT PRIMARY KEY,
    seq INTEGER NOT NULL,
    broker_id TEXT NOT NULL,
    broker_name TEXT NOT NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    action TEXT NOT NULL,
    price REAL NOT NULL,
    shares INTEGER NOT NULL,
    frozen_cash REAL NOT NULL,
    created_at TEXT NOT NULL
);
"#;

pub fn init_schema(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(SCHEMA_SQL)
        .map_err(|e| format!("初始化数据库表结构失败: {e}"))?;
    if get_meta(conn, "db_schema_version").is_none() {
        set_meta(conn, "db_schema_version", &DB_SCHEMA_VERSION.to_string())?;
    }
    Ok(())
}

pub fn get_meta(conn: &Connection, key: &str) -> Option<String> {
    conn.query_row(
        "SELECT value FROM schema_meta WHERE key = ?1",
        params![key],
        |row| row.get::<_, String>(0),
    )
    .ok()
}

pub fn set_meta(conn: &Connection, key: &str, value: &str) -> Result<(), String> {
    conn.execute(
        "INSERT INTO schema_meta (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|e| format!("写入数据库元数据失败: {e}"))?;
    Ok(())
}
