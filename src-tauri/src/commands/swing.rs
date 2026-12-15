//! IPC commands for Swing & Intraday-T Radar reports and broker initialization.

use tauri::{AppHandle, State};

use crate::state::AppState;
use crate::swing_engine::auto_trader::{
    build_swing_report, ensure_auto_swing_broker, load_logs,
};
use crate::swing_engine::SwingReportSummary;

#[tauri::command]
pub fn ensure_swing_broker(app: AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    let mut pf = state.portfolio.lock().unwrap_or_else(|e| e.into_inner());
    let created = ensure_auto_swing_broker(&mut pf);
    if created {
        let copy = pf.clone();
        drop(pf);
        let _ = crate::portfolio::storage::save(&app, &copy);
    }
    Ok(created)
}

#[tauri::command]
pub fn get_swing_report(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<SwingReportSummary, String> {
    let pf = state.portfolio.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let quotes = state.quotes.lock().unwrap_or_else(|e| e.into_inner()).clone();
    let mut rt = state.swing_runtime.lock().unwrap_or_else(|e| e.into_inner());
    if rt.logs.is_empty() {
        rt.logs = load_logs(&app);
    }
    let logs = rt.logs.clone();
    drop(rt);
    Ok(build_swing_report(&pf, &quotes, &logs))
}
