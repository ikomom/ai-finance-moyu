//! Background orchestrator for the Swing & Intraday-T Radar.
//!
//! Fetches and caches daily / 60m / 120m K-lines, evaluates signals,
//! optionally queries Jev for 5-tier position sizing, fires Windows desktop
//! notifications (decoupled from auto-trading), and executes isolated auto-trades.

use std::collections::HashMap;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager};

use crate::commands::ai_decision::{caller::execute_decision, types::StockDecisionPayload};
use crate::config::AiDecisionMode;
use crate::market_overview::match_stock_sector;
use crate::poller::status::spawn_system_notification;
use crate::poller::{emit_snapshot, AlertNotification};
use crate::portfolio::rules::calculate_available_shares;
use crate::portfolio::types::TradeAction;
use crate::quote::KLineBar;
use crate::state::AppState;

use super::audit::AuditDeduper;
use super::auto_trader::{append_log, execute_auto_signal, load_logs, record_log, AUTO_SWING_BROKER_ID};
use super::evaluator::{evaluate_swing, SwingEvalInput};
use super::rules::{futures_anchor_for, map_jev_to_tier};
use super::types::{SizingMode, SwingAutoLog, SwingConfig, SwingSignal};

const KLINE_CACHE_TTL: Duration = Duration::from_secs(300);
const NOTIFY_COOLDOWN: Duration = Duration::from_secs(45 * 60);

struct CachedBars {
    fetched_at: Instant,
    daily: Vec<KLineBar>,
    k60: Vec<KLineBar>,
    k120: Vec<KLineBar>,
}

#[derive(Default)]
pub struct SwingRuntimeState {
    kline_cache: HashMap<String, CachedBars>,
    last_notified: HashMap<(String, String), Instant>,
    last_traded: HashMap<(String, String), Instant>,
    audit: AuditDeduper,
    logs_loaded: bool,
    pub logs: Vec<SwingAutoLog>,
}

/// Run one swing evaluation pass across watchlist securities with `swing.mode != Off`.
pub async fn tick(app: &AppHandle) {
    let (items, ai_cfg, is_continuous, now, today) = {
        let state = app.state::<AppState>();
        let now = crate::market::beijing_now();
        let session = crate::market::session_at(now);
        let cfg = state.config.lock().unwrap_or_else(|e| e.into_inner());
        let active: Vec<(String, SwingConfig)> = cfg
            .watchlist
            .iter()
            .filter_map(|w| {
                w.swing
                    .as_ref()
                    .filter(|s| s.mode.is_enabled())
                    .map(|s| (w.code.clone(), s.clone()))
            })
            .collect();
        (
            active,
            cfg.ai_decision.clone(),
            session.is_continuous_trading(),
            now,
            now.format("%Y-%m-%d").to_string(),
        )
    };

    if items.is_empty() {
        return;
    }

    // Ensure persisted auto-trade logs are loaded once
    {
        let state = app.state::<AppState>();
        let mut rt = state.swing_runtime.lock().unwrap_or_else(|e| e.into_inner());
        if !rt.logs_loaded {
            rt.logs = load_logs(app);
            rt.logs_loaded = true;
        }
    }

    // Refresh stale K-line caches (outside locks)
    let fetcher = app.state::<AppState>().fetcher.clone();
    for (code, _) in &items {
        let need_fetch = {
            let state = app.state::<AppState>();
            let rt = state.swing_runtime.lock().unwrap_or_else(|e| e.into_inner());
            rt.kline_cache
                .get(code)
                .is_none_or(|c| c.fetched_at.elapsed() >= KLINE_CACHE_TTL)
        };
        if need_fetch {
            let (d_res, k60_res, k120_res) = tokio::join!(
                fetcher.fetch_kline(code, Some("day")),
                fetcher.fetch_kline(code, Some("60m")),
                fetcher.fetch_kline(code, Some("120m"))
            );
            let daily = d_res.map(|k| k.bars).unwrap_or_default();
            let k60 = k60_res.map(|k| k.bars).unwrap_or_default();
            let k120 = k120_res.map(|k| k.bars).unwrap_or_default();
            let state = app.state::<AppState>();
            let mut rt = state.swing_runtime.lock().unwrap_or_else(|e| e.into_inner());
            rt.kline_cache.insert(
                code.clone(),
                CachedBars {
                    fetched_at: Instant::now(),
                    daily,
                    k60,
                    k120,
                },
            );
        }
    }

    // Snapshot quotes, overview, and portfolio data cleanly
    let (quotes_map, overview, portfolio_snapshot) = {
        let state = app.state::<AppState>();
        let q_map = state.quotes.lock().unwrap_or_else(|e| e.into_inner()).clone();
        let ov = state.market_overview.lock().unwrap_or_else(|e| e.into_inner()).clone();
        let pf = state.portfolio.lock().unwrap_or_else(|e| e.into_inner()).clone();
        (q_map, ov, pf)
    };

    let mut evaluated: Vec<(String, SwingConfig, SwingSignal)> = Vec::new();
    for (code, scfg) in items {
        let Some(quote) = quotes_map.get(&code) else { continue };
        let (fut_code, _) = futures_anchor_for(&code);
        let fut_quote = quotes_map.get(fut_code);
        let sector = overview.as_ref().and_then(|ov| {
            let mkt_chg = quotes_map.get("sh000001").map(|q| q.change_pct).unwrap_or(0.0);
            match_stock_sector(&code, &quote.name, quote.change_pct, &ov.top_sectors, mkt_chg)
        });
        let pos = portfolio_snapshot.positions.iter().find(|p| p.broker_id == AUTO_SWING_BROKER_ID && p.code == code);
        let total_shares = pos.map(|p| p.shares).unwrap_or(0);
        let avg_cost = pos.map(|p| p.cost_price).unwrap_or(0.0);
        let avail_shares = pos.map(|p| calculate_available_shares(p, &portfolio_snapshot.trades, &today)).unwrap_or(0);
        let last_buy_price = portfolio_snapshot.trades.iter().rev()
            .find(|t| t.broker_id == AUTO_SWING_BROKER_ID && t.code == code && t.action == TradeAction::Buy)
            .map(|t| t.price);

        let (daily, k60, k120) = {
            let state = app.state::<AppState>();
            let rt = state.swing_runtime.lock().unwrap_or_else(|e| e.into_inner());
            match rt.kline_cache.get(&code) {
                Some(c) => (c.daily.clone(), c.k60.clone(), c.k120.clone()),
                None => (Vec::new(), Vec::new(), Vec::new()),
            }
        };

        let mut sig = evaluate_swing(&SwingEvalInput {
            code: &code,
            cfg: &scfg,
            quote,
            futures_quote: fut_quote,
            overview: overview.as_ref(),
            sector: sector.as_ref(),
            daily_bars: &daily,
            k60_bars: &k60,
            k120_bars: &k120,
            total_shares,
            available_shares: avail_shares,
            avg_cost,
            last_buy_price,
            now,
        });

        // Optional Jev 5-tier position sizing (never alters technical trade direction)
        if matches!(sig.action.as_str(), "buy" | "sell")
            && scfg.sizing_mode == SizingMode::JevDynamic
            && ai_cfg.mode != AiDecisionMode::Disabled
        {
            let payload = StockDecisionPayload {
                code: code.clone(), name: quote.name.clone(), price: quote.price,
                change_pct: quote.change_pct, vwap_bias: 0.0,
                active_buy_ratio: Some(quote.active_buy_ratio),
                bid_ask_imbalance: Some(quote.bid_ask_imbalance),
                spatial_desc: sig.tech_line.clone(), sector_desc: sig.sector_line.clone(),
                daily_ma_desc: None, daily_kdj_desc: None, daily_levels_desc: None,
                sector_style: None, support_dist_pct: None, resist_dist_pct: None,
                ma20_dist_pct: None, wave_trend: Some(sig.badge.clone()),
                market_scissors_pct: None, mode_type: Some("kline".into()),
            };
            if let Ok(res) = execute_decision(&ai_cfg, payload).await {
                let tier = map_jev_to_tier(&res.action, res.action_confidence, res.is_fake_pump, sig.action == "buy");
                sig.suggested_pct = tier;
                sig.sizing_source = "jev".into();
                if let Some(ref mut m) = sig.metrics {
                    m.suggested_pct = tier;
                    m.sizing_source = "jev".into();
                }
                sig.jev_note = Some(format!("Jev 仓位建议（仅调轻重，不改买卖方向）：{}，建议 {}% 份数。", res.action_label, tier));
            }
        }

        evaluated.push((code, scfg, sig));
    }

    let mut portfolio_dirty = false;
    let mut new_signals = HashMap::new();

    for (code, scfg, sig) in evaluated {
        if let Some(q) = quotes_map.get(&code) {
            let audit_opt = {
                let state = app.state::<AppState>();
                let mut rt = state.swing_runtime.lock().unwrap_or_else(|e| e.into_inner());
                rt.audit.record_signal_audit(&code, &q.name, q.price, &sig, Instant::now())
            };
            if let Some(audit_item) = audit_opt {
                record_log(app, &audit_item);
                let state = app.state::<AppState>();
                let mut rt = state.swing_runtime.lock().unwrap_or_else(|e| e.into_inner());
                append_log(&mut rt.logs, audit_item);
            }
        }

        if is_continuous && matches!(sig.action.as_str(), "buy" | "sell" | "stop_loss") {
            let key = (code.clone(), sig.action.clone());
            let should_notify = scfg.win_notify && allow_cooldown(app, &key, true);
            if should_notify {
                if let Some(q) = quotes_map.get(&code) {
                    let msg = format!(
                        "【{}】{} ({}) {:.2} ({:+.2}%)\n{} · 建议份数 {}%",
                        sig.badge, q.name, code, q.price, q.change_pct, sig.tech_line, sig.suggested_pct
                    );
                    spawn_system_notification(app, &AlertNotification { code: code.clone(), name: q.name.clone(), message: msg });
                }
            }

            if scfg.auto_trade && allow_cooldown(app, &key, false) {
                if let Some(q) = quotes_map.get(&code) {
                    let log_opt = {
                        let state = app.state::<AppState>();
                        let mut pf = state.portfolio.lock().unwrap_or_else(|e| e.into_inner());
                        let res = execute_auto_signal(&mut pf, &scfg, &sig, q, &today);
                        if res.as_ref().is_some_and(|l| l.status == "filled") {
                            portfolio_dirty = true;
                        }
                        res
                    };
                    if let Some(log_item) = log_opt {
                        record_log(app, &log_item);
                        let state = app.state::<AppState>();
                        let mut rt = state.swing_runtime.lock().unwrap_or_else(|e| e.into_inner());
                        append_log(&mut rt.logs, log_item);
                    }
                }
            }
        }
        new_signals.insert(code, sig);
    }

    if portfolio_dirty {
        let pf_copy = app.state::<AppState>().portfolio.lock().unwrap_or_else(|e| e.into_inner()).clone();
        let _ = crate::portfolio::storage::save(app, &pf_copy);
    }

    {
        let state = app.state::<AppState>();
        *state.swing_signals.lock().unwrap_or_else(|e| e.into_inner()) = new_signals;
    }
    emit_snapshot(app);
}

fn allow_cooldown(app: &AppHandle, key: &(String, String), is_notify: bool) -> bool {
    let state = app.state::<AppState>();
    let mut rt = state.swing_runtime.lock().unwrap_or_else(|e| e.into_inner());
    let map = if is_notify { &mut rt.last_notified } else { &mut rt.last_traded };
    let allow = map.get(key).is_none_or(|t| t.elapsed() >= NOTIFY_COOLDOWN);
    if allow {
        map.insert(key.clone(), Instant::now());
    }
    allow
}
