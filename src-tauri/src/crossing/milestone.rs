//! Milestone detection for market indices (psychological round numbers).
//!
//! Uses a Schmitt-trigger hysteresis band (±0.1%) combined with intraday trend
//! and volume confirmation so weak rebounds on down days are not mislabeled as
//! strong breakouts.

use std::collections::HashMap;
use std::time::Instant;

use crate::quote::Quote;
use crate::trend_engine::{TrendSignal, TrendState};
use super::anomaly::QuoteSample;
use super::types::{CrossingEvent, MilestoneTone};

/// Hysteresis buffer around each integer milestone (0.1%).
pub const MILESTONE_HYSTERESIS_PCT: f64 = 0.001;
/// Volume ratio threshold (recent rate vs intraday average) for "放量".
pub const MILESTONE_VOLUME_MULT: f64 = 1.5;
/// Minimum elapsed trading minutes when computing fallback volume baseline,
/// smoothing out the 09:30–09:40 opening auction spike.
const MIN_ELAPSED_TRADING_MINS: f64 = 10.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MilestoneZone {
    Above,
    Below,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MilestoneEvidence {
    pub is_high_volume: bool,
    pub upward_confirmed: bool,
    pub downward_confirmed: bool,
}

/// Determine the milestone step size for an index based on its code and price level.
///
/// Rules:
/// - 10,000-level indices (e.g. Shenzhen Component `sz399001` or prices >= 5000.0): 500.0 pt step
/// - 1,000-to-4,000-level indices (e.g. SSE Composite `sh000001`, ChiNext `sz399006`, CSI 300 `sh000300`): 100.0 pt step
pub fn index_milestone_step(code: &str, price: f64) -> f64 {
    let clean = code.trim().to_ascii_lowercase();
    if clean.starts_with("sz399001") || clean.starts_with("sz399106") || price >= 5000.0 {
        500.0
    } else {
        100.0
    }
}

/// Derive volume & trend confirmation from `TrendSignal` when available,
/// falling back to the short-term tick sampling window.
pub fn derive_milestone_evidence(
    quote: &Quote,
    samples: &[QuoteSample],
    trend_signal: Option<&TrendSignal>,
    now: Instant,
) -> MilestoneEvidence {
    let anchor = samples
        .iter()
        .rev()
        .find(|s| now.saturating_duration_since(s.time).as_secs() >= 15);

    let tick_high_vol = if let Some(s) = anchor {
        let dt_secs = now.saturating_duration_since(s.time).as_secs();
        let delta_v = (quote.volume - s.volume).max(0.0);
        if dt_secs >= 15 && delta_v > 0.0 && quote.volume > 0.0 {
            let rate_1min = delta_v / (dt_secs as f64) * 60.0;
            let elapsed = crate::market::elapsed_trading_minutes_from_quote(quote)
                .unwrap_or_else(|| crate::market::elapsed_trading_minutes(crate::market::beijing_now()))
                .max(MIN_ELAPSED_TRADING_MINS);
            let baseline_avg = quote.volume / elapsed;
            baseline_avg > 0.0 && rate_1min >= MILESTONE_VOLUME_MULT * baseline_avg
        } else {
            false
        }
    } else {
        false
    };

    let tick_upward = anchor.is_none_or(|s| quote.price > s.price);
    let tick_downward = anchor.is_none_or(|s| quote.price < s.price);

    if let Some(sig) = trend_signal {
        let is_high_volume = sig
            .vol_ratio
            .map_or(tick_high_vol, |r| r >= MILESTONE_VOLUME_MULT);
        let bearish_state = matches!(
            sig.state,
            TrendState::VwapResistance
                | TrendState::Breakdown
                | TrendState::OrbBreakdownDown
                | TrendState::PanicDumping
                | TrendState::IlliquidDrift
                | TrendState::SoloPlunge
        );
        let bullish_state = matches!(
            sig.state,
            TrendState::SteadyBull
                | TrendState::VolumeSurge
                | TrendState::BreakoutPullback
                | TrendState::BottomRebound
                | TrendState::SpringRebound
                | TrendState::OrbBreakoutUp
                | TrendState::AggressiveBuying
        );

        let upward_confirmed = !bearish_state
            && sig.slope_pct.is_none_or(|s| s >= -0.05)
            && tick_upward;
        let downward_confirmed = !bullish_state
            && sig.slope_pct.is_none_or(|s| s <= 0.05)
            && tick_downward;

        MilestoneEvidence {
            is_high_volume,
            upward_confirmed,
            downward_confirmed,
        }
    } else {
        MilestoneEvidence {
            is_high_volume: tick_high_vol,
            upward_confirmed: tick_upward,
            downward_confirmed: tick_downward,
        }
    }
}

/// Classify the semantic tone of a milestone crossing, or `None` to suppress noise.
pub fn classify_milestone_tone(
    is_breakout: bool,
    change_pct: f64,
    evidence: MilestoneEvidence,
) -> Option<MilestoneTone> {
    if is_breakout {
        if !evidence.upward_confirmed {
            return None;
        }
        if change_pct >= 0.0 {
            Some(if evidence.is_high_volume {
                MilestoneTone::StrongBreakout
            } else {
                MilestoneTone::Breakout
            })
        } else if evidence.is_high_volume {
            Some(MilestoneTone::VolumeReclaim)
        } else {
            None
        }
    } else {
        if !evidence.downward_confirmed {
            return None;
        }
        if change_pct < 0.0 {
            Some(if evidence.is_high_volume {
                MilestoneTone::VolumeBreakdown
            } else {
                MilestoneTone::Breakdown
            })
        } else {
            Some(MilestoneTone::PullbackLoss)
        }
    }
}

/// Evaluate whether an index price move crossed a psychological milestone with
/// Schmitt-trigger hysteresis, trend direction, and volume confirmation.
pub fn evaluate_milestone(
    quote: &Quote,
    prev_price: Option<f64>,
    zones: &mut HashMap<String, MilestoneZone>,
    samples: &[QuoteSample],
    trend_signal: Option<&TrendSignal>,
    now: Instant,
    mut check_cooldown: impl FnMut(&str) -> bool,
) -> Option<CrossingEvent> {
    let prev = prev_price?;
    let curr = quote.price;
    let step = index_milestone_step(&quote.code, curr);
    if step <= 0.0 || prev <= 0.0 || curr <= 0.0 {
        return None;
    }

    let (milestone, is_breakout) = if curr > prev {
        let k = (curr / step).floor() * step;
        if k <= 0.0 {
            return None;
        }
        let z_key = format!("{}:{}", quote.code, k as i64);
        if prev < k && !zones.contains_key(&z_key) {
            zones.insert(z_key.clone(), MilestoneZone::Below);
        }
        if zones.get(&z_key) == Some(&MilestoneZone::Below)
            && curr >= k * (1.0 + MILESTONE_HYSTERESIS_PCT)
        {
            zones.insert(z_key, MilestoneZone::Above);
            (k, true)
        } else {
            return None;
        }
    } else if curr < prev {
        let k = (curr / step).ceil() * step;
        if k <= 0.0 {
            return None;
        }
        let z_key = format!("{}:{}", quote.code, k as i64);
        if prev > k && !zones.contains_key(&z_key) {
            zones.insert(z_key.clone(), MilestoneZone::Above);
        }
        if zones.get(&z_key) == Some(&MilestoneZone::Above)
            && curr <= k * (1.0 - MILESTONE_HYSTERESIS_PCT)
        {
            zones.insert(z_key, MilestoneZone::Below);
            (k, false)
        } else {
            return None;
        }
    } else {
        return None;
    };

    let evidence = derive_milestone_evidence(quote, samples, trend_signal, now);
    let tone = classify_milestone_tone(is_breakout, quote.change_pct, evidence)?;

    let dir_key = if is_breakout { "up" } else { "down" };
    let key = format!("{}:milestone:{dir_key}:{milestone:.0}", quote.code);
    if check_cooldown(&key) {
        Some(CrossingEvent::IndexMilestone {
            code: quote.code.clone(),
            milestone,
            is_breakout,
            price: curr,
            change_pct: quote.change_pct,
            tone,
        })
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    fn mock_index_quote(code: &str, price: f64, change_pct: f64, volume: f64) -> Quote {
        Quote {
            code: code.to_string(),
            name: "测试指数".to_string(),
            price,
            pre_close: price / (1.0 + change_pct / 100.0),
            open: price,
            high: price,
            low: price,
            volume,
            change_pct,
            date: "20261209".to_string(),
            time: "10:30:00".to_string(),
            ..Default::default()
        }
    }

    fn mock_signal(state: TrendState, vol_ratio: Option<f64>, slope_pct: Option<f64>) -> TrendSignal {
        TrendSignal {
            state,
            label: state.label().into(),
            compact_label: state.compact_label().into(),
            score: 0,
            bias_pct: 0.0,
            summary: String::new(),
            updated_at: 0,
            orb_high: None,
            orb_low: None,
            sector_linkage: None,
            fall_attribution: None,
            vol_ratio,
            slope_pct,
        }
    }

    #[test]
    fn test_index_milestone_step() {
        assert_eq!(index_milestone_step("sh000001", 3350.0), 100.0);
        assert_eq!(index_milestone_step("sz399006", 2150.0), 100.0);
        assert_eq!(index_milestone_step("sh000300", 3900.0), 100.0);
        assert_eq!(index_milestone_step("sz399001", 10600.0), 500.0);
        assert_eq!(index_milestone_step("sh000001", 5200.0), 500.0);
    }

    #[test]
    fn test_schmitt_trigger_prevents_oscillation_noise() {
        let mut zones = HashMap::new();
        let now = Instant::now();
        let sig = mock_signal(TrendState::SteadyBull, Some(1.8), Some(0.2));

        // 3398 -> 3401 (below 3403.4 hysteresis): no fire, but arms Below zone
        let q1 = mock_index_quote("sh000001", 3401.0, 1.0, 10000.0);
        assert!(evaluate_milestone(&q1, Some(3398.0), &mut zones, &[], Some(&sig), now, |_| true).is_none());

        // 3401 -> 3404 (>= 3403.4): fires StrongBreakout
        let q2 = mock_index_quote("sh000001", 3404.0, 1.1, 12000.0);
        let ev = evaluate_milestone(&q2, Some(3401.0), &mut zones, &[], Some(&sig), now, |_| true).unwrap();
        assert!(matches!(ev, CrossingEvent::IndexMilestone { milestone: 3400.0, tone: MilestoneTone::StrongBreakout, .. }));

        // Oscillates 3404 -> 3402 -> 3405: still in Above zone (never <= 3396.6), must NOT re-fire!
        let q3 = mock_index_quote("sh000001", 3402.0, 1.05, 13000.0);
        assert!(evaluate_milestone(&q3, Some(3404.0), &mut zones, &[], Some(&sig), now, |_| true).is_none());
        let q4 = mock_index_quote("sh000001", 3405.0, 1.15, 14000.0);
        assert!(evaluate_milestone(&q4, Some(3402.0), &mut zones, &[], Some(&sig), now, |_| true).is_none());
    }

    #[test]
    fn test_green_day_rebound_suppressed_unless_high_volume() {
        let mut zones = HashMap::new();
        let now = Instant::now();
        let q = mock_index_quote("sz399006", 2303.0, -1.50, 10000.0);

        // Flat volume on down day -> suppressed
        let flat_sig = mock_signal(TrendState::Neutral, Some(1.0), Some(0.05));
        assert!(evaluate_milestone(&q, Some(2298.0), &mut zones, &[], Some(&flat_sig), now, |_| true).is_none());

        // High volume on down day -> VolumeReclaim
        let mut zones2 = HashMap::new();
        let vol_sig = mock_signal(TrendState::BottomRebound, Some(1.8), Some(0.15));
        let ev = evaluate_milestone(&q, Some(2298.0), &mut zones2, &[], Some(&vol_sig), now, |_| true).unwrap();
        assert!(matches!(ev, CrossingEvent::IndexMilestone { milestone: 2300.0, is_breakout: true, tone: MilestoneTone::VolumeReclaim, .. }));
    }

    #[test]
    fn test_red_day_pullback_gives_pullback_loss_not_breakdown() {
        let mut zones = HashMap::new();
        let now = Instant::now();
        let q = mock_index_quote("sh000001", 3396.0, 0.85, 10000.0);
        let sig = mock_signal(TrendState::Neutral, Some(1.2), Some(-0.1));

        let ev = evaluate_milestone(&q, Some(3402.0), &mut zones, &[], Some(&sig), now, |_| true).unwrap();
        assert!(matches!(ev, CrossingEvent::IndexMilestone { milestone: 3400.0, is_breakout: false, tone: MilestoneTone::PullbackLoss, .. }));
    }

    #[test]
    fn test_fallback_tick_window_smooths_volume() {
        let mut zones = HashMap::new();
        let t0 = Instant::now();
        let samples = vec![QuoteSample { time: t0, price: 2297.0, volume: 10000.0 }];
        // 20s later, delta_v = 2000 -> rate_1min = 6000; elapsed at 10:30 = 60m -> baseline = 12000/60 = 200 -> 30x!
        let q = mock_index_quote("sz399006", 2303.0, 0.4, 12000.0);
        let ev = evaluate_milestone(&q, Some(2299.0), &mut zones, &samples, None, t0 + Duration::from_secs(20), |_| true).unwrap();
        assert!(matches!(ev, CrossingEvent::IndexMilestone { tone: MilestoneTone::StrongBreakout, .. }));
    }
}
