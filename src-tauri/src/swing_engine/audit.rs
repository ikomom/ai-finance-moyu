//! Dual-channel audit trail & deduplication for Swing & Intraday-T Radar.
//!
//! Logs state transitions, alerts, and key blocks to the unified `log` facade (`ALERT`)
//! and returns structured `SwingAutoLog` entries with metric snapshots for `swing_logs.json`.

use std::collections::HashMap;
use std::time::{Duration, Instant};

use super::types::{SwingAutoLog, SwingMetricSnapshot, SwingSignal};

pub const BLOCK_LOG_COOLDOWN: Duration = Duration::from_secs(30 * 60);

#[derive(Default)]
pub struct AuditDeduper {
    last_action: HashMap<String, String>,
    last_blocked: HashMap<(String, String), Instant>,
}

impl AuditDeduper {
    pub fn record_signal_audit(
        &mut self,
        code: &str,
        name: &str,
        price: f64,
        sig: &SwingSignal,
        now: Instant,
    ) -> Option<SwingAutoLog> {
        let prev_action = self.last_action.get(code).cloned();
        let action_changed = prev_action.as_deref() != Some(sig.action.as_str());
        self.last_action.insert(code.to_string(), sig.action.clone());

        let block_reason = sig
            .metrics
            .as_ref()
            .and_then(|m| m.block_reason.clone())
            .or_else(|| match sig.action.as_str() {
                "watch_buy" => Some("T+1空仓早盘等14:30尾盘确认".into()),
                "locked" => Some("T+1今日买入锁仓，静默卖出".into()),
                _ => None,
            });

        // 1. Key block event (30-min cooldown per security + block reason)
        if let Some(reason) = block_reason {
            let key = (code.to_string(), reason.clone());
            let allow = self
                .last_blocked
                .get(&key)
                .is_none_or(|t| now.duration_since(*t) >= BLOCK_LOG_COOLDOWN);
            if !allow {
                return None;
            }
            self.last_blocked.insert(key, now);
            let score = sig.metrics.as_ref().map(|m| m.score).unwrap_or(sig.score);
            log::info!(
                target: "ALERT",
                "[波段拦截] {} ({}) 现价 {:.2} | {}分 | 原因: {}",
                name, code, price, score, reason
            );
            return Some(build_audit_log(
                sig,
                name,
                price,
                "blocked",
                "规则拦截",
                Some(reason),
            ));
        }

        // 2. Actionable alert transition (buy / sell / stop_loss)
        if action_changed && matches!(sig.action.as_str(), "buy" | "sell" | "stop_loss") {
            log::info!(
                target: "ALERT",
                "[波段信号] {} ({}) {} 现价 {:.2} | {}分 | 建议{}%({}) | {}",
                name, code, sig.badge, price, sig.score, sig.suggested_pct, sig.sizing_source, sig.tech_line
            );
            return Some(build_audit_log(
                sig,
                name,
                price,
                "alert",
                &format!("{}({})", sig.badge, sig.score),
                None,
            ));
        }

        None
    }
}

fn build_audit_log(
    sig: &SwingSignal,
    name: &str,
    price: f64,
    category: &str,
    action_label: &str,
    skip_reason: Option<String>,
) -> SwingAutoLog {
    let snapshot: Option<SwingMetricSnapshot> = sig.metrics.clone();
    SwingAutoLog {
        id: super::types::next_swing_log_id(),
        timestamp: chrono::Local::now().format("%m-%d %H:%M").to_string(),
        code: sig.code.clone(),
        name: name.to_string(),
        is_t0: sig.is_t0,
        action_label: action_label.to_string(),
        price,
        shares: 0,
        pct_tier: sig.suggested_pct,
        category: category.to_string(),
        status: if category == "blocked" { "skipped" } else { "filled" }.to_string(),
        pnl: None,
        reason_lines: vec![
            sig.macro_line.clone(),
            sig.sector_line.clone(),
            sig.tech_line.clone(),
        ],
        skip_reason,
        snapshot,
    }
}
