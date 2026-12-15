use crate::crossing::macd_cross::evaluate_intraday_macd_cross;
use crate::crossing::types::CrossingEvent;
use crate::quote::{Quote, Trend, TrendPoint};

fn mk_trend(code: &str, pre: f64, prices: &[f64], avg_offset: f64) -> Trend {
    Trend {
        code: code.into(),
        date: "20261215".into(),
        pre_close: pre,
        points: prices
            .iter()
            .enumerate()
            .map(|(i, &p)| TrendPoint {
                time: 930 + i as u32,
                price: p,
                cum_volume: (i as f64 + 1.0) * 1000.0,
                cum_amount: (i as f64 + 1.0) * p * 1000.0,
                avg_price: p + avg_offset,
            })
            .collect(),
    }
}

fn mk_quote(code: &str, pre: f64, price: f64, high: f64) -> Quote {
    Quote {
        code: code.into(),
        name: "测试".into(),
        price,
        pre_close: pre,
        high,
        change_pct: (price - pre) / pre * 100.0,
        ..Default::default()
    }
}

#[test]
fn stock_and_index_golden_cross_and_cooldown() {
    let mut stock_p = vec![8.49; 6];
    stock_p.extend([8.42, 8.35, 8.28, 8.22, 8.18, 8.14, 8.11, 8.10, 8.12, 8.15, 8.19, 8.23, 8.27]);
    let st = mk_trend("sz002565", 8.49, &stock_p, 0.14);
    let q = mk_quote("sz002565", 8.49, 8.27, 8.49);

    let mut idx_up_p = vec![2322.0; 10];
    idx_up_p.extend([2310.0, 2298.0, 2286.0, 2278.0, 2275.0, 2282.0, 2290.0, 2297.0, 2302.0, 2303.0, 2305.0]);
    let idx_up = mk_trend("sz399006", 2322.0, &idx_up_p, 18.0);

    let ev = evaluate_intraday_macd_cross(&q, &st, Some(&idx_up), |_, _| true).unwrap();
    assert!(matches!(ev, CrossingEvent::IntradayMacdCross { is_golden: true, index_resonant: true, .. }));
    assert!(ev.badge().contains("低位金叉"));

    let mut idx_dn_p = vec![2322.0; 10];
    idx_dn_p.extend([2315.0, 2308.0, 2300.0, 2292.0, 2284.0, 2275.0]);
    let idx_dn = mk_trend("sz399006", 2322.0, &idx_dn_p, 0.0);
    assert!(evaluate_intraday_macd_cross(&q, &st, Some(&idx_dn), |_, _| true).is_none());

    let iq = mk_quote("sz399006", 2322.0, 2305.0, 2322.0);
    let iev = evaluate_intraday_macd_cross(&iq, &idx_up, None, |_, _| true).unwrap();
    assert!(matches!(iev, CrossingEvent::IntradayMacdCross { is_golden: true, .. }));

    assert!(evaluate_intraday_macd_cross(&q, &st, Some(&idx_up), |_, _| false).is_none());
}

#[test]
fn high_point_death_cross_and_sideways_suppression() {
    let mut prices = vec![10.00; 10];
    prices.extend([10.08, 10.16, 10.25, 10.33, 10.38, 10.40, 10.41, 10.40, 10.35, 10.25, 10.18, 10.14]);
    let st = mk_trend("sh600522", 10.00, &prices, -0.05);
    let q = mk_quote("sh600522", 10.00, 10.14, 10.41);
    let ev = evaluate_intraday_macd_cross(&q, &st, None, |_, _| true).unwrap();
    assert!(matches!(ev, CrossingEvent::IntradayMacdCross { is_golden: false, .. }));

    // Tight high-level sideways consolidation (10.31 -> 10.29, <0.45% drop from 10m high) must not alert
    let mut flat = vec![10.00; 8];
    flat.extend([10.12, 10.22, 10.30, 10.31, 10.30, 10.30, 10.29, 10.30, 10.29, 10.29, 10.29]);
    let st_flat = mk_trend("sh600522", 10.00, &flat, -0.12);
    let q_flat = mk_quote("sh600522", 10.00, 10.29, 10.31);
    assert!(evaluate_intraday_macd_cross(&q_flat, &st_flat, None, |_, _| true).is_none());
}

#[test]
fn limit_down_pin_and_waterfall_waves_suppressed() {
    // 1. Pinned near limit-down (pre_close 12.47, limit_down 11.22, price 11.23)
    let mut pin_p = vec![12.47; 6];
    pin_p.extend([12.1, 11.8, 11.5, 11.35, 11.25, 11.22, 11.22, 11.22, 11.22, 11.23, 11.25, 11.28, 11.23]);
    let st_pin = mk_trend("sz002015", 12.47, &pin_p, 0.35);
    let q_pin = mk_quote("sz002015", 12.47, 11.23, 12.47);
    assert!(evaluate_intraday_macd_cross(&q_pin, &st_pin, None, |_, _| true).is_none());

    // 2. Two prior failed underwater waves in a falling-VWAP waterfall
    let wf_p = [
        12.47, 12.35, 12.20, 12.05, 12.10, 12.14, 12.16, 12.12, // wave 1 bounce -> fails below 12.05
        11.95, 11.82, 11.75, 11.80, 11.85, 11.87, 11.83,        // wave 2 bounce -> fails below 11.75
        11.68, 11.58, 11.52, 11.55, 11.60, 11.64,               // wave 3 golden cross
    ];
    let mut st_wf = mk_trend("sz002015", 12.47, &wf_p, 0.0);
    for (i, pt) in st_wf.points.iter_mut().enumerate() {
        pt.avg_price = 12.45 - (i as f64) * 0.03; // steadily falling VWAP (> -0.35% over 30m)
    }
    let q_wf = mk_quote("sz002015", 12.47, 11.64, 12.47);
    assert!(evaluate_intraday_macd_cross(&q_wf, &st_wf, None, |_, _| true).is_none());
}
