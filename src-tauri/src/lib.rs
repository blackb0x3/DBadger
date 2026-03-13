mod database;

use database::{
    adapter_for, init_sql_drivers, ConnectionConfig, ConnectionTestResult, QueryExecutionResult,
    SchemaNode,
};

#[tauri::command]
async fn test_connection(connection: ConnectionConfig) -> Result<ConnectionTestResult, String> {
    let adapter = adapter_for(connection);
    adapter
        .test_connection()
        .await
        .map(|message| ConnectionTestResult {
            success: true,
            message,
        })
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn fetch_schema(
    connection: ConnectionConfig,
    node: Option<SchemaNode>,
) -> Result<Vec<SchemaNode>, String> {
    let adapter = adapter_for(connection);
    adapter
        .fetch_schema(node)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn execute_query(
    connection: ConnectionConfig,
    query: String,
) -> Result<QueryExecutionResult, String> {
    let adapter = adapter_for(connection);
    adapter
        .execute_query(&query)
        .await
        .map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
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
            execute_query
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
