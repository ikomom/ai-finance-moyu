//! Formatting logic for CrossingEvent badges and human-readable messages.

use super::types::{Band, CrossingEvent, LimitBoardKind, LineDirection, MilestoneTone};

impl CrossingEvent {
    /// Compact badge text for multi-anomaly composite alerts.
    pub fn badge(&self) -> String {
        match self {
            CrossingEvent::AlertPct { pct, threshold, side, is_pullback, .. } => {
                match side {
                    Band::Above => {
                        if *is_pullback {
                            format!("⚠️回落+{threshold:.1}%({pct:+.2}%)")
                        } else {
                            format!("📈突破+{threshold:.1}%({pct:+.2}%)")
                        }
                    }
                    Band::Below => {
                        if *is_pullback {
                            format!("反弹-{threshold:.1}%({pct:+.2}%)")
                        } else {
                            format!("📉跌破-{threshold:.1}%({pct:+.2}%)")
                        }
                    }
                    Band::In => format!("区间±{threshold:.1}%({pct:+.2}%)"),
                }
            }
            CrossingEvent::PriceLine { line, price, .. } => {
                let dir = match line.direction {
                    LineDirection::Above => "上穿",
                    LineDirection::Below => "下穿",
                };
                let label = line.label.as_deref().unwrap_or("价位线");
                format!("{dir}{label}({price:.2})")
            }
            CrossingEvent::RapidChange { pct_delta, is_surge, .. } => {
                if *is_surge {
                    format!("🚀急速拉升(+{pct_delta:.2}%)")
                } else {
                    format!("⚡急速跳水(-{pct_delta:.2}%)")
                }
            }
            CrossingEvent::IntradayExtreme { is_new_high, .. } => {
                if *is_new_high {
                    "📈创日内新高".to_string()
                } else {
                    "📉创日内新低".to_string()
                }
            }
            CrossingEvent::VolumeBurst { is_surge, multiple, .. } => {
                if *is_surge {
                    format!("💥盘口扫盘({multiple:.1}x)")
                } else {
                    format!("💥盘口砸盘({multiple:.1}x)")
                }
            }
            CrossingEvent::LimitBoard { board_kind, .. } => {
                match board_kind {
                    LimitBoardKind::NearLimitUp => "🔴逼近涨停".to_string(),
                    LimitBoardKind::SealedLimitUp { .. } => "🔒封死涨停".to_string(),
                    LimitBoardKind::SealLoosening { drop_pct, .. } => format!("⚡封单骤降(-{drop_pct:.0}%)"),
                    LimitBoardKind::BrokenLimitUp => "⚠️涨停炸板".to_string(),
                    LimitBoardKind::NearLimitDown => "🟢逼近跌停".to_string(),
                    LimitBoardKind::SealedLimitDown { .. } => "🔒封死跌停".to_string(),
                    LimitBoardKind::BrokenLimitDown => "🚀跌停翘板".to_string(),
                }
            }
            CrossingEvent::IndexMilestone { milestone, tone, .. } => match tone {
                MilestoneTone::StrongBreakout => format!("🚀强势突破{milestone:.0}点"),
                MilestoneTone::Breakout => format!("📈突破{milestone:.0}点"),
                MilestoneTone::VolumeReclaim => format!("📈放量收复{milestone:.0}点"),
                MilestoneTone::VolumeBreakdown => format!("💥放量跌破{milestone:.0}点"),
                MilestoneTone::Breakdown => format!("📉跌破{milestone:.0}点"),
                MilestoneTone::PullbackLoss => format!("⚠️回落失守{milestone:.0}点"),
            },
            CrossingEvent::IntradayMacdCross { is_golden, change_pct, .. } => {
                if *is_golden {
                    format!("📈低位金叉({change_pct:+.2}%)")
                } else {
                    format!("📉高位死叉({change_pct:+.2}%)")
                }
            }
            CrossingEvent::KdjCross { period, is_golden, change_pct, .. } => {
                let p_lbl = super::kdj_cross::period_label(period);
                if *is_golden {
                    format!("📈{p_lbl} KDJ金叉({change_pct:+.2}%)")
                } else {
                    format!("📉{p_lbl} KDJ死叉({change_pct:+.2}%)")
                }
            }
        }
    }

    /// Human-readable line for a system notification.
    pub fn message(&self, name: &str) -> String {
        match self {
            CrossingEvent::AlertPct { pct, threshold, side, is_pullback, tier, price, .. } => {
                let tail = if *price > 0.0 {
                    format!("现价 {price:.2} (今日 {pct:+.2}%)")
                } else {
                    format!("今日涨跌 {pct:+.2}%")
                };
                match side {
                    Band::Above => {
                        if *is_pullback {
                            format!("{name} ⚠️ 当日涨幅回落至 +{threshold:.1}%，{tail}")
                        } else if *tier >= 3 {
                            format!("{name} 🔥 当日涨幅突破 +{threshold:.1}%！{tail}")
                        } else if *tier == 2 {
                            format!("{name} 🚀 当日涨幅冲破 +{threshold:.1}%！{tail}")
                        } else {
                            format!("{name} 📈 当日涨幅突破 +{threshold:.1}%！{tail}")
                        }
                    }
                    Band::Below => {
                        if *is_pullback {
                            format!("{name} 当日跌幅收窄回升至 -{threshold:.1}%，{tail}")
                        } else if *tier >= 3 {
                            format!("{name} 💥 当日跌幅跌破 -{threshold:.1}%！{tail}")
                        } else if *tier == 2 {
                            format!("{name} ⚡ 当日跌幅跌破 -{threshold:.1}%！{tail}")
                        } else {
                            format!("{name} 📉 当日跌幅跌破 -{threshold:.1}%！{tail}")
                        }
                    }
                    Band::In => {
                        if *price > 0.0 {
                            format!("{name} 现价 {price:.2} (今日 {pct:+.2}%)，已回到 ±{threshold:.1}% 区间内")
                        } else {
                            format!("{name} 今日涨跌 {pct:+.2}%，已回到 ±{threshold:.1}% 区间内")
                        }
                    }
                }
            }
            CrossingEvent::PriceLine { line, price, change_pct, .. } => {
                let label = line.label.as_deref().unwrap_or("价位线");
                let dir = match line.direction {
                    LineDirection::Above => "上穿",
                    LineDirection::Below => "下穿",
                };
                format!("{name} {dir} {label} {:.2}，现价 {price:.2} (今日 {change_pct:+.2}%)", line.price)
            }
            CrossingEvent::RapidChange { pct_delta, is_surge, price, change_pct, .. } => {
                if *is_surge {
                    format!("{name} 🚀 急速拉升！短线急拉 +{pct_delta:.2}%，现价 {price:.2} (今日 {change_pct:+.2}%)")
                } else {
                    format!("{name} ⚡ 急速跳水！短线急跌 -{pct_delta:.2}%，现价 {price:.2} (今日 {change_pct:+.2}%)")
                }
            }
            CrossingEvent::IntradayExtreme { is_new_high, price, change_pct, .. } => {
                if *is_new_high {
                    format!("{name} 📈 突破日内新高！现价 {price:.2} (今日 {change_pct:+.2}%)")
                } else {
                    format!("{name} 📉 跌破日内新低！现价 {price:.2} (今日 {change_pct:+.2}%)")
                }
            }
            CrossingEvent::VolumeBurst {
                is_surge,
                delta_pct,
                change_pct,
                multiple,
                price,
                ..
            } => {
                if *is_surge {
                    format!(
                        "{name} 💥 盘口主买扫盘！短线放量推升 +{delta_pct:.2}%，成交激增 {multiple:.1}x，现价 {price:.2} (今日 {change_pct:+.2}%)"
                    )
                } else {
                    format!(
                        "{name} 💥 盘口主卖砸盘！短线放量打压 -{delta_pct:.2}%，成交激增 {multiple:.1}x，现价 {price:.2} (今日 {change_pct:+.2}%)"
                    )
                }
            }
            CrossingEvent::LimitBoard { board_kind, price, change_pct, .. } => {
                match board_kind {
                    LimitBoardKind::NearLimitUp => format!("{name} 🔴 逼近涨停！现价 {price:.2} (今日 {change_pct:+.2}%)"),
                    LimitBoardKind::SealedLimitUp { seal_hands } => {
                        format!("{name} 🔒 封死涨停！封单 {seal_hands:.0} 手，现价 {price:.2} (今日 {change_pct:+.2}%)")
                    }
                    LimitBoardKind::SealLoosening { peak_hands, current_hands, drop_pct } => {
                        format!("{name} ⚡ 涨停封单骤降！从 {peak_hands:.0} 手降至 {current_hands:.0} 手 (-{drop_pct:.0}%)，谨防开板！")
                    }
                    LimitBoardKind::BrokenLimitUp => format!("{name} ⚠️ 涨停炸板！现价 {price:.2} (今日 {change_pct:+.2}%)"),
                    LimitBoardKind::NearLimitDown => format!("{name} 🟢 逼近跌停！现价 {price:.2} (今日 {change_pct:+.2}%)"),
                    LimitBoardKind::SealedLimitDown { seal_hands } => {
                        format!("{name} 🔒 封死跌停！封单 {seal_hands:.0} 手，现价 {price:.2} (今日 {change_pct:+.2}%)")
                    }
                    LimitBoardKind::BrokenLimitDown => format!("{name} 🚀 跌停翘板！现价 {price:.2} (今日 {change_pct:+.2}%)"),
                }
            }
            CrossingEvent::IndexMilestone { milestone, tone, price, change_pct, .. } => match tone {
                MilestoneTone::StrongBreakout => {
                    format!("{name} 🚀 强势突破 {milestone:.0} 点大关！现报 {price:.2} (今日 {change_pct:+.2}%)")
                }
                MilestoneTone::Breakout => {
                    format!("{name} 📈 突破 {milestone:.0} 点大关！现报 {price:.2} (今日 {change_pct:+.2}%)")
                }
                MilestoneTone::VolumeReclaim => {
                    format!("{name} 📈 放量收复 {milestone:.0} 点关口！现报 {price:.2} (今日 {change_pct:+.2}%)")
                }
                MilestoneTone::VolumeBreakdown => {
                    format!("{name} 💥 放量跌破 {milestone:.0} 点整数关口！现报 {price:.2} (今日 {change_pct:+.2}%)")
                }
                MilestoneTone::Breakdown => {
                    format!("{name} 📉 跌破 {milestone:.0} 点整数关口！现报 {price:.2} (今日 {change_pct:+.2}%)")
                }
                MilestoneTone::PullbackLoss => {
                    format!("{name} ⚠️ 回落失守 {milestone:.0} 点关口！现报 {price:.2} (今日 {change_pct:+.2}%)")
                }
            },
            CrossingEvent::IntradayMacdCross {
                is_golden,
                price,
                change_pct,
                bias_pct,
                pullback_pct,
                index_resonant,
                ..
            } => {
                let tag = if *index_resonant { "(指数共振)" } else { "" };
                if *is_golden {
                    format!("{name} 📈 分时低位金叉{tag}！偏离均线 {bias_pct:+.2}%，现价 {price:.2} (今日 {change_pct:+.2}%)")
                } else {
                    format!("{name} 📉 分时高位死叉{tag}！自高点回落 -{pullback_pct:.2}%，现价 {price:.2} (今日 {change_pct:+.2}%)")
                }
            }
            CrossingEvent::KdjCross {
                period,
                is_golden,
                k,
                d,
                j,
                price,
                change_pct,
                ..
            } => {
                let p_lbl = super::kdj_cross::period_label(period);
                if *is_golden {
                    format!("{name} 📈 {p_lbl} KDJ低位金叉(K:{k:.0} D:{d:.0} J:{j:.0})！现价 {price:.2} (今日 {change_pct:+.2}%)")
                } else {
                    format!("{name} 📉 {p_lbl} KDJ高位死叉(K:{k:.0} D:{d:.0} J:{j:.0})！现价 {price:.2} (今日 {change_pct:+.2}%)")
                }
            }
        }
    }
}
