//! Swing & Intraday-T Radar backend module.
//!
//! Architecture: Macro/Futures -> Sector Linkage -> 120m/60m MAs & Historical Context,
//! with optional Jev 5-tier sizing, decoupled Windows notifications, and isolated auto-trading.

pub mod audit;
pub mod auto_trader;
pub mod evaluator;
pub mod rules;
pub mod runner;
pub mod types;

#[cfg(test)]
mod tests;

pub use runner::SwingRuntimeState;
pub use types::{
    SettlementOverride, SizingMode, SwingAutoLog, SwingConfig, SwingMetricSnapshot, SwingMode,
    SwingReportSummary, SwingSignal,
};
