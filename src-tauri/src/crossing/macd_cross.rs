//! 1-minute intraday MACD(12, 26, 9) golden/death cross detector for global anomaly alerts.
//!
//! Uses structural morphology (limit-down pin guard, active DIF turn + real lift/drop,
//! and repeated failed underwater wave suppression in one-way waterfalls) rather than rigid
//! arbitrary drop cutoffs. Cooldown: 30 minutes per security per direction.

use std::time::Duration;

use crate::quote::{Quote, Trend, TrendPoint};

use super::types::CrossingEvent;

pub const MACD_CROSS_COOLDOWN: Duration = Duration::from_secs(30 * 60);

/// Compute `(dif, dea, hist)` series for standard MACD(12, 26, 9) over minute prices.
pub fn compute_intraday_macd(points: &[TrendPoint]) -> Vec<(f64, f64, f64)> {
    let mut out = Vec::with_capacity(points.len());
    if points.is_empty() {
        return out;
    }
    let (k12, k26, k9) = (2.0 / 13.0, 2.0 / 27.0, 2.0 / 10.0);
    let mut ema12 = points[0].price;
    let mut ema26 = points[0].price;
    let mut dea = 0.0;
    for (i, p) in points.iter().enumerate() {
        if i > 0 {
            ema12 = p.price * k12 + ema12 * (1.0 - k12);
            ema26 = p.price * k26 + ema26 * (1.0 - k26);
        }
        let dif = ema12 - ema26;
        dea = if i == 0 { dif } else { dif * k9 + dea * (1.0 - k9) };
        out.push((dif, dea, 2.0 * (dif - dea)));
    }
    out
}

pub fn benchmark_index_for(code: &str) -> (&'static str, &'static str) {
    let c = code.trim().to_lowercase();
    if c.starts_with("sz300") || c.starts_with("sz301") || c.starts_with("sz002") || c.starts_with("sz159") {
        ("sz399006", "sh000001")
    } else {
        ("sh000001", "sz399006")
    }
}

fn inspect_index(trend: Option<&Trend>) -> (bool, bool, bool) {
    let Some(t) = trend.filter(|t| t.points.len() >= 15) else {
        return (false, false, false);
    };
    let pts = &t.points;
    let n = pts.len();
    let macd = compute_intraday_macd(pts);
    let tail_start = n.saturating_sub(8).max(1);

    let crossed_up = (tail_start..n).any(|i| macd[i - 1].2 <= 0.0 && macd[i].2 > 0.0);
    let hist_rising_uw = n >= 3 && macd[n - 1].0 < 0.0 && macd[n - 1].2 > macd[n - 2].2 && macd[n - 2].2 > macd[n - 3].2;
    let w15_low = pts[n.saturating_sub(15)..].iter().map(|p| p.price).fold(f64::INFINITY, f64::min);
    let cur_p = pts[n - 1].price;
    let rebounded = w15_low > 0.0 && ((cur_p - w15_low) / w15_low * 100.0) >= 0.25;

    let acc_down = n >= 3
        && w15_low > 0.0
        && ((cur_p - w15_low) / w15_low * 100.0) <= 0.10
        && macd[n - 1].2 < 0.0
        && macd[n - 1].2 < macd[n - 2].2
        && macd[n - 2].2 < macd[n - 3].2;

    let crossed_dn = (tail_start..n).any(|i| macd[i - 1].2 >= 0.0 && macd[i].2 < 0.0);
    let fading = n >= 3 && macd[n - 1].0 > 0.0 && macd[n - 1].2 < macd[n - 2].2 && macd[n - 2].2 < macd[n - 3].2;

    (crossed_up || hist_rising_uw || rebounded, acc_down, crossed_dn || fading)
}

/// Count how many earlier underwater positive-hist waves (`dif < 0 && hist > 0`)
/// subsequently broke below their own wave low before the current turn window.
fn count_failed_underwater_waves(pts: &[TrendPoint], macd: &[(f64, f64, f64)]) -> usize {
    let limit = pts.len().saturating_sub(3);
    if limit < 6 {
        return 0;
    }
    let mut wave_mins: Vec<(usize, f64)> = Vec::new();
    let mut in_wave = false;
    let mut cur_min = f64::INFINITY;

    for i in 0..limit {
        let (dif, _, hist) = macd[i];
        if dif < 0.0 && hist > 0.0 {
            if !in_wave {
                in_wave = true;
                cur_min = pts[i].price;
            } else {
                cur_min = cur_min.min(pts[i].price);
            }
        } else if in_wave {
            wave_mins.push((i, cur_min));
            in_wave = false;
        }
    }

    wave_mins
        .into_iter()
        .filter(|&(end_idx, wmin)| {
            pts[end_idx..limit].iter().any(|p| p.price < wmin * 0.998)
        })
        .count()
}

fn has_volume_or_buy_support(quote: &Quote, pts: &[TrendPoint]) -> bool {
    let n = pts.len();
    if n < 14 || pts[n - 1].cum_volume <= 0.0 {
        return quote.active_buy_ratio == 0.0 || quote.active_buy_ratio >= 0.45;
    }
    let min_vol = |i: usize| (pts[i].cum_volume - pts[i - 1].cum_volume).max(0.0);
    let recent_3_avg = (n - 3..n).map(&min_vol).sum::<f64>() / 3.0;
    let prev_10_start = n.saturating_sub(13).max(1);
    let prev_10_end = n - 3;
    let prev_cnt = (prev_10_end - prev_10_start).max(1) as f64;
    let prev_10_avg = (prev_10_start..prev_10_end).map(&min_vol).sum::<f64>() / prev_cnt;

    if prev_10_avg <= 0.0 {
        return true;
    }
    recent_3_avg >= prev_10_avg * 0.70 || quote.active_buy_ratio >= 0.45
}

pub fn evaluate_intraday_macd_cross(
    quote: &Quote,
    trend: &Trend,
    index_trend: Option<&Trend>,
    mut check_cooldown: impl FnMut(&str, Duration) -> bool,
) -> Option<CrossingEvent> {
    let pts = &trend.points;
    let n = pts.len();
    if n < 18 {
        return None;
    }
    let price = if quote.price > 0.0 { quote.price } else { pts[n - 1].price };
    let vwap_at = |idx: usize| -> f64 {
        if pts[idx].avg_price > 0.0 {
            pts[idx].avg_price
        } else {
            let s = idx.saturating_sub(19);
            pts[s..=idx].iter().map(|p| p.price).sum::<f64>() / ((idx - s + 1) as f64)
        }
    };
    let vwap = vwap_at(n - 1);
    if price <= 0.0 || vwap <= 0.0 {
        return None;
    }

    let is_idx = crate::market::is_index(&quote.code);
    let macd = compute_intraday_macd(pts);
    let bias_pct = (price - vwap) / vwap * 100.0;
    let day_high = pts.iter().map(|p| p.price).fold(quote.high.max(price), f64::max);
    let pullback_pct = if day_high > 0.0 { (day_high - price) / day_high * 100.0 } else { 0.0 };
    let pre_close = if quote.pre_close > 0.0 { quote.pre_close } else { trend.pre_close };
    let surge_from_pre = if pre_close > 0.0 { (day_high - pre_close) / pre_close * 100.0 } else { 0.0 };
    let peak_bias = pts
        .iter()
        .enumerate()
        .map(|(i, p)| {
            let b = vwap_at(i);
            if b > 0.0 { (p.price - b) / b * 100.0 } else { 0.0 }
        })
        .fold(f64::NEG_INFINITY, f64::max);

    let r10 = &pts[n.saturating_sub(10)..];
    let recent_10m_min = r10.iter().map(|p| p.price).fold(f64::INFINITY, f64::min);
    let recent_10m_max = r10.iter().map(|p| p.price).fold(f64::NEG_INFINITY, f64::max);
    let lift_from_10m_low = if recent_10m_min > 0.0 { (price - recent_10m_min) / recent_10m_min * 100.0 } else { 0.0 };
    let drop_from_10m_high = if recent_10m_max > 0.0 { (recent_10m_max - price) / recent_10m_max * 100.0 } else { 0.0 };

    let recent_15m_min_bias = (n.saturating_sub(15)..n)
        .map(|i| {
            let b = vwap_at(i);
            if b > 0.0 { (pts[i].price - b) / b * 100.0 } else { 0.0 }
        })
        .fold(f64::INFINITY, f64::min);

    let (idx_up, idx_acc_down, idx_dn) = if is_idx { (false, false, false) } else { inspect_index(index_trend) };
    let tail_start = n.saturating_sub(3).max(1);

    // 1. High-point death cross (高位死叉)
    let (min_surge, min_peak_bias, min_pb_sell, min_drop_10m) = if is_idx { (0.8, 0.6, 0.4, 0.20) } else { (2.0, 1.5, 1.0, 0.45) };
    let macd_dead_cross = (tail_start..n)
        .any(|i| (macd[i].0 > 0.0 || macd[i - 1].0 > 0.0) && macd[i - 1].2 >= 0.0 && macd[i].2 < 0.0);
    let active_dif_down = n >= 4 && macd[n - 1].0 < macd[n - 4].0;
    if (surge_from_pre >= min_surge || peak_bias >= min_peak_bias)
        && pullback_pct >= min_pb_sell
        && drop_from_10m_high >= min_drop_10m
        && active_dif_down
        && macd_dead_cross
    {
        let key = format!("{}:macd_death", quote.code);
        if check_cooldown(&key, MACD_CROSS_COOLDOWN) {
            return Some(CrossingEvent::IntradayMacdCross {
                code: quote.code.clone(),
                is_golden: false,
                price,
                change_pct: quote.change_pct,
                bias_pct: (bias_pct * 100.0).round() / 100.0,
                pullback_pct: (pullback_pct * 100.0).round() / 100.0,
                index_resonant: idx_dn,
            });
        }
    }

    // 2. Low-point golden cross (低位金叉)
    if !is_idx {
        if let Some((_, limit_down)) = crate::market::calculate_limit_prices(&quote.code, &quote.name, pre_close) {
            if price <= limit_down * 1.005 {
                return None;
            }
        }
    }
    let (max_bias, max_min_bias, min_drop, min_pb_buy, min_lift) = if is_idx {
        (-0.45, -0.7, 0.7, 0.8, 0.15)
    } else {
        (-1.0, -1.5, 1.5, 1.8, 0.35)
    };
    let macd_golden_cross = (tail_start..n)
        .any(|i| (macd[i].0 < 0.0 || macd[i - 1].0 < 0.0) && macd[i - 1].2 <= 0.0 && macd[i].2 > 0.0);
    let active_dif_up = n >= 4 && macd[n - 1].0 > macd[n - 4].0;
    let vwap_30 = vwap_at(n.saturating_sub(30));
    let vwap_slope_30m = if vwap_30 > 0.0 { (vwap - vwap_30) / vwap_30 * 100.0 } else { 0.0 };
    let waterfall_trapped = !is_idx
        && count_failed_underwater_waves(pts, &macd) >= 2
        && vwap_slope_30m <= -0.35
        && price < vwap;

    if (bias_pct <= max_bias || recent_15m_min_bias <= max_min_bias)
        && (pullback_pct >= min_pb_buy || quote.change_pct <= -min_drop)
        && lift_from_10m_low >= min_lift
        && active_dif_up
        && macd_golden_cross
        && !idx_acc_down
        && !waterfall_trapped
        && (is_idx || has_volume_or_buy_support(quote, pts))
    {
        let key = format!("{}:macd_golden", quote.code);
        if check_cooldown(&key, MACD_CROSS_COOLDOWN) {
            return Some(CrossingEvent::IntradayMacdCross {
                code: quote.code.clone(),
                is_golden: true,
                price,
                change_pct: quote.change_pct,
                bias_pct: (bias_pct * 100.0).round() / 100.0,
                pullback_pct: (pullback_pct * 100.0).round() / 100.0,
                index_resonant: idx_up,
            });
        }
    }

    None
}
