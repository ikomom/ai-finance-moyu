//! SQLite-backed loading and saving of the simulated portfolio ledger.

use std::path::PathBuf;
use tauri::AppHandle;

use super::types::PortfolioData;

pub fn portfolio_dir(app: &AppHandle) -> Result<PathBuf, String> {
    crate::config::config_dir(app)
}

pub fn portfolio_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(portfolio_dir(app)?.join("portfolio.json"))
}

/// Load portfolio ledger from SQLite, falling back to defaults on error.
pub fn load(app: &AppHandle) -> PortfolioData {
    match crate::db::with_conn(app, |conn| crate::db::portfolio_repo::load_portfolio(conn)) {
        Ok(data) => data,
        Err(e) => {
            log::error!(target: "SYSTEM", "从 SQLite 读取模拟账本失败: {e}");
            PortfolioData::default()
        }
    }
}

/// Atomically persist portfolio ledger to SQLite.
pub fn save(app: &AppHandle, data: &PortfolioData) -> Result<(), String> {
    crate::db::with_conn(app, |conn| crate::db::portfolio_repo::save_portfolio(conn, data))
}
