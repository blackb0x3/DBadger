mod database;

use std::collections::HashMap;
use std::sync::{LazyLock, Mutex};
use tokio::task::AbortHandle;

use database::{
    adapter_for, init_sql_drivers, invalidate_connection_pool, CommandError, ConnectionConfig,
    ConnectionTestResult, QueryExecutionResult, SchemaNode,
};

static RUNNING_QUERIES: LazyLock<Mutex<HashMap<String, AbortHandle>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

#[tauri::command]
async fn test_connection(
    connection: ConnectionConfig,
) -> Result<ConnectionTestResult, CommandError> {
    let adapter = adapter_for(connection);
    adapter
        .test_connection()
        .await
        .map(|message| ConnectionTestResult {
            success: true,
            message,
        })
        .map_err(|error| CommandError::new("connection", error))
}

#[tauri::command]
async fn fetch_schema(
    connection: ConnectionConfig,
    node: Option<SchemaNode>,
) -> Result<Vec<SchemaNode>, CommandError> {
    let adapter = adapter_for(connection);
    adapter
        .fetch_schema(node)
        .await
        .map_err(|error| CommandError::new("schema", error))
}

#[tauri::command]
async fn execute_query(
    connection: ConnectionConfig,
    query: String,
    row_limit: Option<usize>,
    tab_id: String,
) -> Result<QueryExecutionResult, CommandError> {
    let adapter = adapter_for(connection);

    let handle = tokio::spawn(async move {
        adapter
            .execute_query(&query, row_limit)
            .await
            .map_err(|error| CommandError::new("query", error))
    });

    RUNNING_QUERIES
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(tab_id.clone(), handle.abort_handle());

    let result = match handle.await {
        Ok(inner) => inner,
        Err(join_error) if join_error.is_cancelled() => Err(CommandError::cancelled()),
        Err(join_error) => Err(CommandError::new("query", anyhow::anyhow!("{join_error}"))),
    };

    RUNNING_QUERIES
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(&tab_id);

    result
}

#[tauri::command]
fn cancel_query(tab_id: String) {
    if let Some(handle) = RUNNING_QUERIES
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(&tab_id)
    {
        handle.abort();
    }
}

#[tauri::command]
fn clear_connection_pool(connection_id: String) {
    invalidate_connection_pool(&connection_id);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
// Startup cannot return a `Result` through Tauri's generated entry point; a
// startup failure should terminate loudly instead of leaving a partial app.
#[allow(clippy::expect_used)]
pub fn run() {
    init_sql_drivers();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            test_connection,
            fetch_schema,
            execute_query,
            cancel_query,
            clear_connection_pool
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
