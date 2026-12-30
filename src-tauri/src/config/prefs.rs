//! Hotkeys, window geometry and anomaly-alert switches.
//!
//! Split from `types.rs` to stay inside the 300-line budget (AGENTS.md §11).

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Hotkeys {
    /// Show/hide — the 老板键.
    pub toggle: String,
    pub layout_bar: String,
    pub layout_mini: String,
    pub layout_list: String,
    pub layout_market: String,
    pub layout_global: String,
}

impl Default for Hotkeys {
    fn default() -> Self {
        Self {
            toggle: "ctrl+alt+h".into(),
            layout_bar: "ctrl+alt+1".into(),
            layout_mini: "ctrl+alt+2".into(),
            layout_list: "ctrl+alt+3".into(),
            layout_market: "ctrl+alt+4".into(),
            layout_global: "ctrl+alt+5".into(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowGeom {
    pub x: i32,
    pub y: i32,
    pub width: f64,
    pub height: f64,
}

pub(super) fn default_true() -> bool {
    true
}

pub(super) fn default_theme() -> String {
    "dark".to_string()
}

pub(super) fn default_main_overlay() -> String {
    "ma".to_string()
}

pub(super) fn default_expma() -> Vec<u32> {
    vec![12, 50]
}

pub const MAX_MA_COUNT: usize = 8;

pub const DEFAULT_MA_COLORS: [&str; MAX_MA_COUNT] = [
    "#f59e0b", "#c084fc", "#38bdf8", "#fb7185", "#34d399", "#94a3b8", "#fb923c", "#facc15",
];

pub const DEFAULT_EXPMA_COLORS: [&str; MAX_MA_COUNT] = [
    "#f59e0b", "#a855f7", "#38bdf8", "#fb7185", "#34d399", "#94a3b8", "#fb923c", "#facc15",
];

pub(super) fn default_ma() -> Vec<u32> {
    vec![5, 10, 20]
}

pub(super) fn default_kdj_periods() -> Vec<String> {
    vec!["120m".into(), "day".into()]
}

pub(super) fn default_kdj_low_d() -> f64 {
    30.0
}

pub(super) fn default_kdj_high_d() -> f64 {
    70.0
}

/// Configurable switches for intraday real-time anomaly alerts.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AnomalyAlertConfig {
    /// 急速拉升与急速跳水 (短线 1~2 分钟涨跌速突破)
    pub rapid_change: bool,
    /// 突破日内新高与跌破日内新低
    pub intraday_extremes: bool,
    /// 盘口异动放量
    pub volume_burst: bool,
    /// 接近涨跌停与涨停炸板
    pub limit_board: bool,
    /// 指数心理整数关口突破/跌破 (整百/整五百大关)
    pub index_milestones: bool,
    /// 1分钟分时 MACD 低位金叉 / 高位死叉提醒（覆盖个股、ETF 与指数，同向冷却 30 分钟）
    pub intraday_macd_cross: bool,
    /// 多周期 KDJ 低位金叉 / 高位死叉提醒（默认开启，周期可配）
    pub kdj_cross: bool,
    /// KDJ 金叉/死叉监听周期列表（支持 30m / 60m / 120m / day / week，默认 120m + day）
    #[serde(default = "default_kdj_periods")]
    pub kdj_periods: Vec<String>,
    /// KDJ 低位金叉 D 值上限（默认 30，严格超卖可用 20）
    #[serde(default = "default_kdj_low_d")]
    pub kdj_low_d: f64,
    /// KDJ 高位死叉 D 值下限（默认 70，严格超买可用 80）
    #[serde(default = "default_kdj_high_d")]
    pub kdj_high_d: f64,
}

impl Default for AnomalyAlertConfig {
    fn default() -> Self {
        Self {
            rapid_change: true,
            intraday_extremes: true,
            volume_burst: true,
            limit_board: true,
            index_milestones: true,
            intraday_macd_cross: true,
            kdj_cross: true,
            kdj_periods: default_kdj_periods(),
            kdj_low_d: default_kdj_low_d(),
            kdj_high_d: default_kdj_high_d(),
        }
    }
}

/// Indicator strategy configuration (MA periods/colors, EXPMA periods & MACD parameters).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct IndicatorConfig {
    /// Strategy preset: "ultra_short" | "classic" | "swing" | "custom"
    pub preset: String,
    /// Moving average periods (1..=8 lines), e.g. [5, 10, 20] or [5, 10, 20, 60, 120]
    #[serde(default = "default_ma")]
    pub ma: Vec<u32>,
    /// Optional per-MA hex colors aligned 1:1 with `ma` (e.g. ["#f59e0b", "#c084fc", ...])
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub ma_colors: Vec<String>,
    /// MACD parameters: [fast, slow, signal], e.g. [12, 26, 9] or [6, 13, 5]
    pub macd: [u32; 3],
    /// Default K-line main overlay mode: "ma" | "expma"
    #[serde(default = "default_main_overlay")]
    pub main_overlay: String,
    /// EXPMA periods (1..=8 lines), e.g. [12, 50] or [5, 10, 20, 60]
    #[serde(default = "default_expma")]
    pub expma: Vec<u32>,
    /// Optional per-EXPMA hex colors aligned 1:1 with `expma`
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub expma_colors: Vec<String>,
}

impl Default for IndicatorConfig {
    fn default() -> Self {
        Self {
            preset: "classic".into(),
            ma: default_ma(),
            ma_colors: Vec::new(),
            macd: [12, 26, 9],
            main_overlay: default_main_overlay(),
            expma: default_expma(),
            expma_colors: Vec::new(),
        }
    }
}

/// Scaling mode for intraday minute volume bars.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum VolumeScaleMode {
    /// Realistic linear scaling based on intraday peak volume (default, aligned with Tonghuashun).
    #[default]
    Linear,
    /// Square-root non-linear amplification (enhanced for stealth / mini window view).
    Sqrt,
}

