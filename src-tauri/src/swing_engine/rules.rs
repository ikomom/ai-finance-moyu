//! Settlement classification (T+0 vs T+1), futures anchor mapping,
//! historical context metrics, and 5-tier position sizing helpers.

use crate::quote::KLineBar;

use super::types::SettlementOverride;

/// Determine whether a security settles T+0 under A-share / cross-border rules.
///
/// Convertible bonds, cross-border ETFs, bond/money ETFs, gold/commodity ETFs,
/// and HK/US securities settle T+0. Domestic A-share stocks and domestic equity ETFs settle T+1.
pub fn is_t0_security(code: &str, override_mode: SettlementOverride) -> bool {
    match override_mode {
        SettlementOverride::T0 => return true,
        SettlementOverride::T1 => return false,
        SettlementOverride::Auto => {}
    }

    let clean = code.trim().to_ascii_lowercase();
    if clean.starts_with("hk") || clean.starts_with("us") {
        return true;
    }

    let num = clean.trim_start_matches(|c: char| c.is_alphabetic());

    // Convertible bonds: 11xxxx (SH) / 12xxxx (SZ)
    if num.starts_with("11") || num.starts_with("12") {
        return true;
    }
    // Money / Bond ETFs: 511xxx, 1590xx, 159650, 159816
    if num.starts_with("511")
        || num.starts_with("1590")
        || matches!(num, "159650" | "159816")
    {
        return true;
    }
    // Gold / Commodity ETFs: 518xxx, 159934, 159937, 159980, 159981, 159985
    if num.starts_with("518")
        || matches!(
            num,
            "159934" | "159937" | "159980" | "159981" | "159985"
        )
    {
        return true;
    }
    // Cross-border ETFs: 513xxx, 520xxx, 1595xx, 1596xx, 1597xx, 159941
    if num.starts_with("513")
        || num.starts_with("520")
        || num.starts_with("1595")
        || num.starts_with("1596")
        || num.starts_with("1597")
        || num == "159941"
    {
        return true;
    }

    false
}

/// Map a security to its leading futures / benchmark anchor `(quote_code, label_zh)`.
pub fn futures_anchor_for(code: &str) -> (&'static str, &'static str) {
    let clean = code.trim().to_ascii_lowercase();
    let num = clean.trim_start_matches(|c: char| c.is_alphabetic());

    if num.starts_with("518") || matches!(num, "159934" | "159937") {
        return ("hf_GC", "黄金期货");
    }
    if num.starts_with("51310")
        || num.starts_with("51350")
        || num.starts_with("159941")
        || num.starts_with("159632")
        || clean.starts_with("us")
    {
        return ("usIXIC", "纳指风向");
    }
    if num.starts_with("51318")
        || num.starts_with("51313")
        || num.starts_with("51305")
        || num.starts_with("51333")
        || num.starts_with("159740")
        || clean.starts_with("hk")
    {
        return ("hkHSI", "恒指风向");
    }

    ("sh000300", "大盘/A50风向")
}

/// Historical context computed from daily K-line bars.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct HistoricalContext {
    /// Price percentile in the trailing 120-day range `[0.0, 100.0]`.
    pub hist_pct_120: f64,
    /// Trailing 14-day average true range as percentage of close.
    pub atr_pct: f64,
    /// Trailing 20-day support (min low).
    pub support_20: f64,
    /// Trailing 20-day resistance (max high).
    pub resistance_20: f64,
    /// Required price drop (%) before adding another buy batch.
    pub reentry_cushion_pct: f64,
    pub sample_days: usize,
}

pub fn compute_historical_context(daily_bars: &[KLineBar], current_price: f64) -> HistoricalContext {
    let n = daily_bars.len();
    if n == 0 || current_price <= 0.0 {
        return HistoricalContext {
            hist_pct_120: 50.0,
            atr_pct: 2.5,
            support_20: current_price,
            resistance_20: current_price,
            reentry_cushion_pct: 2.5,
            sample_days: n,
        };
    }

    let win_120 = &daily_bars[n.saturating_sub(120)..];
    let mut low_120 = f64::MAX;
    let mut high_120 = f64::MIN;
    for b in win_120 {
        if b.low > 0.0 && b.low < low_120 {
            low_120 = b.low;
        }
        if b.high > high_120 {
            high_120 = b.high;
        }
    }
    let hist_pct_120 = if high_120 > low_120 && low_120 < f64::MAX {
        ((current_price - low_120) / (high_120 - low_120) * 100.0).clamp(0.0, 100.0)
    } else {
        50.0
    };

    let win_20 = &daily_bars[n.saturating_sub(20)..];
    let mut support_20 = f64::MAX;
    let mut resistance_20 = f64::MIN;
    for b in win_20 {
        if b.low > 0.0 && b.low < support_20 {
            support_20 = b.low;
        }
        if b.high > resistance_20 {
            resistance_20 = b.high;
        }
    }
    if support_20 == f64::MAX {
        support_20 = current_price;
    }
    if resistance_20 == f64::MIN {
        resistance_20 = current_price;
    }

    // 14-day ATR%
    let mut tr_pcts = Vec::new();
    let start_atr = n.saturating_sub(14);
    for i in start_atr..n {
        let b = &daily_bars[i];
        let prev_c = if i > 0 { daily_bars[i - 1].close } else { b.open };
        if prev_c > 0.0 {
            let tr = (b.high - b.low)
                .max((b.high - prev_c).abs())
                .max((b.low - prev_c).abs());
            tr_pcts.push((tr / prev_c) * 100.0);
        }
    }
    let atr_pct = if tr_pcts.is_empty() {
        2.5
    } else {
        (tr_pcts.iter().sum::<f64>() / tr_pcts.len() as f64).clamp(0.8, 12.0)
    };

    let reentry_cushion_pct = (atr_pct * 1.2).max(2.5);

    HistoricalContext {
        hist_pct_120: (hist_pct_120 * 10.0).round() / 10.0,
        atr_pct: (atr_pct * 100.0).round() / 100.0,
        support_20,
        resistance_20,
        reentry_cushion_pct: (reentry_cushion_pct * 100.0).round() / 100.0,
        sample_days: n,
    }
}

/// Map Jev AI decision output into 5 safe sizing tiers: 20 | 30 | 50 | 70 | 100.
/// Never reverses technical trade direction.
pub fn map_jev_to_tier(action: &str, confidence: f64, is_fake_pump: f64, is_buy: bool) -> u8 {
    let conf = confidence.clamp(0.0, 1.0);
    if is_buy {
        if is_fake_pump >= 0.6 || matches!(action, "stop_loss" | "take_profit") {
            return 20;
        }
        if action == "buy" {
            return if conf >= 0.85 {
                70
            } else if conf >= 0.65 {
                50
            } else {
                30
            };
        }
        return if conf >= 0.6 { 30 } else { 20 };
    }

    // Selling side
    if is_fake_pump >= 0.6 || matches!(action, "take_profit" | "stop_loss") {
        return if conf >= 0.85 { 100 } else { 70 };
    }
    if action == "hold" {
        return 30;
    }
    50
}

/// Compute 100-share lot-aligned buy shares strictly capped by `max_budget` and `available_cash`.
pub fn compute_buy_shares(
    max_budget: f64,
    current_cost_value: f64,
    pct_tier: u8,
    price: f64,
    available_cash: f64,
) -> Result<u32, String> {
    if price <= 0.0 || !price.is_finite() {
        return Err("当前价格无效".into());
    }
    let remaining_budget = (max_budget - current_cost_value).max(0.0);
    let lot_cost = price * 100.0;
    if remaining_budget < lot_cost {
        return Err(format!(
            "剩余额度 ¥{remaining_budget:.0} 不足买 1 手（需 ¥{lot_cost:.0}）"
        ));
    }
    if available_cash < lot_cost * 1.001 {
        return Err(format!(
            "账户可用现金 ¥{available_cash:.0} 不足买 1 手（需 ¥{lot_cost:.0}）"
        ));
    }

    let target_amt = (max_budget * (pct_tier as f64 / 100.0))
        .min(remaining_budget)
        .min(available_cash / 1.001);

    let mut lots = (target_amt / lot_cost).floor() as u32;
    if lots == 0 {
        // Fallback to 1 lot if remaining budget and cash allow at least 100 shares
        lots = 1;
    }
    Ok(lots * 100)
}

/// Compute standard trailing EXPMA `(exp_fast, exp_slow)` from daily K-line bars.
/// Returns `None` when the sample has fewer than `slow.max(fast).max(12)` bars so EXP50 is mature.
pub fn compute_daily_expma(bars: &[KLineBar], fast: usize, slow: usize) -> Option<(f64, f64)> {
    let min_len = slow.max(fast).max(12);
    if bars.len() < min_len || fast == 0 || slow == 0 {
        return None;
    }
    let k_fast = 2.0 / (fast as f64 + 1.0);
    let k_slow = 2.0 / (slow as f64 + 1.0);
    let mut ema_fast = bars[0].close;
    let mut ema_slow = bars[0].close;
    for b in &bars[1..] {
        ema_fast = ema_fast * (1.0 - k_fast) + b.close * k_fast;
        ema_slow = ema_slow * (1.0 - k_slow) + b.close * k_slow;
    }
    Some((
        (ema_fast * 100.0).round() / 100.0,
        (ema_slow * 100.0).round() / 100.0,
    ))
}

/// Compute 100-share lot-aligned sell shares from available shares.
pub fn compute_sell_shares(available_shares: u32, pct_tier: u8) -> u32 {
    if available_shares < 100 {
        return 0;
    }
    if pct_tier >= 95 {
        return (available_shares / 100) * 100;
    }
    let raw = ((available_shares as f64) * (pct_tier as f64 / 100.0) / 100.0).round() as u32;
    let lots = raw.max(1).min(available_shares / 100);
    lots * 100
}
