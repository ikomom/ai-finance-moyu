//! Background multi-period KDJ(9, 3, 3) low golden cross / high death cross poller.
//!
//! Runs across all layouts during continuous trading sessions only (silenced
//! during call auctions `09:15-09:29` and closed hours per AGENTS.md §3).

use std::time::Instant;

use tauri::{AppHandle, Emitter, Manager};

use crate::crossing::kdj_cross::sanitize_kdj_periods;
use crate::state::AppState;

use super::status::spawn_system_notification;
use super::AlertNotification;

/// Poll configured K-line periods for watchlist stocks and emit KDJ cross alerts.
pub(super) async fn poll_kdj_alerts(app: &AppHandle) {
    if !crate::market::session_at(crate::market::beijing_now()).is_continuous_trading() {
        return;
    }

    let (codes, anomaly_cfg, notify_desktop, quotes, fetcher) = {
        let state = app.state::<AppState>();
        let (codes, anomaly_cfg, notify_desktop) = {
            let cfg = state.config.lock().unwrap_or_else(|e| e.into_inner());
            (cfg.codes(), cfg.anomaly_alerts.clone(), cfg.notifications)
        };
        let quotes = state.quotes.lock().unwrap_or_else(|e| e.into_inner()).clone();
        (codes, anomaly_cfg, notify_desktop, quotes, state.fetcher.clone())
    };

    if !anomaly_cfg.kdj_cross {
        return;
    }
    let periods = sanitize_kdj_periods(&anomaly_cfg.kdj_periods);
    if periods.is_empty() {
        return;
    }

    let targets: Vec<String> = codes
        .into_iter()
        .filter(|c| !crate::market::is_index(c))
        .filter(|c| quotes.get(c).is_some_and(|q| q.price > 0.0))
        .collect();
    if targets.is_empty() {
        return;
    }

    let now = Instant::now();
    let mut fired = Vec::new();

    for code in &targets {
        let Some(quote) = quotes.get(code) else { continue };
        for period in &periods {
            // Re-check session boundary in case a long watchlist crosses into lunch/close.
            if !crate::market::session_at(crate::market::beijing_now()).is_continuous_trading() {
                break;
            }
            let Ok(kline) = fetcher.fetch_kline(code, Some(period.as_str())).await else {
                continue;
            };
            let state = app.state::<AppState>();
            let mut tracker = state.tracker.lock().unwrap_or_else(|e| e.into_inner());
            if let Some(ev) = tracker.update_kdj_cross(quote, period, &kline.bars, &anomaly_cfg) {
                let msg = ev.message(&quote.name);
                let desktop_ok = notify_desktop && tracker.allow_desktop_notification(code, now);
                fired.push((
                    AlertNotification {
                        code: code.clone(),
                        name: quote.name.clone(),
                        message: msg,
                    },
                    desktop_ok,
                ));
            }
        }
    }

    for (notif, desktop_ok) in fired {
        log::info!(target: "ALERT", "{}", notif.message);
        let _ = app.emit("alert", &notif);
        if desktop_ok {
            spawn_system_notification(app, &notif);
        }
    }
}
