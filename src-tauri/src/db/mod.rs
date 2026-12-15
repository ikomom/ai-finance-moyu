//! Layered SQLite storage engine (`moyu.db` with WAL mode).
//!
//! Stores historical intraday trends, swing radar logs, and simulated portfolio
//! ledgers in a single WAL-enabled SQLite database under `config_dir(app)`.

pub mod backup;
pub mod history_repo;
pub mod migrate;
pub mod portfolio_repo;
pub mod schema;
pub mod swing_repo;

#[cfg(test)]
mod tests;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use rusqlite::Connection;
use tauri::AppHandle;

struct DbHandle {
    path: PathBuf,
    conn: Connection,
}

static DB_HANDLE: OnceLock<Mutex<Option<DbHandle>>> = OnceLock::new();

fn db_mutex() -> &'static Mutex<Option<DbHandle>> {
    DB_HANDLE.get_or_init(|| Mutex::new(None))
}

pub fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(crate::config::config_dir(app)?.join("moyu.db"))
}

fn isolate_corrupt_db(path: &Path) {
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let Some(parent) = path.parent() else { return };
    for suffix in ["", "-wal", "-shm"] {
        let src = if suffix.is_empty() {
            path.to_path_buf()
        } else {
            PathBuf::from(format!("{}{}", path.to_string_lossy(), suffix))
        };
        if src.exists() {
            let dst = parent.join(format!("moyu.corrupted.{stamp}.db{suffix}"));
            let _ = fs::rename(&src, dst);
        }
    }
}

fn configure_connection(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "PRAGMA journal_mode=WAL;
         PRAGMA synchronous=NORMAL;
         PRAGMA foreign_keys=ON;
         PRAGMA busy_timeout=5000;",
    )
    .map_err(|e| format!("配置 SQLite PRAGMA 失败: {e}"))?;

    let check: String = conn
        .query_row("PRAGMA quick_check;", [], |r| r.get(0))
        .map_err(|e| format!("SQLite 完整性检查失败: {e}"))?;
    if !check.eq_ignore_ascii_case("ok") {
        return Err(format!("SQLite 完整性异常: {check}"));
    }
    Ok(())
}

/// Open (or self-heal if corrupted) a WAL SQLite connection and initialize schema.
pub fn open_connection(path: &Path) -> Result<Connection, String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建数据库目录失败: {e}"))?;
    }

    let first_attempt = Connection::open(path)
        .map_err(|e| format!("打开数据库失败: {e}"))
        .and_then(|c| {
            configure_connection(&c)?;
            schema::init_schema(&c)?;
            Ok(c)
        });

    match first_attempt {
        Ok(conn) => Ok(conn),
        Err(err) => {
            log::error!(
                target: "SYSTEM",
                "检测到数据库损坏或异常({err})，已隔离损坏文件并重建干净数据库"
            );
            isolate_corrupt_db(path);
            let fresh = Connection::open(path).map_err(|e| format!("重建数据库失败: {e}"))?;
            configure_connection(&fresh)?;
            schema::init_schema(&fresh)?;
            Ok(fresh)
        }
    }
}

/// Initialize the database on startup, run lossless legacy JSON migrations, and
/// create at most one daily rolling backup.
pub fn init(app: &AppHandle) -> Result<(), String> {
    let data_dir = crate::config::config_dir(app)?;
    let default_dir = crate::config::default_config_dir(app).unwrap_or_else(|_| data_dir.clone());
    let path = data_dir.join("moyu.db");

    let mut conn = open_connection(&path)?;
    migrate::run_legacy_migrations(&mut conn, &data_dir, &default_dir);

    if let Err(e) = backup::maybe_daily_backup(&conn, &data_dir.join("backups")) {
        log::warn!(target: "SYSTEM", "启动每日数据库自动备份跳过: {e}");
    }

    let mut guard = db_mutex().lock().unwrap_or_else(|e| e.into_inner());
    *guard = Some(DbHandle { path, conn });
    Ok(())
}

/// Execute a closure against the active SQLite connection (lazily opening if needed).
pub fn with_conn<T, F>(app: &AppHandle, f: F) -> Result<T, String>
where
    F: FnOnce(&mut Connection) -> Result<T, String>,
{
    let target_path = db_path(app)?;
    let mut guard = db_mutex().lock().unwrap_or_else(|e| e.into_inner());

    let needs_open = match guard.as_ref() {
        Some(h) => h.path != target_path,
        None => true,
    };
    if needs_open {
        let conn = open_connection(&target_path)?;
        *guard = Some(DbHandle {
            path: target_path,
            conn,
        });
    }

    let handle = guard
        .as_mut()
        .ok_or_else(|| "数据库句柄未就绪".to_string())?;
    f(&mut handle.conn)
}

/// Hold the DB mutex across the entire directory migration: checkpoint WAL,
/// close the active connection, run `f`, and reopen at the active `db_path`.
pub fn with_migration_lock<T, F>(app: &AppHandle, f: F) -> Result<T, String>
where
    F: FnOnce() -> Result<T, String>,
{
    let mut guard = db_mutex().lock().unwrap_or_else(|e| e.into_inner());
    if let Some(handle) = guard.as_mut() {
        handle
            .conn
            .execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")
            .map_err(|e| format!("数据库迁移前落盘失败: {e}"))?;
    }
    *guard = None;

    let res = f();

    if let Ok(target_path) = db_path(app) {
        if let Ok(conn) = open_connection(&target_path) {
            *guard = Some(DbHandle {
                path: target_path,
                conn,
            });
        }
    }
    res
}
