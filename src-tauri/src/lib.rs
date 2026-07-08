mod database;

use keyring::Entry;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{LazyLock, Mutex};
use tauri::{Manager, WebviewWindow};
use tauri_plugin_fs::FsExt;
use tauri_plugin_log::{Target, TargetKind};
use tokio::task::AbortHandle;

use database::{
    adapter_for, init_sql_drivers, invalidate_connection_pool, safe_connection_metadata,
    CommandError, ConnectionConfig, ConnectionTestResult, QueryExecutionResult, QueryParameters,
    SchemaNode,
};

static RUNNING_QUERIES: LazyLock<Mutex<HashMap<String, AbortHandle>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));
const SECRET_VARIABLE_SERVICE: &str = "DBadger Stored Variables";
const PROJECT_VARIABLES_FILE_NAME: &str = ".dbadgervars";
const PROJECT_SNIPPETS_FILE_NAME: &str = ".dbadgersnippets";

#[tauri::command]
async fn test_connection(
    connection: ConnectionConfig,
) -> Result<ConnectionTestResult, CommandError> {
    let metadata = safe_connection_metadata(&connection);
    log::info!("test_connection start: {metadata:?}");
    let adapter = adapter_for(connection);
    let result = adapter
        .test_connection()
        .await
        .map(|message| ConnectionTestResult {
            success: true,
            message,
        })
        .map_err(|error| CommandError::new("connection", error));

    match &result {
        Ok(_) => log::info!("test_connection success: {metadata:?}"),
        Err(error) => log::warn!("test_connection failed: {metadata:?}; code={}", error.code),
    }

    result
}

#[tauri::command]
async fn fetch_schema(
    connection: ConnectionConfig,
    node: Option<SchemaNode>,
) -> Result<Vec<SchemaNode>, CommandError> {
    let metadata = safe_connection_metadata(&connection);
    let node_id = node.as_ref().map(|entry| entry.id.clone());
    let node_kind = node.as_ref().map(|entry| format!("{:?}", entry.kind));
    log::info!(
        "fetch_schema start: {metadata:?}; node_id={:?}; node_kind={:?}",
        node_id.as_deref(),
        node_kind
    );
    let adapter = adapter_for(connection);
    let result = adapter
        .fetch_schema(node)
        .await
        .map_err(|error| CommandError::new("schema", error));

    match &result {
        Ok(nodes) => log::info!(
            "fetch_schema success: {metadata:?}; node_id={:?}; node_kind={:?}; node_count={}",
            node_id.as_deref(),
            node_kind,
            nodes.len()
        ),
        Err(error) => log::warn!(
            "fetch_schema failed: {metadata:?}; node_id={:?}; node_kind={:?}; code={}",
            node_id.as_deref(),
            node_kind,
            error.code
        ),
    }

    result
}

#[tauri::command]
async fn execute_query(
    connection: ConnectionConfig,
    query: String,
    row_limit: Option<usize>,
    tab_id: String,
    parameters: Option<QueryParameters>,
) -> Result<QueryExecutionResult, CommandError> {
    let metadata = safe_connection_metadata(&connection);
    let query_length = query.len();
    let parameters = parameters.unwrap_or_default();
    let parameter_count = parameters.count();
    log::info!(
        "execute_query start: {metadata:?}; tab_id={tab_id}; query_length={query_length}; row_limit={row_limit:?}; parameter_count={parameter_count}"
    );
    let adapter = adapter_for(connection);

    let handle = tokio::spawn(async move {
        adapter
            .execute_query(&query, row_limit, &parameters)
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

    match &result {
        Ok(execution) => log::info!(
            "execute_query success: {metadata:?}; tab_id={tab_id}; result_set_count={}; execution_time_ms={}",
            execution.result_sets.len(),
            execution.execution_time_ms
        ),
        Err(error) => log::warn!(
            "execute_query failed: {metadata:?}; tab_id={tab_id}; code={}",
            error.code
        ),
    }

    result
}

#[tauri::command]
fn cancel_query(tab_id: String) {
    log::info!("cancel_query requested: tab_id={tab_id}");
    if let Some(handle) = RUNNING_QUERIES
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(&tab_id)
    {
        handle.abort();
        log::info!("cancel_query aborted running query: tab_id={tab_id}");
    } else {
        log::info!("cancel_query no running query: tab_id={tab_id}");
    }
}

#[tauri::command]
fn clear_connection_pool(connection_id: String) {
    log::info!("clear_connection_pool: connection_id={connection_id}");
    invalidate_connection_pool(&connection_id);
}

#[tauri::command]
fn set_secret_variable(r#ref: String, serialized_value: String) -> Result<(), CommandError> {
    log::info!("set_secret_variable start");
    let entry = secret_variable_entry(&r#ref)?;
    let result = entry
        .set_password(&serialized_value)
        .map_err(|error| CommandError::new("keychain", anyhow::anyhow!("{error}")));

    match &result {
        Ok(()) => log::info!("set_secret_variable success"),
        Err(error) => log::warn!("set_secret_variable failed: code={}", error.code),
    }

    result
}

#[tauri::command]
fn get_secret_variable(r#ref: String) -> Result<String, CommandError> {
    log::info!("get_secret_variable start");
    let entry = secret_variable_entry(&r#ref)?;
    let result = entry
        .get_password()
        .map_err(|error| CommandError::new("keychain", anyhow::anyhow!("{error}")));

    match &result {
        Ok(_) => log::info!("get_secret_variable success"),
        Err(error) => log::warn!("get_secret_variable failed: code={}", error.code),
    }

    result
}

#[tauri::command]
fn delete_secret_variable(r#ref: String) -> Result<(), CommandError> {
    log::info!("delete_secret_variable start");
    let entry = secret_variable_entry(&r#ref)?;
    let result = entry
        .delete_credential()
        .map_err(|error| CommandError::new("keychain", anyhow::anyhow!("{error}")));

    match &result {
        Ok(()) => log::info!("delete_secret_variable success"),
        Err(error) => log::warn!("delete_secret_variable failed: code={}", error.code),
    }

    result
}

fn secret_variable_entry(r#ref: &str) -> Result<Entry, CommandError> {
    if r#ref.is_empty() || r#ref.len() > 256 {
        return Err(CommandError {
            code: "keychain".to_string(),
            message: "Invalid secret reference.".to_string(),
        });
    }

    Entry::new(SECRET_VARIABLE_SERVICE, r#ref)
        .map_err(|error| CommandError::new("keychain", anyhow::anyhow!("{error}")))
}

#[tauri::command]
fn allow_project_metadata_files(
    app: tauri::AppHandle,
    project_root_path: String,
) -> Result<(), CommandError> {
    log::info!("allow_project_metadata_files start: project_path={project_root_path}");

    if project_root_path.trim().is_empty() {
        let error = CommandError {
            code: "project_metadata_scope".to_string(),
            message: "Project path is required.".to_string(),
        };
        log::warn!(
            "allow_project_metadata_files failed: project_path={project_root_path}; code={}",
            error.code
        );
        return Err(error);
    }

    let scope = app.fs_scope();
    for path in project_metadata_file_paths(&project_root_path) {
        scope.allow_file(&path).map_err(|error| {
            CommandError::new(
                "project_metadata_scope",
                anyhow::anyhow!(
                    "Could not allow project metadata file {}: {error}",
                    path.display()
                ),
            )
        })?;
    }

    log::info!("allow_project_metadata_files success: project_path={project_root_path}");
    Ok(())
}

fn project_metadata_file_paths(project_root_path: impl AsRef<Path>) -> [PathBuf; 2] {
    let project_root_path = project_root_path.as_ref();
    [
        project_root_path.join(PROJECT_VARIABLES_FILE_NAME),
        project_root_path.join(PROJECT_SNIPPETS_FILE_NAME),
    ]
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
// Startup cannot return a `Result` through Tauri's generated entry point; a
// startup failure should terminate loudly instead of leaving a partial app.
#[allow(clippy::expect_used)]
pub fn run() {
    init_sql_drivers();
    log::info!("dbadger backend starting");

    tauri::Builder::default()
        .setup(|app| {
            #[cfg(target_os = "linux")]
            if let Some(main_window) = app.get_webview_window("main") {
                disable_linux_webkit_hardware_acceleration(&main_window)?;
            }

            Ok(())
        })
        .plugin(
            tauri_plugin_log::Builder::default()
                .targets([
                    Target::new(TargetKind::Stdout),
                    Target::new(TargetKind::LogDir { file_name: None }),
                    Target::new(TargetKind::Webview),
                ])
                .level(log::LevelFilter::Info)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_persisted_scope::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            test_connection,
            fetch_schema,
            execute_query,
            cancel_query,
            clear_connection_pool,
            set_secret_variable,
            get_secret_variable,
            delete_secret_variable,
            allow_project_metadata_files
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(target_os = "linux")]
fn disable_linux_webkit_hardware_acceleration(webview_window: &WebviewWindow) -> tauri::Result<()> {
    webview_window.with_webview(|webview| {
        use webkit2gtk::{HardwareAccelerationPolicy, SettingsExt, WebViewExt};

        if let Some(settings) = webview.inner().settings() {
            settings.set_hardware_acceleration_policy(HardwareAccelerationPolicy::Never);
        }
    })
}

#[cfg(test)]
mod tests {
    use std::path::{Path, PathBuf};

    use super::{
        project_metadata_file_paths, PROJECT_SNIPPETS_FILE_NAME, PROJECT_VARIABLES_FILE_NAME,
    };

    #[test]
    fn project_metadata_file_paths_targets_only_project_dotfiles() {
        let root = Path::new("/tmp/dbadger-project");

        assert_eq!(
            project_metadata_file_paths(root),
            [
                PathBuf::from("/tmp/dbadger-project").join(PROJECT_VARIABLES_FILE_NAME),
                PathBuf::from("/tmp/dbadger-project").join(PROJECT_SNIPPETS_FILE_NAME),
            ]
        );
    }
}
