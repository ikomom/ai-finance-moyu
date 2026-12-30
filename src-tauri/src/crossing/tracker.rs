use std::collections::{HashMap, HashSet};
use std::time::{Duration, Instant};

use crate::config::AnomalyAlertConfig;
use crate::quote::Quote;
use super::anomaly::SecurityIntradayState;
use super::types::*;

/// Remembers where each security sat relative to its thresholds last tick.
#[derive(Debug)]
pub struct CrossingTracker {
    pct_band: HashMap<String, Band>,
    /// Whether the price was above each line, indexed positionally.
    line_above: HashMap<String, Vec<bool>>,
    /// Timestamp of the last time an alert event was triggered for a key.
    last_fired: HashMap<String, Instant>,
    /// Timestamp of the last time a desktop notification was fired for a code.
    desktop_notif_fired: HashMap<String, Instant>,
    /// Anti-spam cooldown duration. Repeated alerts for the same event key within this window are throttled.
    cooldown: Duration,
    intraday_states: HashMap<String, SecurityIntradayState>,
    prev_pcts: HashMap<String, f64>,
    prev_prices: HashMap<String, f64>,
    milestone_zones: HashMap<String, super::milestone::MilestoneZone>,
    /// Deduplication keys for KDJ cross alerts: `{code}:kdj:{period}:{bar_date}:{golden|death}`.
    kdj_fired: HashSet<String>,
}

impl Default for CrossingTracker {
    fn default() -> Self {
        Self::new()
    }
}

impl CrossingTracker {
    pub fn new() -> Self {
        Self::with_cooldown(DEFAULT_COOLDOWN)
    }

    /// Tracker instance with cooldown disabled (useful for deterministic unit tests).
    #[allow(dead_code)]
    pub fn without_cooldown() -> Self {
        Self::with_cooldown(Duration::ZERO)
    }

    pub fn with_cooldown(cooldown: Duration) -> Self {
        Self {
            pct_band: HashMap::new(),
            line_above: HashMap::new(),
            last_fired: HashMap::new(),
            desktop_notif_fired: HashMap::new(),
            cooldown,
            intraday_states: HashMap::new(),
            prev_pcts: HashMap::new(),
            prev_prices: HashMap::new(),
            milestone_zones: HashMap::new(),
            kdj_fired: HashSet::new(),
        }
    }

    #[allow(dead_code)]
    pub fn set_cooldown(&mut self, cooldown: Duration) {
        self.cooldown = cooldown;
    }

    fn check_cooldown(
        last_fired: &mut HashMap<String, Instant>,
        cooldown: Duration,
        key: &str,
        now: Instant,
    ) -> bool {
        if cooldown.is_zero() {
            return true;
        }
        if let Some(&last) = last_fired.get(key) {
            if now.saturating_duration_since(last) < cooldown {
                return false;
            }
        }
        last_fired.insert(key.to_string(), now);
        true
    }

    /// Feed one observation. Returns whatever crossed *on this tick*, which is
    /// usually nothing.
    #[allow(dead_code)]
    pub fn update(&mut self, spec: &WatchSpec, price: f64, pct: f64) -> Vec<CrossingEvent> {
        self.update_at(spec, price, pct, Instant::now())
    }

    /// Feed one observation at an explicit timestamp.
    pub fn update_at(
        &mut self,
        spec: &WatchSpec,
        price: f64,
        pct: f64,
        now: Instant,
    ) -> Vec<CrossingEvent> {
        let mut events = Vec::new();

        // --- 涨跌提醒: adaptive multi-tiered percent band with hysteresis and trajectory awareness ---
        if spec.alert_pct.is_some() {
            let tiers = crate::crossing::tiers::adaptive_threshold_tiers(&spec.code, spec.alert_pct);
            let prev_pct = self.prev_pcts.insert(spec.code.clone(), pct);

            let mut tier_events = Vec::new();
            for (idx, &threshold) in tiers.iter().enumerate() {
                let tier = (idx + 1) as u8;
                let tier_key = format!("{}:tier:{}", spec.code, tier);
                let prev_band = self.pct_band.get(&tier_key).copied();
                let new_band = match prev_band {
                    None => band_of(pct, threshold),
                    next => next_band(next.unwrap(), pct, threshold),
                };
                self.pct_band.insert(tier_key.clone(), new_band);

                match prev_band {
                    Some(prev) if prev != new_band && new_band != Band::In => {
                        let dir_key = match new_band {
                            Band::Above => "above",
                            Band::Below => "below",
                            Band::In => "in",
                        };
                        let key = format!("{}:pct:{}:{:.1}", spec.code, dir_key, threshold);
                        if Self::check_cooldown(&mut self.last_fired, self.cooldown, &key, now) {
                            let is_pullback = match new_band {
                                Band::Above => prev_pct.map(|p| p > pct).unwrap_or(false),
                                Band::Below => prev_pct.map(|p| p < pct).unwrap_or(false),
                                _ => false,
                            };
                            tier_events.push(CrossingEvent::AlertPct {
                                code: spec.code.clone(),
                                pct,
                                side: new_band,
                                threshold,
                                is_pullback,
                                tier,
                                price,
                            });
                        }
                    }
                    _ => {}
                }
            }

            if !tier_events.is_empty() {
                if let Some(best) = tier_events.into_iter().max_by_key(|e| match e {
                    CrossingEvent::AlertPct { tier, .. } => *tier,
                    _ => 0,
                }) {
                    events.push(best);
                }
            }
        }

        // --- 自定义价位线 ---
        if !spec.price_lines.is_empty() {
            let slot = self
                .line_above
                .entry(spec.code.clone())
                .or_insert_with(|| spec.price_lines.iter().map(|l| price >= l.price).collect());

            if slot.len() != spec.price_lines.len() {
                *slot = spec.price_lines.iter().map(|l| price >= l.price).collect();
                return events;
            }

            for (_i, line) in spec.price_lines.iter().enumerate() {
                let now_above = price >= line.price;
                let was_above = slot[_i];
                slot[_i] = now_above;

                if now_above == was_above {
                    continue;
                }
                let fired = match line.direction {
                    LineDirection::Above => now_above,
                    LineDirection::Below => !now_above,
                };
                if fired {
                    let key = format!("{}:line:{:.2}:{:?}", spec.code, line.price, line.direction);
                    if Self::check_cooldown(&mut self.last_fired, self.cooldown, &key, now) {
                        events.push(CrossingEvent::PriceLine {
                            code: spec.code.clone(),
                            line: line.clone(),
                            price,
                            change_pct: pct,
                        });
                    }
                }
            }
        }

        events
    }

    /// Update quote with price line / pct band checks AND intraday anomaly detection.
    pub fn update_quote(
        &mut self,
        spec: &WatchSpec,
        quote: &Quote,
        anomaly_cfg: &AnomalyAlertConfig,
    ) -> Vec<CrossingEvent> {
        self.update_quote_at_with_trend(spec, quote, anomaly_cfg, None, Instant::now())
    }

    pub fn update_quote_with_trend(
        &mut self,
        spec: &WatchSpec,
        quote: &Quote,
        anomaly_cfg: &AnomalyAlertConfig,
        trend_signal: Option<&crate::trend_engine::TrendSignal>,
    ) -> Vec<CrossingEvent> {
        self.update_quote_at_with_trend(spec, quote, anomaly_cfg, trend_signal, Instant::now())
    }

    pub fn update_quote_at(
        &mut self,
        spec: &WatchSpec,
        quote: &Quote,
        anomaly_cfg: &AnomalyAlertConfig,
        now: Instant,
    ) -> Vec<CrossingEvent> {
        self.update_quote_at_with_trend(spec, quote, anomaly_cfg, None, now)
    }

    pub fn update_quote_at_with_trend(
        &mut self,
        spec: &WatchSpec,
        quote: &Quote,
        anomaly_cfg: &AnomalyAlertConfig,
        trend_signal: Option<&crate::trend_engine::TrendSignal>,
        now: Instant,
    ) -> Vec<CrossingEvent> {
        if crate::auction_engine::is_index_symbol(&quote.code) {
            if quote.price <= 0.0 {
                return Vec::new();
            }
            let mut events = self.update_at(spec, quote.price, quote.change_pct, now);
            let prev_p = self.prev_prices.insert(spec.code.clone(), quote.price);
            let state = self.intraday_states.entry(spec.code.clone()).or_default();
            state.samples.push(super::anomaly::QuoteSample {
                time: now,
                price: quote.price,
                volume: quote.volume,
            });
            state
                .samples
                .retain(|s| now.saturating_duration_since(s.time).as_secs() <= 120);

            if anomaly_cfg.index_milestones {
                let last_fired = &mut self.last_fired;
                let cooldown = self.cooldown;
                if let Some(ev) = super::milestone::evaluate_milestone(
                    quote,
                    prev_p,
                    &mut self.milestone_zones,
                    &state.samples,
                    trend_signal,
                    now,
                    |k| Self::check_cooldown(last_fired, cooldown, k, now),
                ) {
                    events.push(ev);
                }
            }
            return events;
        }

        let mut events = self.update_at(spec, quote.price, quote.change_pct, now);
        if super::tiers::should_suppress_bullish_pct_breakout(quote, trend_signal) {
            events.retain(|e| {
                !matches!(
                    e,
                    CrossingEvent::AlertPct {
                        side: Band::Above,
                        is_pullback: false,
                        ..
                    }
                )
            });
        }

        if quote.price <= 0.0 {
            return events;
        }

        let state = self.intraday_states.entry(spec.code.clone()).or_default();
        let last_fired = &mut self.last_fired;
        let cooldown = self.cooldown;

        let anomaly_events = state.update_quote_anomalies(
            &spec.code,
            quote,
            anomaly_cfg,
            now,
            |key, cd| {
                let actual_cd = if cooldown.is_zero() { Duration::ZERO } else { cd };
                Self::check_cooldown(last_fired, actual_cd, key, now)
            },
        );

        events.extend(anomaly_events);
        events
    }

    /// Evaluate 1-minute intraday MACD golden/death cross for a security or index.
    pub fn update_intraday_macd(
        &mut self,
        quote: &Quote,
        trend: &crate::quote::Trend,
        index_trend: Option<&crate::quote::Trend>,
        anomaly_cfg: &AnomalyAlertConfig,
        now: Instant,
    ) -> Option<CrossingEvent> {
        if !anomaly_cfg.intraday_macd_cross || quote.price <= 0.0 {
            return None;
        }
        let last_fired = &mut self.last_fired;
        let cooldown = self.cooldown;
        super::macd_cross::evaluate_intraday_macd_cross(quote, trend, index_trend, |key, cd| {
            let actual_cd = if cooldown.is_zero() { Duration::ZERO } else { cd };
            Self::check_cooldown(last_fired, actual_cd, key, now)
        })
    }

    /// Evaluate a K-line series for KDJ low golden cross / high death cross.
    pub fn update_kdj_cross(
        &mut self,
        quote: &Quote,
        period: &str,
        bars: &[crate::quote::KLineBar],
        anomaly_cfg: &AnomalyAlertConfig,
    ) -> Option<CrossingEvent> {
        if !anomaly_cfg.kdj_cross || quote.price <= 0.0 {
            return None;
        }
        let kdj_fired = &mut self.kdj_fired;
        super::kdj_cross::evaluate_kdj_cross_with_thresholds(
            quote,
            period,
            bars,
            anomaly_cfg.kdj_low_d,
            anomaly_cfg.kdj_high_d,
            |key| kdj_fired.insert(key),
        )
    }

    /// Check whether a desktop system notification is allowed for this security.
    /// Rate-limited to at most 1 desktop notification per security per 60 seconds.
    pub fn allow_desktop_notification(&mut self, code: &str, now: Instant) -> bool {
        if self.cooldown.is_zero() {
            return true;
        }
        const DESKTOP_COOLDOWN: Duration = Duration::from_secs(60);
        if let Some(&last) = self.desktop_notif_fired.get(code) {
            if now.saturating_duration_since(last) < DESKTOP_COOLDOWN {
                return false;
            }
        }
        self.desktop_notif_fired.insert(code.to_string(), now);
        true
    }

    /// Reset intraday anomaly tracking states across session/day boundaries.
    pub fn reset_intraday(&mut self) {
        self.intraday_states.clear();
        self.desktop_notif_fired.clear();
        self.milestone_zones.clear();
        self.kdj_fired.clear();
        self.last_fired.retain(|k, _| {
            !k.contains(":broken_")
                && !k.contains(":vol_burst")
                && !k.contains(":near_")
                && !k.contains(":sealed_")
                && !k.contains(":seal_loosening")
                && !k.contains(":rapid_")
                && !k.contains(":extreme_")
                && !k.contains(":milestone:")
                && !k.contains(":macd_")
        });
    }

    /// Drop remembered state for codes no longer watched, so removed-then-
    /// re-added securities re-arm from scratch.
    pub fn retain(&mut self, keep: &[String]) {
        self.pct_band.retain(|k, _| {
            k.split_once(':')
                .map(|(code, _)| keep.iter().any(|c| c == code))
                .unwrap_or_else(|| keep.contains(k))
        });
        self.prev_pcts.retain(|k, _| keep.contains(k));
        self.prev_prices.retain(|k, _| keep.contains(k));
        self.line_above.retain(|k, _| keep.contains(k));
        self.desktop_notif_fired.retain(|k, _| keep.contains(k));
        self.intraday_states.retain(|k, _| keep.contains(k));
        self.milestone_zones.retain(|k, _| {
            k.split_once(':')
                .map(|(code, _)| keep.iter().any(|c| c == code))
                .unwrap_or(false)
        });
        self.last_fired.retain(|k, _| {
            k.split_once(':')
                .map(|(code, _)| keep.iter().any(|c| c == code))
                .unwrap_or(false)
        });
        self.kdj_fired.retain(|k| {
            k.split_once(':')
                .map(|(code, _)| keep.iter().any(|c| c == code))
                .unwrap_or(false)
        });
    }
}
