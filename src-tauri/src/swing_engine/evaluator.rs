//! Pure multi-layer technical evaluator:
//! Macro/Futures -> Sector Linkage -> 120m/60m MAs, MACD/KDJ & Historical Context.

use chrono::{NaiveDateTime, Timelike};

use crate::market_overview::{MarketOverview, SectorLinkage};
use crate::quote::{KLineBar, Quote};

use super::rules::{compute_daily_expma, compute_historical_context, futures_anchor_for, is_t0_security};
use super::types::{SwingConfig, SwingMetricSnapshot, SwingSignal};

/// Inputs needed to evaluate a single security without holding any state locks.
pub struct SwingEvalInput<'a> {
    pub code: &'a str,
    pub cfg: &'a SwingConfig,
    pub quote: &'a Quote,
    pub futures_quote: Option<&'a Quote>,
    pub overview: Option<&'a MarketOverview>,
    pub sector: Option<&'a SectorLinkage>,
    pub daily_bars: &'a [KLineBar],
    pub k60_bars: &'a [KLineBar],
    pub k120_bars: &'a [KLineBar],
    pub total_shares: u32,
    pub available_shares: u32,
    pub avg_cost: f64,
    pub last_buy_price: Option<f64>,
    pub now: NaiveDateTime,
}

fn is_tail_confirm_window(now: NaiveDateTime) -> bool {
    let mins = now.hour() * 60 + now.minute();
    (14 * 60 + 30..=14 * 60 + 55).contains(&mins)
}

/// Evaluate swing & intraday-T signal purely from technical & historical context.
pub fn evaluate_swing(input: &SwingEvalInput<'_>) -> SwingSignal {
    let is_t0 = is_t0_security(input.code, input.cfg.settlement);
    let updated_at = input.now.format("%H:%M:%S").to_string();

    if !input.cfg.mode.is_enabled() || input.quote.price <= 0.0 {
        return SwingSignal::none(input.code, is_t0, updated_at);
    }

    let price = input.quote.price;
    let hist = compute_historical_context(input.daily_bars, price);
    let mut degraded = input.k60_bars.is_empty() || input.daily_bars.len() < 5;

    let cushion_ok = match input.last_buy_price {
        Some(prev) if prev > 0.0 && input.total_shares >= 100 => {
            ((prev - price) / prev) * 100.0 >= hist.reentry_cushion_pct
        }
        _ => true,
    };

    // 0. Hard Stop-Loss check when holding position
    if input.total_shares >= 100 && input.avg_cost > 0.0 && input.cfg.stop_loss_pct > 0.0 {
        let pnl_pct = ((price - input.avg_cost) / input.avg_cost) * 100.0;
        if pnl_pct <= -input.cfg.stop_loss_pct {
            if !is_t0 && input.available_shares < 100 {
                let mut sig = SwingSignal::none(input.code, is_t0, updated_at);
                sig.action = "locked".into();
                sig.badge = "锁仓风控".into();
                sig.tech_line = format!(
                    "浮亏 {pnl_pct:.1}% 已触及 -{:.1}% 止损线，但今日买入锁仓，明日开盘注意减仓",
                    input.cfg.stop_loss_pct
                );
                return sig;
            }
            return SwingSignal {
                code: input.code.to_string(),
                action: "stop_loss".into(),
                badge: "波段止损".into(),
                is_t0,
                score: 95,
                suggested_pct: 100,
                sizing_source: "fixed".into(),
                macro_line: "风控优先：当前持仓已触及波段硬止损线".into(),
                sector_line: "防止小亏拖成深套，优先保全本金".into(),
                tech_line: format!(
                    "现价 {price:.2} 较成本 {:.2} 回撤 {pnl_pct:.1}%（止损线 -{:.1}%）",
                    input.avg_cost, input.cfg.stop_loss_pct
                ),
                jev_note: None,
                degraded,
                updated_at,
                metrics: Some(SwingMetricSnapshot {
                    score: 95, hist_pct_120: hist.hist_pct_120, k60_j: 0.0, k60_macd: 0.0,
                    suggested_pct: 100, sizing_source: "fixed".into(), block_reason: None,
                }),
            };
        }
    }

    // 1. Layer 1: Macro & Futures (0..=25)
    let (_, anchor_label) = futures_anchor_for(input.code);
    let fut_pct = input.futures_quote.map(|q| q.change_pct);
    let breadth_ratio = input.overview.and_then(|o| {
        let total = o.up_count + o.down_count;
        if total > 0 { Some(o.up_count as f64 / total as f64) } else { None }
    });
    if fut_pct.is_none() && input.overview.is_none() {
        degraded = true;
    }

    let (macro_buy_score, macro_sell_score, macro_line_buy, macro_line_sell) = match fut_pct {
        Some(fp) if fp >= 0.35 => (
            22u8, 10u8,
            format!("{anchor_label}偏强 ({fp:+.2}%)，外围风向支持低吸"),
            format!("{anchor_label}仍偏强 ({fp:+.2}%)，高抛仅宜分批"),
        ),
        Some(fp) if fp <= -0.8 => (
            8u8, 22u8,
            format!("{anchor_label}走弱 ({fp:+.2}%)，大环境偏逆风"),
            format!("{anchor_label}转弱 ({fp:+.2}%)，冲高宜加速落袋"),
        ),
        Some(fp) => (
            16u8, 16u8,
            format!("{anchor_label}平稳 ({fp:+.2}%)，无系统性拖累"),
            format!("{anchor_label}震荡 ({fp:+.2}%)，适合按技术位兑现"),
        ),
        None => {
            let b_txt = breadth_ratio
                .map(|r| format!("全市场上涨家数占比 {:.0}%", r * 100.0))
                .unwrap_or_else(|| "部分风向数据暂缺，按中性环境处理".into());
            let b_score = breadth_ratio.map(|r| if r >= 0.55 { 20 } else if r <= 0.3 { 10 } else { 15 }).unwrap_or(13);
            (b_score, 26 - b_score, b_txt.clone(), b_txt)
        }
    };

    // 2. Layer 2: Sector linkage (0..=25)
    let (sec_buy, sec_sell, sec_line_buy, sec_line_sell) = if let Some(sec) = input.sector {
        let stage = sec.sectors.first().map(|s| s.stage.as_str()).unwrap_or("normal");
        match stage {
            "accumulating" | "surging" => (
                22u8, 12u8,
                format!("{}板块走强 ({:+.2}%)，个股回踩属良性蓄势", sec.sector_name, sec.sector_change_pct),
                format!("{}板块偏强 ({:+.2}%)，谨防卖飞可留底仓", sec.sector_name, sec.sector_change_pct),
            ),
            "cooling" => (
                8u8, 23u8,
                format!("{}板块退潮 ({:+.2}%)，低吸需更严防接飞刀", sec.sector_name, sec.sector_change_pct),
                format!("{}板块退潮 ({:+.2}%)，逢反抽宜优先落袋", sec.sector_name, sec.sector_change_pct),
            ),
            _ => (
                15u8, 16u8,
                format!("{}板块平稳 ({:+.2}%)，按个股结构择机", sec.sector_name, sec.sector_change_pct),
                format!("{}板块平盘震荡 ({:+.2}%)，超涨可高抛", sec.sector_name, sec.sector_change_pct),
            ),
        }
    } else {
        degraded = true;
        (13, 13, "板块联动数据暂缺，仅参考大盘与个股位置".into(), "板块联动数据暂缺，按个股超涨兑现".into())
    };

    // 3. Layer 3: 120m MA20 + 60m MA10/MACD/KDJ + Historical percentile (0..=50)
    let k120_last = input.k120_bars.last();
    let k120_prev = if input.k120_bars.len() >= 2 { Some(&input.k120_bars[input.k120_bars.len() - 2]) } else { None };
    let k60_last = input.k60_bars.last();
    let k60_prev = if input.k60_bars.len() >= 2 { Some(&input.k60_bars[input.k60_bars.len() - 2]) } else { None };

    let above_120m_ma20 = k120_last.and_then(|b| b.ma20).map(|m| price >= m * 0.985).unwrap_or(true);
    let is_120m_uptrend = above_120m_ma20
        && match (k120_last.and_then(|b| b.ma20), k120_prev.and_then(|b| b.ma20)) {
            (Some(cur), Some(prev)) => cur > prev,
            _ => false,
        };
    let k60_j = k60_last.and_then(|b| b.j).unwrap_or(50.0);
    let k60_macd_cur = k60_last.and_then(|b| b.macd).unwrap_or(0.0);
    let k60_macd_prev = k60_prev.and_then(|b| b.macd).unwrap_or(k60_macd_cur);
    let k60_ma10 = k60_last.and_then(|b| b.ma10).unwrap_or(price);

    // Intraday deviation from pre_close calibrated by ATR%
    let day_chg = input.quote.change_pct;
    let oversold_day_thresh = -(hist.atr_pct * 0.8).clamp(1.2, 4.5);
    let overbought_day_thresh = (hist.atr_pct * 0.9).clamp(1.5, 5.0);

    let mut tech_buy: u8 = 0;
    if hist.hist_pct_120 <= 35.0 {
        tech_buy += 15;
    } else if is_120m_uptrend && price <= k60_ma10 * 1.015 {
        tech_buy += 13; // 上升趋势良性回踩 60m 均线，不强求跌到 120 日地板
    } else if hist.hist_pct_120 <= 55.0 {
        tech_buy += 8;
    }
    if above_120m_ma20 { tech_buy += 10; }
    if k60_j <= 22.0 { tech_buy += 12; } else if k60_j <= 35.0 { tech_buy += 6; }
    if k60_macd_cur < 0.0 && k60_macd_cur > k60_macd_prev { tech_buy += 8; } // 绿柱缩短
    if day_chg <= oversold_day_thresh || (input.cfg.mode.includes_intraday_t() && day_chg <= -1.2) {
        tech_buy += 5;
    }

    let mut tech_sell: u8 = 0;
    if hist.hist_pct_120 >= 75.0 { tech_sell += 14; } else if hist.hist_pct_120 >= 60.0 { tech_sell += 7; }
    if k60_j >= 88.0 { tech_sell += 14; } else if k60_j >= 75.0 { tech_sell += 7; }
    if k60_macd_cur > 0.0 && k60_macd_cur < k60_macd_prev { tech_sell += 10; } // 红柱缩短
    if price < k60_ma10 && day_chg > 0.5 { tech_sell += 6; }
    if day_chg >= overbought_day_thresh || (input.cfg.mode.includes_intraday_t() && day_chg >= 1.5) {
        tech_sell += 6;
    }

    // Gentle daily EXP12/EXP50 trend filter (keeps Layer 3 capped at 50)
    let mut expma_buy_note = String::new();
    if let Some((exp12, exp50)) = compute_daily_expma(input.daily_bars, 12, 50) {
        if exp12 > exp50 && price >= exp12 * 0.985 && price <= exp12 * 1.02 {
            tech_buy = (tech_buy + 6).min(50);
            expma_buy_note = format!("，多头回踩EXP12({exp12:.2})支撑");
        } else if exp12 < exp50 && price < exp50 * 0.985 {
            tech_buy = tech_buy.saturating_sub(6);
            tech_sell = (tech_sell + 5).min(50);
        }
    }

    let buy_score = macro_buy_score + sec_buy + tech_buy.min(50);
    let sell_score = macro_sell_score + sec_sell + tech_sell.min(50);

    let make_sig = |action: &str, badge: &str, score: u8, pct: u8, m_line: String, s_line: String, t_line: String, block: Option<String>| SwingSignal {
        code: input.code.to_string(),
        action: action.into(),
        badge: badge.into(),
        is_t0,
        score,
        suggested_pct: pct,
        sizing_source: "fixed".into(),
        macro_line: m_line,
        sector_line: s_line,
        tech_line: t_line,
        jev_note: None,
        degraded,
        updated_at: updated_at.clone(),
        metrics: Some(SwingMetricSnapshot {
            score,
            hist_pct_120: hist.hist_pct_120,
            k60_j: (k60_j * 10.0).round() / 10.0,
            k60_macd: (k60_macd_cur * 1000.0).round() / 1000.0,
            suggested_pct: pct,
            sizing_source: "fixed".into(),
            block_reason: block,
        }),
    };

    // T+1 Locked check (bought today, zero available shares): mute all sell signals
    if !is_t0 && input.total_shares > 0 && input.available_shares < 100 && sell_score >= 65 {
        return make_sig(
            "locked", "今日已买·锁仓", sell_score, 50, macro_line_sell, sec_line_sell,
            "今日新买入筹码受 T+1 限制暂不可卖，已自动静默卖出提醒".into(),
            Some("T+1今日买入锁仓，静默卖出".into()),
        );
    }

    // Sell evaluation (when holding available shares)
    if input.available_shares >= 100 && sell_score >= 75 && sell_score >= buy_score {
        let badge = if input.cfg.mode.includes_intraday_t() && !input.cfg.mode.includes_swing() { "可高抛" } else { "波段卖点" };
        return make_sig(
            "sell", badge, sell_score, 50, macro_line_sell, sec_line_sell,
            format!("处于近120日 {:.0}% 分位，60m KDJ J={k60_j:.0} 偏高且动能放缓", hist.hist_pct_120),
            None,
        );
    }

    // Buy evaluation (check reentry cushion if already holding)
    if !cushion_ok && buy_score >= 75 {
        return make_sig(
            "none", "", buy_score, 30, macro_line_buy, sec_line_buy,
            format!("现价 {price:.2} 未达补仓安全垫（需再跌 ≥ {:.1}%）", hist.reentry_cushion_pct),
            Some(format!("未达补仓安全垫(需再跌≥{:.1}%)", hist.reentry_cushion_pct)),
        );
    }

    if cushion_ok && buy_score >= 65 {
        let need_tail = !is_t0 && input.total_shares < 100 && input.cfg.mode.includes_swing();
        if buy_score >= 75 && (!need_tail || is_tail_confirm_window(input.now)) {
            let badge = if input.cfg.mode.includes_intraday_t() && input.total_shares >= 100 { "可低吸" } else { "波段买点" };
            return make_sig(
                "buy", badge, buy_score, 30, macro_line_buy, sec_line_buy,
                format!("处于近120日 {:.0}% 低位区，贴近支撑 {:.2}，60m KDJ J={k60_j:.0} 拐头企稳{expma_buy_note}", hist.hist_pct_120, hist.support_20),
                None,
            );
        }
        if need_tail {
            return make_sig(
                "watch_buy", "关注买点(等尾盘)", buy_score, 30, macro_line_buy, sec_line_buy,
                format!("已进入近120日 {:.0}% 低位观察区，T+1 需待 14:30 尾盘确认企稳", hist.hist_pct_120),
                Some("T+1空仓早盘等14:30尾盘确认".into()),
            );
        }
    }

    SwingSignal::none(input.code, is_t0, updated_at)
}
