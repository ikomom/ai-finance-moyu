//! Isolated automatic paper-trading ledger execution and strategy report builder.

use std::collections::HashMap;
use tauri::AppHandle;

use crate::portfolio::engine::execute_trade;
use crate::portfolio::rules::calculate_available_shares;
use crate::portfolio::types::{
    BrokerAccount, OrderExecutionStatus, PortfolioData, TradeAction, TradeOrder,
};
use crate::quote::Quote;

use super::rules::{compute_buy_shares, compute_sell_shares};
use super::types::{SwingAutoLog, SwingConfig, SwingReportSummary, SwingSignal};

pub const AUTO_SWING_BROKER_ID: &str = "auto_swing";
pub const AUTO_SWING_BROKER_NAME: &str = "自动跟单";
pub const AUTO_SWING_INITIAL_CASH: f64 = 100_000.0;
pub const MAX_STORED_LOGS: usize = 500;

pub fn ensure_auto_swing_broker(data: &mut PortfolioData) -> bool {
    if data.brokers.iter().any(|b| b.id == AUTO_SWING_BROKER_ID) {
        return false;
    }
    data.brokers.push(BrokerAccount::new(
        AUTO_SWING_BROKER_ID,
        AUTO_SWING_BROKER_NAME,
        AUTO_SWING_INITIAL_CASH,
    ));
    true
}

pub fn load_logs(app: &AppHandle) -> Vec<SwingAutoLog> {
    crate::db::with_conn(app, |conn| {
        crate::db::swing_repo::load_logs(conn, MAX_STORED_LOGS)
    })
    .unwrap_or_default()
}

pub fn record_log(app: &AppHandle, item: &SwingAutoLog) {
    if let Err(e) = crate::db::with_conn(app, |conn| {
        crate::db::swing_repo::insert_log(conn, item)
    }) {
        log::warn!(target: "SYSTEM", "写入波段日志至 SQLite 失败: {e}");
    }
}

pub fn save_logs(app: &AppHandle, logs: &[SwingAutoLog]) {
    if let Err(e) = crate::db::with_conn(app, |conn| {
        crate::db::swing_repo::bulk_insert_logs(conn, logs)
    }) {
        log::warn!(target: "SYSTEM", "批量写入波段日志至 SQLite 失败: {e}");
    }
}

pub fn append_log(logs: &mut Vec<SwingAutoLog>, item: SwingAutoLog) {
    logs.insert(0, item);
    if logs.len() > MAX_STORED_LOGS {
        logs.truncate(MAX_STORED_LOGS);
    }
}

fn make_log(
    signal: &SwingSignal,
    name: &str,
    action_label: String,
    price: f64,
    shares: u32,
    pnl: Option<f64>,
    skip_reason: Option<String>,
) -> SwingAutoLog {
    let status = if skip_reason.is_some() { "skipped" } else { "filled" };
    SwingAutoLog {
        id: super::types::next_swing_log_id(),
        timestamp: chrono::Local::now().format("%m-%d %H:%M").to_string(),
        code: signal.code.clone(),
        name: name.to_string(),
        is_t0: signal.is_t0,
        action_label,
        price,
        shares,
        pct_tier: signal.suggested_pct,
        category: status.to_string(),
        status: status.to_string(),
        pnl,
        reason_lines: vec![
            signal.macro_line.clone(),
            signal.sector_line.clone(),
            signal.tech_line.clone(),
        ],
        skip_reason,
        snapshot: signal.metrics.clone(),
    }
}

/// Execute an automated simulated trade on the isolated `auto_swing` broker account.
pub fn execute_auto_signal(
    data: &mut PortfolioData,
    cfg: &SwingConfig,
    signal: &SwingSignal,
    quote: &Quote,
    today: &str,
) -> Option<SwingAutoLog> {
    if !matches!(signal.action.as_str(), "buy" | "sell" | "stop_loss") {
        return None;
    }

    ensure_auto_swing_broker(data);

    let broker_cash = data
        .brokers
        .iter()
        .find(|b| b.id == AUTO_SWING_BROKER_ID)
        .map(|b| b.available_cash)
        .unwrap_or(0.0);

    let pos = data
        .positions
        .iter()
        .find(|p| p.broker_id == AUTO_SWING_BROKER_ID && p.code == signal.code)
        .cloned();

    let (action, shares, exec_price, action_label) = if signal.action == "buy" {
        let ask1 = quote.asks.first().map(|a| a.0).filter(|&p| p > 0.0);
        let px = ask1.unwrap_or((quote.price * 1.0005 * 1000.0).round() / 1000.0);
        let cur_cost_val = pos
            .as_ref()
            .map(|p| (p.shares as f64) * p.cost_price.max(0.0))
            .unwrap_or(0.0);

        match compute_buy_shares(cfg.max_budget, cur_cost_val, signal.suggested_pct, px, broker_cash) {
            Ok(sh) => (TradeAction::Buy, sh, px, format!("分批买入（{}%）", signal.suggested_pct)),
            Err(skip_msg) => {
                return Some(make_log(signal, &quote.name, "跳过自动买入".into(), px, 0, None, Some(skip_msg)));
            }
        }
    } else {
        let p = pos.as_ref()?;
        let avail = if signal.is_t0 { p.shares } else { calculate_available_shares(p, &data.trades, today) };
        let tier = if signal.action == "stop_loss" { 100 } else { signal.suggested_pct };
        let sh = compute_sell_shares(avail, tier);
        if sh == 0 {
            return None;
        }
        let bid1 = quote.bids.first().map(|b| b.0).filter(|&v| v > 0.0);
        let px = bid1.unwrap_or((quote.price * 0.9995 * 1000.0).round() / 1000.0);
        let label = if signal.action == "stop_loss" {
            "触发硬止损清仓".into()
        } else {
            format!("分批高抛（{tier}%）")
        };
        (TradeAction::Sell, sh, px, label)
    };

    let order = TradeOrder {
        broker_id: AUTO_SWING_BROKER_ID.into(),
        code: signal.code.clone(),
        name: Some(quote.name.clone()),
        action,
        price: exec_price,
        shares,
        pre_close: if quote.pre_close > 0.0 { Some(quote.pre_close) } else { None },
        bids: Some(quote.bids.clone()),
        asks: Some(quote.asks.clone()),
        order_id: None,
    };

    match execute_trade(data, order) {
        Ok(OrderExecutionStatus::Filled { record }) => {
            log::info!(
                target: "TRADE",
                "[自动跟单] {} ({}) {} {}股 @ {:.2} (份数{}%)",
                quote.name, signal.code, action_label, record.shares, record.price, signal.suggested_pct
            );
            Some(make_log(
                signal, &quote.name, action_label, record.price, record.shares, record.realized_pnl, None,
            ))
        }
        Ok(OrderExecutionStatus::Pending { .. }) => {
            log::info!(
                target: "TRADE",
                "[自动跟单挂单] {} ({}) {} {}股 @ {:.2}",
                quote.name, signal.code, action_label, shares, exec_price
            );
            Some(make_log(
                signal, &quote.name, format!("{action_label}(已挂单)"), exec_price, shares, None, None,
            ))
        }
        Err(err) => {
            log::warn!(target: "TRADE", "[自动跟单跳过] {} ({}): {}", quote.name, signal.code, err);
            Some(make_log(
                signal, &quote.name, "跳过自动下单".into(), exec_price, 0, None, Some(err),
            ))
        }
    }
}

/// Build the strategy verification summary for the `auto_swing` broker account.
pub fn build_swing_report(
    portfolio: &PortfolioData,
    quotes: &HashMap<String, Quote>,
    logs: &[SwingAutoLog],
) -> SwingReportSummary {
    let broker = portfolio
        .brokers
        .iter()
        .find(|b| b.id == AUTO_SWING_BROKER_ID);

    let total_capital = broker.map(|b| b.initial_cash).unwrap_or(AUTO_SWING_INITIAL_CASH);
    let avail_cash = broker.map(|b| b.available_cash).unwrap_or(total_capital);

    let mut market_value = 0.0;
    let mut first_buy_by_code: HashMap<String, f64> = HashMap::new();
    let mut realized_by_code: HashMap<String, f64> = HashMap::new();
    let mut invested_by_code: HashMap<String, f64> = HashMap::new();

    for t in portfolio
        .trades
        .iter()
        .filter(|t| t.broker_id == AUTO_SWING_BROKER_ID)
    {
        if t.action == TradeAction::Buy {
            first_buy_by_code.entry(t.code.clone()).or_insert(t.price);
            *invested_by_code.entry(t.code.clone()).or_insert(0.0) += t.amount;
        } else if let Some(rpnl) = t.realized_pnl {
            *realized_by_code.entry(t.code.clone()).or_insert(0.0) += rpnl;
        }
    }

    let mut unrealized_by_code: HashMap<String, f64> = HashMap::new();
    for p in portfolio
        .positions
        .iter()
        .filter(|p| p.broker_id == AUTO_SWING_BROKER_ID && p.shares > 0)
    {
        let px = quotes.get(&p.code).map(|q| q.price).unwrap_or(p.cost_price);
        let mv = px * (p.shares as f64);
        market_value += mv;
        let unreal = (px - p.cost_price) * (p.shares as f64);
        *unrealized_by_code.entry(p.code.clone()).or_insert(0.0) += unreal;
    }

    let used_capital = (total_capital - avail_cash).max(market_value).max(0.0);

    let mut strat_pcts = Vec::new();
    let mut hold_pcts = Vec::new();
    for (code, first_px) in &first_buy_by_code {
        let base = invested_by_code.get(code).copied().unwrap_or(0.0).max(1.0);
        let total_pnl = realized_by_code.get(code).copied().unwrap_or(0.0)
            + unrealized_by_code.get(code).copied().unwrap_or(0.0);
        strat_pcts.push((total_pnl / base) * 100.0);

        if let Some(q) = quotes.get(code) {
            if *first_px > 0.0 && q.price > 0.0 {
                hold_pcts.push(((q.price - first_px) / first_px) * 100.0);
            }
        }
    }

    let avg_strategy_pct = if strat_pcts.is_empty() {
        0.0
    } else {
        (strat_pcts.iter().sum::<f64>() / strat_pcts.len() as f64 * 100.0).round() / 100.0
    };
    let avg_hold_pct = if hold_pcts.is_empty() {
        0.0
    } else {
        (hold_pcts.iter().sum::<f64>() / hold_pcts.len() as f64 * 100.0).round() / 100.0
    };
    let excess_pct = ((avg_strategy_pct - avg_hold_pct) * 100.0).round() / 100.0;

    let total_trades = logs.iter().filter(|l| l.status == "filled").count();

    SwingReportSummary {
        broker_id: AUTO_SWING_BROKER_ID.into(),
        total_capital,
        used_capital: (used_capital * 100.0).round() / 100.0,
        total_trades,
        avg_strategy_pct,
        avg_hold_pct,
        excess_pct,
        logs: logs.to_vec(),
    }
}
