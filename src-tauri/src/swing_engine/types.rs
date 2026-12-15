//! Data structures and configuration types for the Swing & Intraday-T Radar.

use serde::{Deserialize, Serialize};

/// Active strategy mode for a single watchlist security.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum SwingMode {
    #[default]
    Off,
    Swing,
    IntradayT,
    Both,
}

impl SwingMode {
    pub fn includes_swing(self) -> bool {
        matches!(self, Self::Swing | Self::Both)
    }

    pub fn includes_intraday_t(self) -> bool {
        matches!(self, Self::IntradayT | Self::Both)
    }

    pub fn is_enabled(self) -> bool {
        !matches!(self, Self::Off)
    }
}

/// Settlement regime override per security.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum SettlementOverride {
    #[default]
    Auto,
    T0,
    T1,
}

/// Position sizing mode for buy/sell splits.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum SizingMode {
    FixedThreeBatch,
    #[default]
    JevDynamic,
}

fn default_max_budget() -> f64 {
    20_000.0
}

fn default_stop_loss_pct() -> f64 {
    6.0
}

fn default_true() -> bool {
    true
}

fn default_log_category() -> String {
    "filled".to_string()
}

/// Snapshot of core technical & sizing metrics at signal/audit evaluation time.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SwingMetricSnapshot {
    pub score: u8,
    pub hist_pct_120: f64,
    pub k60_j: f64,
    pub k60_macd: f64,
    pub suggested_pct: u8,
    pub sizing_source: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub block_reason: Option<String>,
}

/// Per-security swing & intraday-T configuration stored inside `WatchItem`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SwingConfig {
    pub mode: SwingMode,
    pub auto_trade: bool,
    pub settlement: SettlementOverride,
    pub sizing_mode: SizingMode,
    #[serde(default = "default_max_budget")]
    pub max_budget: f64,
    #[serde(default = "default_stop_loss_pct")]
    pub stop_loss_pct: f64,
    #[serde(default = "default_true")]
    pub win_notify: bool,
}

impl Default for SwingConfig {
    fn default() -> Self {
        Self {
            mode: SwingMode::Off,
            auto_trade: false,
            settlement: SettlementOverride::Auto,
            sizing_mode: SizingMode::JevDynamic,
            max_budget: default_max_budget(),
            stop_loss_pct: default_stop_loss_pct(),
            win_notify: true,
        }
    }
}

/// Real-time evaluated signal attached to a security and pushed via Snapshot.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SwingSignal {
    pub code: String,
    /// `"buy" | "sell" | "watch_buy" | "locked" | "stop_loss" | "none"`
    pub action: String,
    /// Short 3-6 char badge label shown next to stock name (empty when `"none"`).
    pub badge: String,
    pub is_t0: bool,
    pub score: u8,
    /// Position sizing tier: 20 | 30 | 50 | 70 | 100
    pub suggested_pct: u8,
    /// `"jev" | "fixed"`
    pub sizing_source: String,
    pub macro_line: String,
    pub sector_line: String,
    pub tech_line: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub jev_note: Option<String>,
    pub degraded: bool,
    pub updated_at: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub metrics: Option<SwingMetricSnapshot>,
}

impl SwingSignal {
    pub fn none(code: &str, is_t0: bool, updated_at: String) -> Self {
        Self {
            code: code.to_string(),
            action: "none".to_string(),
            badge: String::new(),
            is_t0,
            score: 0,
            suggested_pct: 50,
            sizing_source: "fixed".to_string(),
            macro_line: String::new(),
            sector_line: String::new(),
            tech_line: String::new(),
            jev_note: None,
            degraded: false,
            updated_at,
            metrics: None,
        }
    }
}

pub fn next_swing_log_id() -> String {
    static SWING_LOG_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let seq = SWING_LOG_SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    format!("sw_{}_{}", chrono::Local::now().timestamp_millis(), seq)
}

/// Single execution or skipped-order record for the auto-swing broker account.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SwingAutoLog {
    pub id: String,
    pub timestamp: String,
    pub code: String,
    pub name: String,
    pub is_t0: bool,
    pub action_label: String,
    pub price: f64,
    pub shares: u32,
    pub pct_tier: u8,
    /// `"filled" | "alert" | "blocked" | "skipped"`
    #[serde(default = "default_log_category")]
    pub category: String,
    /// `"filled" | "skipped"` (kept for backwards compatibility)
    pub status: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pnl: Option<f64>,
    pub reason_lines: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub skip_reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub snapshot: Option<SwingMetricSnapshot>,
}

/// Strategy verification report returned to the Portfolio tab.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SwingReportSummary {
    pub broker_id: String,
    pub total_capital: f64,
    pub used_capital: f64,
    pub total_trades: usize,
    pub avg_strategy_pct: f64,
    pub avg_hold_pct: f64,
    pub excess_pct: f64,
    pub logs: Vec<SwingAutoLog>,
}
