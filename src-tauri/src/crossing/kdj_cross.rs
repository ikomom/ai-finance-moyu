//! Multi-period KDJ(9, 3, 3) low golden cross / high death cross detector.
//!
//! Designed for configurable periods (`30m` / `60m` / `120m` / `day` / `week`,
//! defaulting to `120m` + `day`). Deduplication is keyed per `(code, period,
//! bar.date, direction)` so each candle emits at most one alert per direction
//! while still notifying in real time during continuous trading.

use crate::quote::{KLineBar, Quote};

use super::types::CrossingEvent;

/// Upper bound of D for a valid low-position golden cross (A-share swing standard: 30; strict oversold: 20).
pub const KDJ_GOLDEN_MAX_D: f64 = 30.0;
/// Lower bound of D for a valid high-position death cross (A-share swing standard: 70; strict overbought: 80).
pub const KDJ_DEATH_MIN_D: f64 = 70.0;
/// Minimum |K - D| spread to suppress borderline flickering.
pub const KDJ_MIN_SPREAD: f64 = 1.0;
/// Minimum K-line history required before firing alerts.
pub const KDJ_MIN_BARS: usize = 12;

/// Valid period identifiers in display order.
pub const VALID_KDJ_PERIODS: &[&str] = &["30m", "60m", "120m", "day", "week"];

/// Human-readable Chinese label for a K-line period identifier.
pub fn period_label(period: &str) -> &'static str {
    match period {
        "30m" => "30m",
        "60m" => "60m",
        "120m" => "120m",
        "day" => "日线",
        "week" => "周线",
        _ => "K线",
    }
}

/// Filter and deduplicate configured KDJ periods in canonical order.
pub fn sanitize_kdj_periods(periods: &[String]) -> Vec<String> {
    let mut out = Vec::new();
    for valid in VALID_KDJ_PERIODS {
        if periods.iter().any(|p| p == valid) {
            out.push((*valid).to_string());
        }
    }
    out
}

/// Evaluate the latest bar of a K-line series using the default 30 / 70 D thresholds.
#[cfg_attr(not(test), allow(dead_code))]
pub fn evaluate_kdj_cross<F>(
    quote: &Quote,
    period: &str,
    bars: &[KLineBar],
    check_dedup: F,
) -> Option<CrossingEvent>
where
    F: FnMut(String) -> bool,
{
    evaluate_kdj_cross_with_thresholds(
        quote,
        period,
        bars,
        KDJ_GOLDEN_MAX_D,
        KDJ_DEATH_MIN_D,
        check_dedup,
    )
}

/// Evaluate the latest bar of a K-line series for a low golden cross or high death cross
/// with configurable D-value bounds (`low_d` clamped to `[5, 50]`, `high_d` clamped to `[50, 95]`).
pub fn evaluate_kdj_cross_with_thresholds<F>(
    quote: &Quote,
    period: &str,
    bars: &[KLineBar],
    low_d: f64,
    high_d: f64,
    mut check_dedup: F,
) -> Option<CrossingEvent>
where
    F: FnMut(String) -> bool,
{
    if crate::market::is_index(&quote.code) || quote.price <= 0.0 || bars.len() < KDJ_MIN_BARS {
        return None;
    }

    let low_d = low_d.clamp(5.0, 50.0);
    let high_d = high_d.clamp(50.0, 95.0);

    let prev = &bars[bars.len() - 2];
    let cur = &bars[bars.len() - 1];

    // Guard halted / flat zero-volume candles.
    if cur.volume <= 0.0 && (cur.high - cur.low).abs() < 1e-6 {
        return None;
    }

    let (pk, pd, pj) = (prev.k?, prev.d?, prev.j?);
    let (k, d, j) = (cur.k?, cur.d?, cur.j?);

    // Suppress golden-cross alerts while pinned at limit-down.
    let limit_down_pinned = quote.change_pct <= -9.5 && (quote.price - quote.low).abs() < 1e-6;

    let is_low_golden = !limit_down_pinned
        && pk <= pd
        && k > d
        && d <= low_d
        && j > pj
        && (k - d) >= KDJ_MIN_SPREAD;

    let is_high_death = pk >= pd
        && k < d
        && d >= high_d
        && j < pj
        && (d - k) >= KDJ_MIN_SPREAD;

    let is_golden = if is_low_golden {
        true
    } else if is_high_death {
        false
    } else {
        return None;
    };

    let dir = if is_golden { "golden" } else { "death" };
    let key = format!("{}:kdj:{}:{}:{}", quote.code, period, cur.date, dir);
    if !check_dedup(key) {
        return None;
    }

    Some(CrossingEvent::KdjCross {
        code: quote.code.clone(),
        period: period.to_string(),
        is_golden,
        k,
        d,
        j,
        price: quote.price,
        change_pct: quote.change_pct,
    })
}
