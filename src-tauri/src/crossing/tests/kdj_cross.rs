use std::collections::HashSet;

use crate::config::AnomalyAlertConfig;
use crate::crossing::kdj_cross::{
    evaluate_kdj_cross, evaluate_kdj_cross_with_thresholds, sanitize_kdj_periods,
};
use crate::crossing::types::CrossingEvent;
use crate::crossing::CrossingTracker;
use crate::quote::{KLineBar, Quote};

fn stock_quote(code: &str, price: f64, change_pct: f64) -> Quote {
    Quote {
        code: code.to_string(),
        name: "测试股份".to_string(),
        price,
        pre_close: 10.0,
        open: 10.0,
        high: price + 0.1,
        low: price - 0.1,
        volume: 50000.0,
        change: price - 10.0,
        change_pct,
        date: "20261230".to_string(),
        time: "10:30:00".to_string(),
        ..Default::default()
    }
}

fn bar(date: &str, k: f64, d: f64, j: f64, volume: f64) -> KLineBar {
    KLineBar {
        date: date.to_string(),
        open: 10.0,
        close: 10.2,
        high: 10.3,
        low: 9.9,
        volume,
        ma5: None,
        ma10: None,
        ma20: None,
        dif: None,
        dea: None,
        macd: None,
        k: Some(k),
        d: Some(d),
        j: Some(j),
    }
}

fn series_with_tail(prev: KLineBar, cur: KLineBar) -> Vec<KLineBar> {
    let mut bars = Vec::with_capacity(12);
    for i in 0..10 {
        bars.push(bar(&format!("2026-12-{:02}", i + 1), 50.0, 50.0, 50.0, 1000.0));
    }
    bars.push(prev);
    bars.push(cur);
    bars
}

#[test]
fn low_golden_cross_fires_and_formats_price_pct() {
    let q = stock_quote("sh600519", 14.42, 1.55);
    let bars = series_with_tail(
        bar("2026-12-29", 22.0, 26.0, 14.0, 1200.0),
        bar("2026-12-30", 30.0, 28.0, 34.0, 1500.0),
    );
    let mut seen = HashSet::new();
    let ev = evaluate_kdj_cross(&q, "120m", &bars, |k| seen.insert(k)).unwrap();
    assert!(matches!(
        ev,
        CrossingEvent::KdjCross {
            is_golden: true,
            ..
        }
    ));
    let msg = ev.message(&q.name);
    assert!(msg.contains("120m KDJ低位金叉"));
    assert!(msg.contains("现价 14.42 (今日 +1.55%)"));
}

#[test]
fn golden_cross_above_d30_and_death_cross_below_d70_are_filtered() {
    let q = stock_quote("sh600519", 14.42, 1.55);

    let mid_golden = series_with_tail(
        bar("2026-12-29", 36.0, 38.0, 32.0, 1200.0),
        bar("2026-12-30", 42.0, 39.0, 48.0, 1500.0),
    );
    assert!(evaluate_kdj_cross(&q, "day", &mid_golden, |_| true).is_none());
    // Custom threshold D<=40 accepts D=39.
    assert!(evaluate_kdj_cross_with_thresholds(&q, "day", &mid_golden, 40.0, 80.0, |_| true).is_some());

    let mid_death = series_with_tail(
        bar("2026-12-29", 68.0, 66.0, 72.0, 1200.0),
        bar("2026-12-30", 62.0, 65.0, 56.0, 1500.0),
    );
    assert!(evaluate_kdj_cross(&q, "day", &mid_death, |_| true).is_none());
    // Custom threshold D>=65 accepts D=65.
    assert!(evaluate_kdj_cross_with_thresholds(&q, "day", &mid_death, 20.0, 65.0, |_| true).is_some());
}

#[test]
fn high_death_cross_fires_and_narrow_spread_is_filtered() {
    let q = stock_quote("sh600519", 18.80, -1.20);

    let high_death = series_with_tail(
        bar("2026-12-29", 78.0, 75.0, 84.0, 1200.0),
        bar("2026-12-30", 69.0, 73.0, 61.0, 1500.0),
    );
    let ev = evaluate_kdj_cross(&q, "day", &high_death, |_| true).unwrap();
    assert!(matches!(ev, CrossingEvent::KdjCross { is_golden: false, .. }));
    assert!(ev.message(&q.name).contains("日线 KDJ高位死叉"));
    assert!(ev.message(&q.name).contains("现价 18.80 (今日 -1.20%)"));

    let narrow = series_with_tail(
        bar("2026-12-29", 24.8, 25.0, 24.4, 1200.0),
        bar("2026-12-30", 25.5, 25.0, 26.5, 1500.0),
    );
    assert!(evaluate_kdj_cross(&q, "120m", &narrow, |_| true).is_none());
}

#[test]
fn tracker_dedups_same_bar_and_refires_next_bar() {
    let mut t = CrossingTracker::new();
    let cfg = AnomalyAlertConfig::default();
    let q = stock_quote("sh600519", 14.42, 1.55);

    let bars1 = series_with_tail(
        bar("2026-12-29 11:30", 22.0, 26.0, 14.0, 1200.0),
        bar("2026-12-30 11:30", 30.0, 28.0, 34.0, 1500.0),
    );
    assert!(t.update_kdj_cross(&q, "120m", &bars1, &cfg).is_some());
    assert!(t.update_kdj_cross(&q, "120m", &bars1, &cfg).is_none());

    let bars2 = series_with_tail(
        bar("2026-12-30 11:30", 22.0, 26.0, 14.0, 1200.0),
        bar("2026-12-30 15:00", 31.0, 28.5, 36.0, 1500.0),
    );
    assert!(t.update_kdj_cross(&q, "120m", &bars2, &cfg).is_some());
}

#[test]
fn suppresses_index_and_limit_down_pin() {
    let idx = stock_quote("sh000001", 3300.0, -0.5);
    let bars = series_with_tail(
        bar("2026-12-29", 22.0, 26.0, 14.0, 1200.0),
        bar("2026-12-30", 30.0, 28.0, 34.0, 1500.0),
    );
    assert!(evaluate_kdj_cross(&idx, "120m", &bars, |_| true).is_none());

    let mut ld = stock_quote("sh600519", 9.0, -10.0);
    ld.low = 9.0;
    assert!(evaluate_kdj_cross(&ld, "120m", &bars, |_| true).is_none());
}

#[test]
fn legacy_anomaly_config_defaults_and_period_sanitization() {
    let legacy = r#"{"rapidChange":true,"intradayExtremes":true,"volumeBurst":true,"limitBoard":true}"#;
    let cfg: AnomalyAlertConfig = serde_json::from_str(legacy).unwrap();
    assert!(cfg.kdj_cross);
    assert_eq!(cfg.kdj_periods, vec!["120m", "day"]);
    assert_eq!(cfg.kdj_low_d, 30.0);
    assert_eq!(cfg.kdj_high_d, 70.0);

    let sanitized = sanitize_kdj_periods(&[
        "day".into(),
        "invalid".into(),
        "30m".into(),
        "day".into(),
        "120m".into(),
    ]);
    assert_eq!(sanitized, vec!["30m", "120m", "day"]);
}
