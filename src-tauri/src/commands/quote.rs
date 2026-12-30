//! Quote querying, search, trend targets, and KLine retrieval IPC commands.

use tauri::{AppHandle, Manager};

use crate::market;
use crate::poller;
use crate::quote;
use crate::search;
use crate::state::AppState;

#[tauri::command]
pub async fn refresh_now(app: AppHandle) -> Result<(), String> {
    poller::poll_once(&app).await
}

#[tauri::command]
pub async fn search_securities(
    state: tauri::State<'_, AppState>,
    query: String,
) -> Result<Vec<search::SearchResult>, String> {
    state.search.search(&query).await
}

#[tauri::command]
pub async fn set_trend_targets(app: AppHandle, targets: Vec<String>) -> Result<(), String> {
    let state = app.state::<AppState>();
    let changed = {
        let mut guard = state.active_trend_targets.lock().unwrap_or_else(|e| e.into_inner());
        let changed = guard.as_ref() != Some(&targets);
        *guard = Some(targets.clone());
        changed && !targets.is_empty()
    };

    if changed {
        // Trigger a background poll to fetch the freshest real-time ticks
        tauri::async_runtime::spawn(async move {
            let _ = poller::poll_trends(&app).await;
        });
    }

    Ok(())
}

#[tauri::command]
pub async fn get_kline(
    app: AppHandle,
    code: String,
    period: Option<String>,
) -> Result<quote::KLineData, String> {
    let state = app.state::<AppState>();
    let norm_code = market::normalize_code(&code)?;
    state.fetcher.fetch_kline(&norm_code, period.as_deref()).await.map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_global_kline(
    app: AppHandle,
    code: String,
    period: Option<String>,
) -> Result<quote::KLineData, String> {
    let state = app.state::<AppState>();
    state
        .fetcher
        .fetch_global_kline(&code, period.as_deref())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn get_global_trend(app: AppHandle, code: String) -> Result<quote::Trend, String> {
    let state = app.state::<AppState>();
    state.fetcher.fetch_global_trend(&code).await.map_err(|e| e.to_string())
}

/// Intraday series for one A-share code, fetched on demand.
///
/// Serves the dragon-tiger drill-down, where the target is usually *not* in the
/// watchlist and therefore has no polled quote or cached trend behind it.
#[tauri::command]
pub async fn get_stock_trend(app: AppHandle, code: String) -> Result<quote::Trend, String> {
    let state = app.state::<AppState>();
    let norm_code = market::normalize_code(&code)?;

    // 两次加锁各自独立取值，不嵌套，避免与 poller 的锁序相冲。
    let source = state.config.lock().unwrap_or_else(|e| e.into_inner()).data_source;
    let cached = state
        .quotes
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(&norm_code)
        .map(|q| (q.pre_close, q.date.clone()));

    let today_str = market::beijing_now().format("%Y%m%d").to_string();
    let cached_fresh = cached.filter(|(p, d)| *p > 0.0 && (d == &today_str || market::session_at(market::beijing_now()) == market::Session::Closed));

    // 不在自选里的标的没有被轮询，缺昨收或缓存过旧时单独补一次最新报价。
    let (pre_close, quote_date) = match cached_fresh {
        Some((p, d)) => (p, d),
        None => state
            .fetcher
            .fetch_quotes(source, std::slice::from_ref(&norm_code))
            .await
            .ok()
            .and_then(|qs| qs.into_iter().find(|q| q.code == norm_code))
            .map(|q| (q.pre_close, q.date))
            .unwrap_or((0.0, String::new())),
    };

    let mut trend = state
        .fetcher
        .fetch_trend_for_quote(source, &norm_code, pre_close, &quote_date)
        .await
        .map_err(|e| e.to_string())?;
    quote::sanitize_trend_for_quote(&mut trend, &quote_date, pre_close, market::beijing_now());
    Ok(trend)
}

#[tauri::command]
pub async fn get_multi_day_trend(app: AppHandle, code: String) -> Result<quote::MultiDayTrend, String> {
    let state = app.state::<AppState>();
    let norm_code = market::normalize_code(&code)?;
    let result = state
        .fetcher
        .fetch_multi_day_trend(&norm_code)
        .await
        .map_err(|e| e.to_string())?;

    crate::history_trend::archive_days(&app, &norm_code, &result.days);
    Ok(result)
}

const MAX_PREVIEW_CODES: usize = 12;

fn normalize_preview_codes(codes: Vec<String>) -> Vec<String> {
    let mut normalized = Vec::new();
    for raw in codes {
        if let Ok(code) = market::normalize_code(&raw) {
            if !normalized.contains(&code) {
                normalized.push(code);
                if normalized.len() >= MAX_PREVIEW_CODES {
                    break;
                }
            }
        }
    }
    normalized
}

/// Sync temporary preview tab codes from Mini layout and immediately fetch
/// quotes & intraday trends for newly added codes so preview renders live.
#[tauri::command]
pub async fn set_preview_codes(app: AppHandle, codes: Vec<String>) -> Result<(), String> {
    let normalized = normalize_preview_codes(codes);
    let (source, trend_engine_enabled, to_fetch_quotes, to_fetch_trends) = {
        let state = app.state::<AppState>();
        let (source, trend_engine_enabled) = {
            let cfg = state.config.lock().unwrap_or_else(|e| e.into_inner());
            (cfg.data_source, cfg.trend_engine)
        };
        {
            let mut guard = state.preview_codes.lock().unwrap_or_else(|e| e.into_inner());
            *guard = normalized.clone();
        }
        let now = market::beijing_now();
        let today_str = now.format("%Y%m%d").to_string();
        let is_closed = market::session_at(now) == market::Session::Closed;
        let quotes_guard = state.quotes.lock().unwrap_or_else(|e| e.into_inner());
        let trends_guard = state.trends.lock().unwrap_or_else(|e| e.into_inner());

        let missing_quotes: Vec<String> = normalized
            .iter()
            .filter(|c| {
                !quotes_guard
                    .get(*c)
                    .is_some_and(|q| q.price > 0.0 && (q.date == today_str || is_closed))
            })
            .cloned()
            .collect();
        let missing_trends: Vec<String> = normalized
            .iter()
            .filter(|c| trends_guard.get(*c).is_none_or(|t| t.points.is_empty()))
            .cloned()
            .collect();
        (source, trend_engine_enabled, missing_quotes, missing_trends)
    };

    if to_fetch_quotes.is_empty() && to_fetch_trends.is_empty() {
        poller::emit_snapshot(&app);
        return Ok(());
    }

    let app_clone = app.clone();
    tauri::async_runtime::spawn(async move {
        let state = app_clone.state::<AppState>();
        if !to_fetch_quotes.is_empty() {
            match state.fetcher.fetch_quotes(source, &to_fetch_quotes).await {
                Ok(fetched) => {
                    let mut store = state.quotes.lock().unwrap_or_else(|e| e.into_inner());
                    for q in fetched {
                        store.insert(q.code.clone(), q);
                    }
                }
                Err(e) => log::warn!(target: "NET", "拉取预览标的报价失败: {e}"),
            }
            poller::update_trend_signals(&state, trend_engine_enabled);
            poller::emit_snapshot(&app_clone);
        }

        // Fetch intraday trend for newly previewed codes (at most 2 per call to stay light).
        for code in to_fetch_trends.into_iter().rev().take(2) {
            let (pre_close, quote_date) = {
                let quotes = state.quotes.lock().unwrap_or_else(|e| e.into_inner());
                quotes
                    .get(&code)
                    .map(|q| (q.pre_close, q.date.clone()))
                    .unwrap_or((0.0, String::new()))
            };
            match state
                .fetcher
                .fetch_trend_for_quote(source, &code, pre_close, &quote_date)
                .await
            {
                Ok(mut trend) => {
                    quote::sanitize_trend_for_quote(
                        &mut trend,
                        &quote_date,
                        pre_close,
                        market::beijing_now(),
                    );
                    state
                        .trends
                        .lock()
                        .unwrap_or_else(|e| e.into_inner())
                        .insert(code, trend);
                }
                Err(e) => log::warn!(target: "NET", "拉取预览标的分时失败 {code}: {e}"),
            }
        }
        poller::update_trend_signals(&state, trend_engine_enabled);
        poller::emit_snapshot(&app_clone);
    });

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_preview_codes_dedups_and_caps() {
        let raw = vec![
            "600519".to_string(),
            "sh600519".to_string(),
            "000001".to_string(),
            "invalid".to_string(),
        ];
        let out = normalize_preview_codes(raw);
        assert_eq!(out, vec!["sh600519".to_string(), "sz000001".to_string()]);
    }

    #[test]
    fn snapshot_keeps_preview_quotes_isolated_from_watchlist_quotes() {
        let mut cfg = crate::config::Config::default();
        let mut watch = crate::config::WatchItem::new("sh600000");
        watch.name = Some("浦发银行".to_string());
        cfg.watchlist = vec![watch];
        let mut cache = crate::config::QuotesCache::default();
        cache.quotes.push(quote::Quote {
            code: "sh600000".to_string(),
            name: "浦发银行".to_string(),
            price: 10.5,
            ..Default::default()
        });
        cache.quotes.push(quote::Quote {
            code: "sh600519".to_string(),
            name: "贵州茅台".to_string(),
            price: 1500.0,
            ..Default::default()
        });

        let state = AppState::new(
            cfg,
            quote::Fetcher::new().unwrap(),
            cache,
            Default::default(),
        );
        *state.preview_codes.lock().unwrap() = vec!["sh600000".to_string(), "sh600519".to_string()];

        let snap = state.snapshot();
        assert_eq!(snap.quotes.len(), 1);
        assert_eq!(snap.quotes[0].code, "sh600000");
        assert_eq!(snap.preview_quotes.len(), 1);
        assert_eq!(snap.preview_quotes[0].code, "sh600519");
        assert_eq!(snap.preview_quotes[0].price, 1500.0);
    }
}
