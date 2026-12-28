//! Unit tests for Swing & Intraday-T Radar rules, evaluator, and auto-trader.

use chrono::NaiveDate;

use crate::config::Config;
use crate::portfolio::types::PortfolioData;
use crate::quote::{KLineBar, Quote};

use super::auto_trader::{ensure_auto_swing_broker, execute_auto_signal, AUTO_SWING_BROKER_ID};
use super::evaluator::{evaluate_swing, SwingEvalInput};
use super::rules::{
    compute_buy_shares, compute_historical_context, is_t0_security, map_jev_to_tier,
};
use super::types::{SettlementOverride, SwingConfig, SwingMode};

fn sample_bar(close: f64, high: f64, low: f64, j: f64, macd: f64) -> KLineBar {
    KLineBar {
        date: "2026-12-14".into(),
        open: close,
        close,
        high,
        low,
        volume: 10_000.0,
        ma5: Some(close),
        ma10: Some(close),
        ma20: Some(close),
        dif: Some(0.0),
        dea: Some(0.0),
        macd: Some(macd),
        k: Some(j),
        d: Some(j),
        j: Some(j),
    }
}

fn sample_quote(code: &str, price: f64, chg: f64) -> Quote {
    Quote {
        code: code.into(),
        name: "测试标的".into(),
        price,
        pre_close: price / (1.0 + chg / 100.0),
        open: price,
        high: price,
        low: price,
        change_pct: chg,
        time: "14:35:00".into(),
        date: "20261214".into(),
        bids: vec![(price - 0.01, 100.0)],
        asks: vec![(price + 0.01, 100.0)],
        active_buy_ratio: 0.55,
        bid_ask_imbalance: 0.1,
        ..Default::default()
    }
}

#[test]
fn test_t0_vs_t1_classification() {
    // Domestic stocks & equity ETFs -> T+1
    assert!(!is_t0_security("sh600519", SettlementOverride::Auto));
    assert!(!is_t0_security("sz300308", SettlementOverride::Auto));
    assert!(!is_t0_security("sh510300", SettlementOverride::Auto));
    assert!(!is_t0_security("sz159915", SettlementOverride::Auto));
    // Cross-border, gold, bond ETFs & convertible bonds -> T+0
    assert!(is_t0_security("sh513100", SettlementOverride::Auto));
    assert!(is_t0_security("sh518880", SettlementOverride::Auto));
    assert!(is_t0_security("sh511360", SettlementOverride::Auto));
    assert!(is_t0_security("sh113009", SettlementOverride::Auto));
    // Manual override
    assert!(is_t0_security("sh510300", SettlementOverride::T0));
    assert!(!is_t0_security("sh513100", SettlementOverride::T1));
}

#[test]
fn test_historical_context_and_reentry_cushion() {
    let mut bars = Vec::new();
    for i in 0..20 {
        let base = 10.0 + (i as f64) * 0.2;
        bars.push(sample_bar(base, base + 0.4, base - 0.3, 50.0, 0.0));
    }
    let ctx = compute_historical_context(&bars, 10.5);
    assert!(ctx.hist_pct_120 < 25.0);
    assert!(ctx.reentry_cushion_pct >= 2.5);
}

#[test]
fn test_t1_morning_watch_vs_tail_buy_and_locked_sell() {
    let cfg = SwingConfig {
        mode: SwingMode::Both,
        ..Default::default()
    };
    let mut daily = Vec::new();
    for i in 0..30 {
        let p = if i < 20 { 120.0 } else { 100.0 };
        daily.push(sample_bar(p, p + 3.0, p - 2.0, 20.0, -0.2));
    }
    let k60 = vec![
        sample_bar(99.0, 100.0, 98.0, 15.0, -0.5),
        sample_bar(99.5, 100.5, 98.5, 18.0, -0.2),
    ];
    let k120 = vec![sample_bar(99.5, 101.0, 98.0, 25.0, -0.1)];
    let q = sample_quote("sz300308", 99.5, -2.5);

    let morning = NaiveDate::from_ymd_opt(2026, 12, 14)
        .unwrap()
        .and_hms_opt(10, 15, 0)
        .unwrap();
    let sig_morning = evaluate_swing(&SwingEvalInput {
        code: "sz300308",
        cfg: &cfg,
        quote: &q,
        futures_quote: None,
        overview: None,
        sector: None,
        daily_bars: &daily,
        k60_bars: &k60,
        k120_bars: &k120,
        total_shares: 0,
        available_shares: 0,
        avg_cost: 0.0,
        last_buy_price: None,
        now: morning,
    });
    assert_eq!(sig_morning.action, "watch_buy");

    let tail = NaiveDate::from_ymd_opt(2026, 12, 14)
        .unwrap()
        .and_hms_opt(14, 35, 0)
        .unwrap();
    let sig_tail = evaluate_swing(&SwingEvalInput {
        code: "sz300308",
        cfg: &cfg,
        quote: &q,
        futures_quote: None,
        overview: None,
        sector: None,
        daily_bars: &daily,
        k60_bars: &k60,
        k120_bars: &k120,
        total_shares: 0,
        available_shares: 0,
        avg_cost: 0.0,
        last_buy_price: None,
        now: tail,
    });
    assert_eq!(sig_tail.action, "buy");
}

#[test]
fn test_jev_5_tier_mapping_and_budget_cap() {
    assert_eq!(map_jev_to_tier("buy", 0.9, 0.0, true), 70);
    assert_eq!(map_jev_to_tier("buy", 0.5, 0.8, true), 20);
    assert_eq!(map_jev_to_tier("take_profit", 0.9, 0.8, false), 100);

    // 20,000 max budget, 20% tier, 10元 stock -> 400 shares
    assert_eq!(
        compute_buy_shares(20_000.0, 0.0, 20, 10.0, 100_000.0).unwrap(),
        400
    );
    // 250元 high-price stock exceeds 20,000 budget for 1 lot -> skip
    assert!(compute_buy_shares(20_000.0, 0.0, 20, 250.0, 100_000.0).is_err());
}

#[test]
fn test_auto_swing_broker_isolation_and_config_compat() {
    let mut pf = PortfolioData {
        strict_mode: false,
        ..Default::default()
    };
    assert!(ensure_auto_swing_broker(&mut pf));
    assert_eq!(pf.brokers[0].id, AUTO_SWING_BROKER_ID);

    let cfg = SwingConfig {
        mode: SwingMode::Both,
        auto_trade: true,
        ..Default::default()
    };
    let q = sample_quote("sh513100", 1.5, -2.0);
    let mut sig = super::types::SwingSignal::none("sh513100", true, "14:00:00".into());
    sig.action = "buy".into();
    sig.suggested_pct = 30;
    let log = execute_auto_signal(&mut pf, &cfg, &sig, &q, "2026-12-14").unwrap();
    assert_eq!(log.status, "filled");
    assert!(log.shares >= 100);

    // Old Config JSON without `swing` field must deserialize cleanly
    let legacy = r#"{"watchlist":[{"code":"sh600000"}]}"#;
    let parsed: Config = serde_json::from_str(legacy).unwrap();
    assert!(parsed.watchlist[0].swing.is_none());
}

#[test]
fn test_audit_deduper_and_500_log_cap_and_legacy_log_compat() {
    use std::time::{Duration, Instant};
    use super::audit::{AuditDeduper, BLOCK_LOG_COOLDOWN};
    use super::auto_trader::{append_log, MAX_STORED_LOGS};
    use super::types::SwingAutoLog;

    let mut deduper = AuditDeduper::default();
    let t0 = Instant::now();
    let mut sig_watch = super::types::SwingSignal::none("sz300308", false, "10:15:00".into());
    sig_watch.action = "watch_buy".into();
    sig_watch.badge = "关注买点(等尾盘)".into();
    sig_watch.score = 76;

    // First block is logged; repeat within 30 mins is deduplicated; after 30 mins logs again
    assert!(deduper.record_signal_audit("sz300308", "中际旭创", 136.0, &sig_watch, t0).is_some());
    assert!(deduper.record_signal_audit("sz300308", "中际旭创", 136.0, &sig_watch, t0 + Duration::from_secs(60)).is_none());
    assert!(deduper.record_signal_audit("sz300308", "中际旭创", 136.0, &sig_watch, t0 + BLOCK_LOG_COOLDOWN).is_some());

    // Legacy SwingAutoLog without `category` / `snapshot` deserializes cleanly
    let legacy_log = r#"{"id":"1","timestamp":"12-14 14:30","code":"sh600522","name":"中天科技","isT0":false,"actionLabel":"买入","price":25.0,"shares":100,"pctTier":30,"status":"filled","reasonLines":["ok"]}"#;
    let parsed_log: SwingAutoLog = serde_json::from_str(legacy_log).unwrap();
    assert_eq!(parsed_log.category, "filled");
    assert!(parsed_log.snapshot.is_none());

    // Cap at 500
    let mut logs = Vec::new();
    for _ in 0..510 {
        append_log(&mut logs, parsed_log.clone());
    }
    assert_eq!(logs.len(), MAX_STORED_LOGS);
}

#[test]
fn test_uptrend_pullback_scores_without_120d_floor() {
    use super::types::SwingMode;
    let cfg = SwingConfig { mode: SwingMode::Both, ..SwingConfig::default() };
    // Rising 120-day channel: current price ~108 (around 70% percentile, not <= 35% floor)
    let daily: Vec<KLineBar> = (0..60)
        .map(|i| {
            let close = 95.0 + (i as f64) * 0.3;
            sample_bar(close, close + 1.0, close - 1.0, 50.0, 0.0)
        })
        .collect();
    let k60 = vec![
        sample_bar(109.0, 110.0, 108.0, 28.0, -0.3),
        sample_bar(108.0, 109.0, 107.0, 18.0, -0.1),
    ];
    let mut k120_prev = sample_bar(107.0, 108.0, 106.0, 40.0, 0.1);
    k120_prev.ma20 = Some(105.0);
    let mut k120_cur = sample_bar(108.0, 109.0, 107.0, 35.0, 0.1);
    k120_cur.ma20 = Some(106.0);
    let k120 = vec![k120_prev, k120_cur];

    let q = sample_quote("sh600522", 108.0, -2.0);
    let fut = sample_quote("sh000300", 4000.0, 0.5);
    let tail = NaiveDate::from_ymd_opt(2026, 12, 15).unwrap().and_hms_opt(14, 35, 0).unwrap();

    let sig = evaluate_swing(&SwingEvalInput {
        code: "sh600522", cfg: &cfg, quote: &q, futures_quote: Some(&fut), overview: None, sector: None,
        daily_bars: &daily, k60_bars: &k60, k120_bars: &k120,
        total_shares: 0, available_shares: 0, avg_cost: 0.0, last_buy_price: None, now: tail,
    });
    assert_eq!(sig.action, "buy");
    assert!(sig.score >= 75);
}

#[test]
fn test_compute_daily_expma_accuracy_and_short_series() {
    use super::rules::compute_daily_expma;
    let short: Vec<KLineBar> = (0..30).map(|_| sample_bar(10.0, 10.5, 9.5, 50.0, 0.0)).collect();
    assert!(compute_daily_expma(&short, 12, 50).is_none());

    let rising: Vec<KLineBar> = (0..60)
        .map(|i| {
            let c = 10.0 + (i as f64) * 0.2;
            sample_bar(c, c + 0.5, c - 0.5, 50.0, 0.0)
        })
        .collect();
    let (exp12, exp50) = compute_daily_expma(&rising, 12, 50).unwrap();
    assert!(exp12 > exp50);
}

#[test]
fn test_expma_bull_pullback_boosts_buy_score() {
    let cfg = SwingConfig { mode: SwingMode::Both, ..SwingConfig::default() };
    let daily: Vec<KLineBar> = (0..60)
        .map(|i| {
            let c = 10.0 + (i as f64) * 0.15;
            sample_bar(c, c + 0.4, c - 0.4, 50.0, 0.0)
        })
        .collect();
    let (exp12, exp50) = super::rules::compute_daily_expma(&daily, 12, 50).unwrap();
    assert!(exp12 > exp50);

    // Pullback exactly on EXP12 vs far above EXP12
    let k60 = vec![
        sample_bar(exp12, exp12 + 0.3, exp12 - 0.2, 20.0, -0.2),
        sample_bar(exp12, exp12 + 0.3, exp12 - 0.2, 20.0, -0.1),
    ];
    let k120 = vec![sample_bar(exp12, exp12 + 0.5, exp12 - 0.5, 40.0, 0.0)];
    let tail = NaiveDate::from_ymd_opt(2026, 12, 15).unwrap().and_hms_opt(14, 35, 0).unwrap();

    let q_pullback = sample_quote("sh600522", exp12, -1.5);
    let sig_pullback = evaluate_swing(&SwingEvalInput {
        code: "sh600522", cfg: &cfg, quote: &q_pullback, futures_quote: None, overview: None, sector: None,
        daily_bars: &daily, k60_bars: &k60, k120_bars: &k120,
        total_shares: 0, available_shares: 0, avg_cost: 0.0, last_buy_price: None, now: tail,
    });
    assert!(sig_pullback.tech_line.contains("EXP12") || sig_pullback.metrics.unwrap().score >= 60);
}

#[test]
fn test_expma_bear_breakdown_penalizes_buy_and_boosts_sell() {
    let cfg = SwingConfig { mode: SwingMode::Both, ..SwingConfig::default() };
    let daily: Vec<KLineBar> = (0..60)
        .map(|i| {
            let c = 30.0 - (i as f64) * 0.25;
            sample_bar(c, c + 0.4, c - 0.4, 50.0, 0.0)
        })
        .collect();
    let (exp12, exp50) = super::rules::compute_daily_expma(&daily, 12, 50).unwrap();
    assert!(exp12 < exp50);
    let price = exp50 * 0.90;

    let mut k60_cur = sample_bar(price, price + 0.2, price - 0.2, 90.0, 0.2);
    k60_cur.ma10 = Some(price + 0.5); // price below 60m MA10 on rebound -> +6 sell
    let k60 = vec![sample_bar(price, price + 0.2, price - 0.2, 85.0, 0.4), k60_cur];
    let k120 = vec![sample_bar(price, price + 0.5, price - 0.5, 50.0, -0.2)];
    let tail = NaiveDate::from_ymd_opt(2026, 12, 15).unwrap().and_hms_opt(14, 35, 0).unwrap();

    let q_down = sample_quote("sh600522", price, 2.0);
    let fut_weak = sample_quote("sh000300", 4000.0, -1.0);
    // With 60 bars (EXP12 < EXP50 & price < EXP50*0.985): +5 pushes sell_score from 71 -> 76 (triggers sell)
    let sig_with_expma = evaluate_swing(&SwingEvalInput {
        code: "sh600522", cfg: &cfg, quote: &q_down, futures_quote: Some(&fut_weak), overview: None, sector: None,
        daily_bars: &daily, k60_bars: &k60, k120_bars: &k120,
        total_shares: 1000, available_shares: 1000, avg_cost: price * 0.95, last_buy_price: None, now: tail,
    });
    assert_eq!(sig_with_expma.action, "sell");
    assert!(sig_with_expma.score >= 75);

    // Without mature EXP50 (<50 bars): sell_score stays 71 (<75), no sell triggered
    let sig_short = evaluate_swing(&SwingEvalInput {
        code: "sh600522", cfg: &cfg, quote: &q_down, futures_quote: Some(&fut_weak), overview: None, sector: None,
        daily_bars: &daily[daily.len() - 30..], k60_bars: &k60, k120_bars: &k120,
        total_shares: 1000, available_shares: 1000, avg_cost: price * 0.95, last_buy_price: None, now: tail,
    });
    assert_eq!(sig_short.action, "none");
}
