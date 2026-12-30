use std::time::Duration;
use serde::{Deserialize, Serialize};

/// Default anti-spam cooldown duration (5 minutes) for notifications on the same security & event.
pub const DEFAULT_COOLDOWN: Duration = Duration::from_secs(300);

/// Which side of a threshold a value is on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Band {
    Below,
    /// Within the band — the armed/neutral state.
    In,
    Above,
}

/// Classify `pct` against a symmetric threshold band `[-threshold, +threshold]`.
pub fn band_of(pct: f64, threshold: f64) -> Band {
    if pct > threshold {
        Band::Above
    } else if pct < -threshold {
        Band::Below
    } else {
        Band::In
    }
}

/// Calculate the hysteresis margin (Schmitt trigger buffer) for a threshold.
///
/// For threshold = 3.0%, this gives 0.45%.
/// A stock must pull back below 2.55% before re-arming to `Band::In`.
pub fn hysteresis_margin(threshold: f64) -> f64 {
    let raw = threshold.abs() * 0.15;
    raw.max(0.3).min(threshold.abs() * 0.5)
}

/// Calculate the next band given the previous band and current percentage,
/// applying hysteresis so prices hovering near the boundary do not oscillate.
pub fn next_band(prev: Band, pct: f64, threshold: f64) -> Band {
    let h = hysteresis_margin(threshold);
    match prev {
        Band::In => {
            if pct > threshold {
                Band::Above
            } else if pct < -threshold {
                Band::Below
            } else {
                Band::In
            }
        }
        Band::Above => {
            if pct < -threshold {
                Band::Below
            } else if pct < threshold - h {
                Band::In
            } else {
                Band::Above
            }
        }
        Band::Below => {
            if pct > threshold {
                Band::Above
            } else if pct > -threshold + h {
                Band::In
            } else {
                Band::Below
            }
        }
    }
}

/// Which way a price line should fire.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LineDirection {
    /// Fire when price rises above the line.
    Above,
    /// Fire when price falls below the line.
    Below,
}

/// A user-drawn horizontal level on the intraday chart.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PriceLine {
    pub price: f64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    pub direction: LineDirection,
}

/// Per-security thresholds to evaluate.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchSpec {
    pub code: String,
    /// Absolute percent threshold, e.g. `3.0` for ±3%. `None` disables the alert.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub alert_pct: Option<f64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub price_lines: Vec<PriceLine>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum LimitBoardKind {
    /// 触及/逼近涨停 (盘口接近涨停但尚未封死)
    NearLimitUp,
    /// 封死涨停 (卖一吃空，买一封单)
    SealedLimitUp { seal_hands: f64 },
    /// 涨停封单松动 (买一封单较峰值骤降 >= 60%，炸板前兆)
    SealLoosening { peak_hands: f64, current_hands: f64, drop_pct: f64 },
    /// 涨停炸板 (曾封死涨停，后被大单砸开)
    BrokenLimitUp,
    /// 触及/逼近跌停
    NearLimitDown,
    /// 封死跌停 (买一吃空，卖一封单)
    SealedLimitDown { seal_hands: f64 },
    /// 跌停撬板 (曾封死跌停，后被大资金撬开反弹)
    BrokenLimitDown,
}

/// Semantic tone of an index milestone crossing, derived from day change, volume, and trend.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum MilestoneTone {
    /// 红盘 + 放量 + 走势非承压：强势突破
    StrongBreakout,
    /// 红盘 + 平量/缩量：突破
    #[default]
    Breakout,
    /// 绿盘 + 放量：放量收复
    VolumeReclaim,
    /// 绿盘 + 放量：放量跌破
    VolumeBreakdown,
    /// 绿盘 + 平量/缩量：跌破
    Breakdown,
    /// 红盘冲高回落：回落失守
    PullbackLoss,
}

/// Something that just crossed a threshold or triggered an anomaly.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum CrossingEvent {
    /// `change_pct` left the neutral band.
    #[serde(rename_all = "camelCase")]
    AlertPct {
        code: String,
        pct: f64,
        side: Band,
        threshold: f64,
        #[serde(default)]
        is_pullback: bool,
        #[serde(default)]
        tier: u8,
        #[serde(default)]
        price: f64,
    },
    /// Price crossed a user price line in the line's firing direction.
    #[serde(rename_all = "camelCase")]
    PriceLine {
        code: String,
        line: PriceLine,
        price: f64,
        #[serde(default)]
        change_pct: f64,
    },
    /// 急速拉升或急速跳水
    #[serde(rename_all = "camelCase")]
    RapidChange {
        code: String,
        pct_delta: f64,
        is_surge: bool,
        price: f64,
        #[serde(default)]
        change_pct: f64,
    },
    /// 突破日内新高或跌破日内新低
    #[serde(rename_all = "camelCase")]
    IntradayExtreme { code: String, is_new_high: bool, price: f64, change_pct: f64 },
    /// 盘口短时间异动放量
    #[serde(rename_all = "camelCase")]
    VolumeBurst {
        code: String,
        volume_hands: f64,
        is_surge: bool,
        delta_pct: f64,
        change_pct: f64,
        multiple: f64,
        price: f64,
    },
    /// 接近涨跌停或涨停炸板
    #[serde(rename_all = "camelCase")]
    LimitBoard { code: String, board_kind: LimitBoardKind, price: f64, change_pct: f64 },
    /// 指数心理整数关口突破或跌破
    #[serde(rename_all = "camelCase")]
    IndexMilestone {
        code: String,
        milestone: f64,
        is_breakout: bool,
        price: f64,
        change_pct: f64,
        #[serde(default)]
        tone: MilestoneTone,
    },
    /// 1分钟分时 MACD 低位金叉或高位死叉
    #[serde(rename_all = "camelCase")]
    IntradayMacdCross {
        code: String,
        is_golden: bool,
        price: f64,
        change_pct: f64,
        bias_pct: f64,
        pullback_pct: f64,
        #[serde(default)]
        index_resonant: bool,
    },
    /// 多周期 KDJ 低位金叉或高位死叉
    #[serde(rename_all = "camelCase")]
    KdjCross {
        code: String,
        period: String,
        is_golden: bool,
        k: f64,
        d: f64,
        j: f64,
        price: f64,
        change_pct: f64,
    },
}

impl CrossingEvent {
    pub fn code(&self) -> &str {
        match self {
            CrossingEvent::AlertPct { code, .. } => code,
            CrossingEvent::PriceLine { code, .. } => code,
            CrossingEvent::RapidChange { code, .. } => code,
            CrossingEvent::IntradayExtreme { code, .. } => code,
            CrossingEvent::VolumeBurst { code, .. } => code,
            CrossingEvent::LimitBoard { code, .. } => code,
            CrossingEvent::IndexMilestone { code, .. } => code,
            CrossingEvent::IntradayMacdCross { code, .. } => code,
            CrossingEvent::KdjCross { code, .. } => code,
        }
    }

    /// Extract the associated price if available.
    pub fn price(&self) -> Option<f64> {
        match self {
            CrossingEvent::RapidChange { price, .. } => Some(*price),
            CrossingEvent::IntradayExtreme { price, .. } => Some(*price),
            CrossingEvent::VolumeBurst { price, .. } => Some(*price),
            CrossingEvent::LimitBoard { price, .. } => Some(*price),
            CrossingEvent::PriceLine { price, .. } => Some(*price),
            CrossingEvent::IndexMilestone { price, .. } => Some(*price),
            CrossingEvent::IntradayMacdCross { price, .. } => Some(*price),
            CrossingEvent::KdjCross { price, .. } => Some(*price),
            CrossingEvent::AlertPct { price, .. } => (*price > 0.0).then_some(*price),
        }
    }
}
