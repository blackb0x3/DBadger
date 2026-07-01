use std::{
    collections::HashMap,
    sync::{Arc, LazyLock, Mutex},
    time::Instant,
};

use anyhow::{anyhow, Context, Result};
use async_trait::async_trait;
use azure_core::credentials::{Secret, TokenCredential};
use azure_identity::{
    ClientSecretCredential, DeveloperToolsCredential, ManagedIdentityCredential,
    ManagedIdentityCredentialOptions, UserAssignedId,
};
use futures::TryStreamExt;
use serde_json::{Map, Value};
use tiberius::{
    error::Error as TiberiusError, AuthMethod, Client as TiberiusClient, ColumnData, ColumnType,
    Config as TiberiusConfig, EncryptionLevel, Query as TiberiusQuery, QueryItem,
};
use tokio::net::TcpStream;
use tokio_util::compat::{Compat, TokioAsyncWriteCompatExt};

/// A pooled Azure SQL client slot. `None` while a caller holds it exclusively.
type AzureSqlClientSlot = Arc<Mutex<Option<AzureSqlClient>>>;

/// Cache of live Azure SQL clients, keyed by connection ID.
///
/// `TiberiusClient` is not `Clone`, so each entry holds an `AzureSqlClientSlot`
/// (`Arc<Mutex<Option<…>>>`). The `Option` is `None` while a query holds the
/// client exclusively; callers that find `None` re-connect and replace it.
static AZURE_SQL_CLIENT_CACHE: LazyLock<Mutex<HashMap<String, AzureSqlClientSlot>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

use super::{
    build_columns, bundle_execution_result, extract_result_labels, query_log_entry, schema_node,
    schema_node_with_meta, table_result_set, AzureSqlAuth, AzureSqlSchemaVisibility,
    DatabaseAdapter, QueryExecutionResult, QueryLogEntry, QueryParameterValue, QueryParameters,
    QueryResultSet, SchemaNode, SchemaNodeKind, SqlResultColumn,
};

type AzureSqlClient = TiberiusClient<Compat<TcpStream>>;
const AZURE_SQL_SCOPE: &str = "https://database.windows.net/.default";

pub(crate) struct AzureSqlAdapter {
    pub(crate) id: String,
    pub(crate) server: String,
    pub(crate) port: u16,
    pub(crate) database: String,
    pub(crate) encrypt: bool,
    pub(crate) trust_server_certificate: bool,
    pub(crate) schema_visibility: AzureSqlSchemaVisibility,
    pub(crate) auth: AzureSqlAuth,
}

#[async_trait]
impl DatabaseAdapter for AzureSqlAdapter {
    async fn test_connection(&self) -> Result<String> {
        let mut client = self.acquire_client().await?;
        let row = client
            .query("SELECT DB_NAME() AS current_database", &[])
            .await?
            .into_row()
            .await?;
        let database_name = row
            .and_then(|row| {
                row.get::<&str, _>("current_database")
                    .map(ToOwned::to_owned)
            })
            .unwrap_or_else(|| self.database.clone());
        self.return_client(client);
        Ok(format!(
            "Connection established successfully to {database_name}."
        ))
    }

    async fn fetch_schema(&self, node: Option<SchemaNode>) -> Result<Vec<SchemaNode>> {
        match node {
            None => {
                let database_name = self.database.clone();
                Ok(vec![schema_node(
                    SchemaNodeKind::Database,
                    &database_name,
                    vec![database_name.clone()],
                    false,
                )])
            }
            Some(node) if node.kind == SchemaNodeKind::Database => {
                let database_name = node
                    .path
                    .first()
                    .context("Missing Azure SQL database node path.")?
                    .clone();
                let mut client = self.acquire_client().await?;
                let rows = client
                    .query(
                        "SELECT name
                         FROM sys.schemas
                         WHERE name NOT IN ('sys', 'INFORMATION_SCHEMA', 'guest')
                         ORDER BY name",
                        &[],
                    )
                    .await?
                    .into_first_result()
                    .await?;
                let schema_names = rows
                    .into_iter()
                    .map(|row| {
                        row.get::<&str, _>("name")
                            .map(ToOwned::to_owned)
                            .context("Failed to decode 'name' column from Azure SQL sys.schemas.")
                    })
                    .collect::<Result<Vec<_>>>()?;
                let visible_schema_names = self.visible_schema_names(schema_names);
                self.return_client(client);

                Ok(visible_schema_names
                    .into_iter()
                    .map(|schema_name| {
                        schema_node(
                            SchemaNodeKind::Schema,
                            &schema_name,
                            vec![database_name.clone(), schema_name.clone()],
                            false,
                        )
                    })
                    .collect())
            }
            Some(node) if node.kind == SchemaNodeKind::Schema => {
                let database_name = node
                    .path
                    .first()
                    .context("Missing Azure SQL database node path.")?
                    .clone();
                let schema_name = node
                    .path
                    .get(1)
                    .context("Missing Azure SQL schema name in path.")?
                    .clone();
                let mut client = self.acquire_client().await?;
                let rows = client
                    .query(
                        "SELECT o.name,
                                CASE
                                    WHEN o.type IN ('V') THEN 'view'
                                    WHEN o.type IN ('P', 'PC') THEN 'procedure'
                                    WHEN o.type IN ('FN', 'IF', 'TF', 'FS', 'FT') THEN 'function'
                                    ELSE 'table'
                                END AS kind
                         FROM sys.objects o
                         INNER JOIN sys.schemas s ON s.schema_id = o.schema_id
                         WHERE s.name = @P1
                           AND o.type IN ('U', 'V', 'P', 'PC', 'FN', 'IF', 'TF', 'FS', 'FT')
                         ORDER BY kind, o.name",
                        &[&schema_name],
                    )
                    .await?
                    .into_first_result()
                    .await?;

                let result = rows
                    .into_iter()
                    .map(|row| {
                        let name = row
                            .get::<&str, _>("name")
                            .context(
                                "Failed to decode 'name' column from Azure SQL schema object list.",
                            )?
                            .to_string();
                        let kind_str = row.get::<&str, _>("kind").context(
                            "Failed to decode 'kind' column from Azure SQL schema object list.",
                        )?;
                        let kind = SchemaNodeKind::from(kind_str);
                        let leaf = !matches!(kind, SchemaNodeKind::Table | SchemaNodeKind::View);
                        Ok(schema_node(
                            kind,
                            &name,
                            vec![database_name.clone(), schema_name.clone(), name.clone()],
                            leaf,
                        ))
                    })
                    .collect::<Result<Vec<_>>>()?;
                self.return_client(client);
                Ok(result)
            }
            Some(node) if matches!(node.kind, SchemaNodeKind::Table | SchemaNodeKind::View) => {
                let database_name = node
                    .path
                    .first()
                    .context("Missing Azure SQL database node path.")?
                    .clone();
                let schema_name = node
                    .path
                    .get(1)
                    .context("Missing Azure SQL schema name in object path.")?
                    .clone();
                let object_name = node
                    .path
                    .get(2)
                    .context("Missing Azure SQL object name in path.")?
                    .clone();
                let mut client = self.acquire_client().await?;
                let rows = client
                    .query(
                        "SELECT c.name,
                                t.name AS data_type,
                                c.is_nullable
                         FROM sys.columns c
                         INNER JOIN sys.objects o ON o.object_id = c.object_id
                         INNER JOIN sys.schemas s ON s.schema_id = o.schema_id
                         INNER JOIN sys.types t
                           ON t.user_type_id = c.user_type_id
                          AND t.system_type_id = c.system_type_id
                         WHERE s.name = @P1 AND o.name = @P2
                         ORDER BY c.column_id",
                        &[&schema_name, &object_name],
                    )
                    .await?
                    .into_first_result()
                    .await?;

                let result = rows
                    .into_iter()
                    .map(|row| {
                        let name = row
                            .get::<&str, _>("name")
                            .context("Failed to decode 'name' column from Azure SQL column list.")?
                            .to_string();
                        let data_type = row
                            .get::<&str, _>("data_type")
                            .context(
                                "Failed to decode 'data_type' column from Azure SQL column list.",
                            )?
                            .to_string();
                        let nullable = row.get::<bool, _>("is_nullable").context(
                            "Failed to decode 'is_nullable' column from Azure SQL column list.",
                        )?;
                        Ok(column_schema_node(
                            &name,
                            vec![
                                database_name.clone(),
                                schema_name.clone(),
                                object_name.clone(),
                                name.clone(),
                            ],
                            Some(data_type),
                            Some(nullable),
                        ))
                    })
                    .collect::<Result<Vec<_>>>()?;
                self.return_client(client);
                Ok(result)
            }
            Some(_) => Ok(vec![]),
        }
    }

    async fn execute_query(
        &self,
        query: &str,
        row_limit: Option<usize>,
        parameters: &QueryParameters,
    ) -> Result<QueryExecutionResult> {
        let started_at = Instant::now();
        validate_azure_parameters(parameters)?;
        let result_labels = extract_result_labels(query);
        let mut client = self.acquire_client().await?;

        // Send the entire query as a single batch so that variable declarations,
        // temp tables, and other session state persist across statements.
        let result = azure_query_result_sets(
            &mut client,
            query,
            1,
            0,
            row_limit,
            &result_labels,
            parameters,
        )
        .await;

        // If the connection was reset (e.g. Azure SQL closed an idle TCP socket),
        // drop the dead client rather than returning it to the pool, then retry
        // once with a fresh connection so the user doesn't see a spurious error.
        if let Err(ref e) = result {
            if is_connection_reset(e) {
                drop(client);
                let mut fresh = self.new_client().await?;
                let retry = azure_query_result_sets(
                    &mut fresh,
                    query,
                    1,
                    0,
                    row_limit,
                    &result_labels,
                    parameters,
                )
                .await;
                self.return_client(fresh);
                let (result_sets, logs, _) = retry?;
                return Ok(bundle_execution_result(result_sets, logs, started_at));
            }
        }

        self.return_client(client);
        let (result_sets, logs, _) = result?;
        Ok(bundle_execution_result(result_sets, logs, started_at))
    }
}

fn column_schema_node(
    name: &str,
    path: Vec<String>,
    data_type: Option<String>,
    nullable: Option<bool>,
) -> SchemaNode {
    let mut meta = HashMap::new();
    if let Some(data_type) = data_type {
        meta.insert("dataType".to_string(), data_type);
    }
    if let Some(nullable) = nullable {
        meta.insert("nullable".to_string(), nullable.to_string());
    }

    schema_node_with_meta(
        SchemaNodeKind::Column,
        name,
        path,
        true,
        if meta.is_empty() { None } else { Some(meta) },
    )
}

impl AzureSqlAdapter {
    /// Obtain a client, either from the pool or freshly created.
    async fn acquire_client(&self) -> Result<AzureSqlClient> {
        // `cached_client` returns an Arc — no async work, no MutexGuard held
        // across an await point.
        let arc = self.cached_client().await?;

        // Take the client out of the Option while holding the lock, then
        // immediately drop the guard before any await.
        let maybe_client = arc.lock().unwrap_or_else(|e| e.into_inner()).take();

        if let Some(client) = maybe_client {
            return Ok(client);
        }

        // The slot is None — another concurrent call is using the cached client.
        // Build a fresh one for this call (it will not be returned to the pool).
        self.new_client().await
    }

    /// Return a used client to the pool if the pool slot for this connection
    /// is currently empty. If it is occupied (another client is already there),
    /// the returned client is simply dropped.
    fn return_client(&self, client: AzureSqlClient) {
        let arc = AZURE_SQL_CLIENT_CACHE
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(&self.id)
            .cloned();
        if let Some(arc) = arc {
            let mut guard = arc.lock().unwrap_or_else(|e| e.into_inner());
            if guard.is_none() {
                *guard = Some(client);
            }
        }
    }

    fn visible_schema_names(&self, schema_names: Vec<String>) -> Vec<String> {
        match self.schema_visibility.clone() {
            AzureSqlSchemaVisibility::All => schema_names,
            AzureSqlSchemaVisibility::DboOnly => {
                if schema_names.iter().any(|schema_name| schema_name == "dbo") {
                    vec!["dbo".to_string()]
                } else {
                    schema_names
                }
            }
        }
    }

    /// Obtain a cached `AzureSqlClient` for this connection ID, or create a
    /// new one if no valid cached client exists.
    ///
    /// Returns an `Arc<Mutex<Option<AzureSqlClient>>>`. Callers must lock the
    /// Arc, take the `Option` out (replace with `None`) while performing their
    /// operation, then put a client back in before dropping the guard so the
    /// next call can reuse it. If the operation fails and the connection is
    /// unusable, callers should leave the `Option` as `None` — the next call
    /// will re-connect automatically.
    async fn cached_client(&self) -> Result<AzureSqlClientSlot> {
        // Fast path: return existing arc if present.
        let existing = AZURE_SQL_CLIENT_CACHE
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(&self.id)
            .cloned();

        if let Some(arc) = existing {
            return Ok(arc);
        }

        // Slow path: build a fresh client.
        let client = self.new_client().await?;
        let arc = Arc::new(Mutex::new(Some(client)));

        AZURE_SQL_CLIENT_CACHE
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(self.id.clone(), Arc::clone(&arc));

        Ok(arc)
    }

    /// Build a brand-new `AzureSqlClient`, handling address routing.
    async fn new_client(&self) -> Result<AzureSqlClient> {
        let mut config = self.config();
        config.authentication(self.auth_method().await?);

        match azure_sql_connect(config.clone()).await {
            Ok(client) => Ok(client),
            Err(TiberiusError::Routing { host, port }) => {
                let mut rerouted = config;
                rerouted.host(host);
                rerouted.port(port);
                azure_sql_connect(rerouted)
                    .await
                    .context("Azure SQL redirected the connection to an alternate address.")
            }
            Err(error) => Err(error).context("Failed to connect to Azure SQL."),
        }
    }

    fn config(&self) -> TiberiusConfig {
        let mut config = TiberiusConfig::new();
        config.host(&self.server);
        config.port(self.port);
        config.database(&self.database);
        config.application_name("DBadger");
        config.encryption(if self.encrypt {
            EncryptionLevel::Required
        } else {
            EncryptionLevel::Off
        });

        if self.trust_server_certificate {
            config.trust_cert();
        }

        config
    }

    async fn auth_method(&self) -> Result<AuthMethod> {
        match &self.auth {
            AzureSqlAuth::Sql { username, password } => {
                Ok(AuthMethod::sql_server(username.clone(), password.clone()))
            }
            AzureSqlAuth::EntraDeveloper => {
                let credential = DeveloperToolsCredential::new(None)
                    .context("Failed to initialize Microsoft Entra developer-tools credential.")?;
                let token = credential
                    .get_token(&[AZURE_SQL_SCOPE], None)
                    .await
                    .context(
                    "Failed to acquire an Azure SQL token from Azure CLI or Azure Developer CLI.",
                )?;
                Ok(AuthMethod::aad_token(token.token.secret()))
            }
            AzureSqlAuth::EntraServicePrincipal {
                tenant_id,
                client_id,
                client_secret,
            } => {
                let credential = ClientSecretCredential::new(
                    tenant_id,
                    client_id.clone(),
                    Secret::new(client_secret.clone()),
                    None,
                )
                .context("Failed to initialize Microsoft Entra service-principal credential.")?;
                let token = credential
                    .get_token(&[AZURE_SQL_SCOPE], None)
                    .await
                    .context(
                    "Failed to acquire an Azure SQL token with the configured service principal.",
                )?;
                Ok(AuthMethod::aad_token(token.token.secret()))
            }
            AzureSqlAuth::EntraManagedIdentity { client_id } => {
                let credential =
                    ManagedIdentityCredential::new(Some(ManagedIdentityCredentialOptions {
                        user_assigned_id: client_id.clone().map(UserAssignedId::ClientId),
                        ..Default::default()
                    }))
                    .context("Failed to initialize Microsoft Entra managed-identity credential.")?;
                let token = credential
                    .get_token(&[AZURE_SQL_SCOPE], None)
                    .await
                    .context("Failed to acquire an Azure SQL token from managed identity.")?;
                Ok(AuthMethod::aad_token(token.token.secret()))
            }
        }
    }
}

pub(crate) fn invalidate_azure_sql_pool(connection_id: &str) {
    AZURE_SQL_CLIENT_CACHE
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(connection_id);
}

/// Returns `true` if `err` represents a TCP-level connection failure (e.g. the
/// server closed an idle connection). Used to decide whether to evict a pooled
/// client and retry with a fresh one.
fn is_connection_reset(err: &anyhow::Error) -> bool {
    err.downcast_ref::<TiberiusError>()
        .map(|e| matches!(e, TiberiusError::Io { .. }))
        .unwrap_or(false)
}

async fn azure_sql_connect(
    config: TiberiusConfig,
) -> std::result::Result<AzureSqlClient, TiberiusError> {
    let tcp = TcpStream::connect(config.get_addr()).await?;
    tcp.set_nodelay(true)?;
    TiberiusClient::connect(config, tcp.compat_write()).await
}

fn azure_stream_columns(columns: &[tiberius::Column]) -> Vec<SqlResultColumn> {
    build_columns(columns.iter().enumerate().map(|(index, column)| {
        let base_name = if column.name().is_empty() {
            format!("column_{}", index + 1)
        } else {
            column.name().to_string()
        };
        (
            base_name,
            azure_column_type_name(column.column_type()),
            None,
        )
    }))
}

fn azure_column_type_name(column_type: ColumnType) -> String {
    match column_type {
        ColumnType::Null => "null",
        ColumnType::Bit | ColumnType::Bitn => "bit",
        ColumnType::Int1 => "tinyint",
        ColumnType::Int2 => "smallint",
        ColumnType::Int4 => "int",
        ColumnType::Int8 => "bigint",
        ColumnType::Float4 => "float(24)",
        ColumnType::Float8 => "float(53)",
        ColumnType::Money => "money",
        ColumnType::Money4 => "smallmoney",
        ColumnType::Datetime4 => "smalldatetime",
        ColumnType::Datetime | ColumnType::Datetimen => "datetime",
        ColumnType::Daten => "date",
        ColumnType::Timen => "time",
        ColumnType::Datetime2 => "datetime2",
        ColumnType::DatetimeOffsetn => "datetimeoffset",
        ColumnType::Guid => "uniqueidentifier",
        ColumnType::Intn => "int",
        ColumnType::Decimaln => "decimal",
        ColumnType::Numericn => "numeric",
        ColumnType::Floatn => "float",
        ColumnType::BigVarBin | ColumnType::BigBinary | ColumnType::Image => "varbinary",
        ColumnType::BigVarChar | ColumnType::BigChar | ColumnType::Text => "varchar",
        ColumnType::NVarchar | ColumnType::NChar | ColumnType::NText => "nvarchar",
        ColumnType::Xml => "xml",
        ColumnType::Udt => "udt",
        ColumnType::SSVariant => "sql_variant",
    }
    .to_string()
}

fn azure_row_to_json(row: &tiberius::Row, columns: &[SqlResultColumn]) -> Map<String, Value> {
    let mut map = Map::new();

    for (index, (_, value)) in row.cells().enumerate() {
        let key = columns
            .get(index)
            .map(|column| column.key.clone())
            .unwrap_or_else(|| format!("column_{}", index + 1));
        map.insert(key, azure_column_data_to_json(value));
    }

    map
}

fn azure_column_data_to_json(value: &ColumnData<'static>) -> Value {
    match value {
        ColumnData::U8(Some(value)) => Value::from(*value),
        ColumnData::I16(Some(value)) => Value::from(*value),
        ColumnData::I32(Some(value)) => Value::from(*value),
        ColumnData::I64(Some(value)) => Value::from(*value),
        ColumnData::F32(Some(value)) => Value::from(*value as f64),
        ColumnData::F64(Some(value)) => Value::from(*value),
        ColumnData::Bit(Some(value)) => Value::Bool(*value),
        ColumnData::String(Some(value)) => Value::String(value.to_string()),
        ColumnData::Guid(Some(value)) => Value::String(value.to_string()),
        ColumnData::Binary(Some(value)) => Value::String(format!("binary({} bytes)", value.len())),
        ColumnData::Numeric(Some(value)) => Value::String(value.to_string()),
        ColumnData::Xml(Some(value)) => Value::String(value.to_string()),
        ColumnData::DateTime(Some(value)) => Value::String(tiberius_datetime_to_iso(
            value.days() as i64,
            value.seconds_fragments() as f64 / 300.0,
        )),
        ColumnData::SmallDateTime(Some(value)) => Value::String(tiberius_datetime_to_iso(
            value.days() as i64,
            value.seconds_fragments() as f64 / 300.0,
        )),
        ColumnData::Time(Some(value)) => {
            Value::String(tiberius_time_to_iso(value.increments(), value.scale()))
        }
        ColumnData::Date(Some(value)) => {
            let date = *DATE_EPOCH_YEAR_1 + chrono::Duration::days(value.days() as i64);
            Value::String(date.format("%Y-%m-%d").to_string())
        }
        ColumnData::DateTime2(Some(value)) => {
            let date = *DATE_EPOCH_YEAR_1 + chrono::Duration::days(value.date().days() as i64);
            let time = tiberius_increments_to_time(value.time().increments(), value.time().scale());
            Value::String(
                chrono::NaiveDateTime::new(date, time)
                    .format("%Y-%m-%dT%H:%M:%S")
                    .to_string(),
            )
        }
        ColumnData::DateTimeOffset(Some(value)) => {
            let dt2 = value.datetime2();
            let date = *DATE_EPOCH_YEAR_1 + chrono::Duration::days(dt2.date().days() as i64);
            let time = tiberius_increments_to_time(dt2.time().increments(), dt2.time().scale());
            let naive = chrono::NaiveDateTime::new(date, time);
            let timestamp = chrono::FixedOffset::east_opt(value.offset() as i32 * 60)
                .and_then(|offset| naive.and_local_timezone(offset).single())
                .unwrap_or_else(|| naive.and_utc().fixed_offset());
            Value::String(timestamp.to_rfc3339())
        }
        _ => Value::Null,
    }
}

/// Epoch dates used for Tiberius date arithmetic, initialised once.
static DATE_EPOCH_YEAR_1: LazyLock<chrono::NaiveDate> =
    LazyLock::new(|| chrono::NaiveDate::from_ymd_opt(1, 1, 1).unwrap_or_default());
static DATE_EPOCH_YEAR_1900: LazyLock<chrono::NaiveDate> =
    LazyLock::new(|| chrono::NaiveDate::from_ymd_opt(1900, 1, 1).unwrap_or_default());

/// Convert tiberius DateTime/SmallDateTime (days since 1900-01-01 + fractional seconds) to ISO string.
fn tiberius_datetime_to_iso(days_since_1900: i64, total_seconds: f64) -> String {
    let date = *DATE_EPOCH_YEAR_1900 + chrono::Duration::days(days_since_1900);
    let secs = total_seconds as u32;
    let nanos = ((total_seconds - secs as f64) * 1_000_000_000.0) as u32;
    let time =
        chrono::NaiveTime::from_num_seconds_from_midnight_opt(secs, nanos).unwrap_or_default();
    chrono::NaiveDateTime::new(date, time)
        .format("%Y-%m-%dT%H:%M:%S")
        .to_string()
}

/// Convert tiberius Time increments + scale to a NaiveTime.
fn tiberius_increments_to_time(increments: u64, scale: u8) -> chrono::NaiveTime {
    let total_seconds = increments as f64 / 10f64.powi(scale as i32);
    let secs = total_seconds as u32;
    let nanos = ((total_seconds - secs as f64) * 1_000_000_000.0) as u32;
    chrono::NaiveTime::from_num_seconds_from_midnight_opt(secs, nanos).unwrap_or_default()
}

/// Convert tiberius Time to ISO string.
fn tiberius_time_to_iso(increments: u64, scale: u8) -> String {
    tiberius_increments_to_time(increments, scale)
        .format("%H:%M:%S")
        .to_string()
}

async fn azure_query_result_sets(
    client: &mut AzureSqlClient,
    query: &str,
    statement_index: usize,
    result_index_start: usize,
    row_limit: Option<usize>,
    result_labels: &[Option<String>],
    parameters: &QueryParameters,
) -> Result<(Vec<QueryResultSet>, Vec<QueryLogEntry>, usize)> {
    let limit = row_limit.unwrap_or(usize::MAX);
    let query = bind_azure_parameters(TiberiusQuery::new(query), parameters)?;
    let mut stream = query.query(client).await?;
    let mut result_sets = Vec::new();
    let mut logs = Vec::new();
    let mut current_columns: Option<Vec<SqlResultColumn>> = None;
    let mut current_rows: Vec<Map<String, Value>> = Vec::new();
    let mut current_limited = false;
    let mut result_index = result_index_start;

    while let Some(item) = stream.try_next().await? {
        match item {
            QueryItem::Metadata(metadata) => {
                if let Some(columns) = current_columns.take() {
                    let label = result_labels
                        .get(result_index)
                        .and_then(|l| l.clone())
                        .unwrap_or_else(|| format!("Result {}", result_index + 1));
                    result_index += 1;
                    let row_count = current_rows.len();
                    result_sets.push(table_result_set(
                        format!("result-{result_index}"),
                        label,
                        columns,
                        std::mem::take(&mut current_rows),
                        azure_result_message(row_count, current_limited, limit),
                    ));
                    logs.push(query_log_entry(
                        format!("log-statement-{statement_index}-result-{result_index}"),
                        "info",
                        format!(
                            "Statement {} produced result set {} with {} rows",
                            statement_index, result_index, row_count
                        ),
                        None,
                        Some(statement_index),
                    ));
                }

                current_columns = Some(azure_stream_columns(metadata.columns()));
                current_limited = false;
            }
            QueryItem::Row(row) => {
                if current_columns.is_none() {
                    current_columns = Some(azure_stream_columns(row.columns()));
                }

                if should_store_azure_row(current_rows.len(), limit, &mut current_limited) {
                    if let Some(columns) = current_columns.as_ref() {
                        current_rows.push(azure_row_to_json(&row, columns));
                    }
                }
            }
        }
    }

    if let Some(columns) = current_columns.take() {
        let label = result_labels
            .get(result_index)
            .and_then(|l| l.clone())
            .unwrap_or_else(|| format!("Result {}", result_index + 1));
        result_index += 1;
        let row_count = current_rows.len();
        result_sets.push(table_result_set(
            format!("result-{result_index}"),
            label,
            columns,
            current_rows,
            azure_result_message(row_count, current_limited, limit),
        ));
        logs.push(query_log_entry(
            format!("log-statement-{statement_index}-result-{result_index}"),
            "info",
            format!(
                "Statement {} produced result set {} with {} rows",
                statement_index, result_index, row_count
            ),
            None,
            Some(statement_index),
        ));
    } else {
        logs.push(query_log_entry(
            format!("log-statement-{statement_index}"),
            "info",
            format!(
                "Statement {} completed without a row result set",
                statement_index
            ),
            None,
            Some(statement_index),
        ));
    }

    Ok((result_sets, logs, result_index))
}

fn validate_azure_parameters(parameters: &QueryParameters) -> Result<()> {
    if !parameters.named.is_empty() {
        return Err(anyhow!(
            "Azure SQL query execution accepts positional parameters only."
        ));
    }

    for (index, parameter) in parameters.positional.iter().enumerate() {
        if matches!(parameter, QueryParameterValue::Json { .. }) {
            return Err(anyhow!(
                "Azure SQL parameter {} has unsupported type json.",
                index + 1
            ));
        }
    }

    Ok(())
}

fn bind_azure_parameters<'a>(
    mut query: TiberiusQuery<'a>,
    parameters: &'a QueryParameters,
) -> Result<TiberiusQuery<'a>> {
    for (index, parameter) in parameters.positional.iter().enumerate() {
        match parameter {
            QueryParameterValue::Null => query.bind(Option::<&str>::None),
            QueryParameterValue::Boolean { value } => query.bind(*value),
            QueryParameterValue::Integer { value } => query.bind(*value),
            QueryParameterValue::Float { value } => query.bind(*value),
            QueryParameterValue::String { value } => query.bind(value.as_str()),
            QueryParameterValue::Json { .. } => {
                return Err(anyhow!(
                    "Azure SQL parameter {} has unsupported type json.",
                    index + 1
                ));
            }
        }
    }

    Ok(query)
}

fn should_store_azure_row(stored_row_count: usize, limit: usize, limited: &mut bool) -> bool {
    if stored_row_count < limit {
        true
    } else {
        *limited = true;
        false
    }
}

fn azure_result_message(row_count: usize, limited: bool, limit: usize) -> Option<String> {
    if row_count == 0 {
        Some("Query returned 0 rows.".to_string())
    } else if limited {
        Some(format!("Row limit of {limit} applied."))
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tiberius::ColumnData;

    // -----------------------------------------------------------------
    // azure_column_data_to_json — null variants
    // -----------------------------------------------------------------

    #[test]
    fn null_variants_map_to_json_null() {
        assert_eq!(
            azure_column_data_to_json(&ColumnData::U8(None)),
            Value::Null
        );
        assert_eq!(
            azure_column_data_to_json(&ColumnData::I16(None)),
            Value::Null
        );
        assert_eq!(
            azure_column_data_to_json(&ColumnData::I32(None)),
            Value::Null
        );
        assert_eq!(
            azure_column_data_to_json(&ColumnData::I64(None)),
            Value::Null
        );
        assert_eq!(
            azure_column_data_to_json(&ColumnData::F32(None)),
            Value::Null
        );
        assert_eq!(
            azure_column_data_to_json(&ColumnData::F64(None)),
            Value::Null
        );
        assert_eq!(
            azure_column_data_to_json(&ColumnData::Bit(None)),
            Value::Null
        );
        assert_eq!(
            azure_column_data_to_json(&ColumnData::String(None)),
            Value::Null
        );
        assert_eq!(
            azure_column_data_to_json(&ColumnData::Date(None)),
            Value::Null
        );
        assert_eq!(
            azure_column_data_to_json(&ColumnData::Time(None)),
            Value::Null
        );
    }

    // -----------------------------------------------------------------
    // tiberius_datetime_to_iso
    // -----------------------------------------------------------------

    #[test]
    fn datetime_epoch_1900_days_0_seconds_0() {
        assert_eq!(tiberius_datetime_to_iso(0, 0.0), "1900-01-01T00:00:00",);
    }

    #[test]
    fn datetime_epoch_1900_one_day() {
        assert_eq!(tiberius_datetime_to_iso(1, 0.0), "1900-01-02T00:00:00",);
    }

    #[test]
    fn datetime_sub_second_precision() {
        // 300 fragments per second → 1.0 second total
        let result = tiberius_datetime_to_iso(0, 1.0);
        assert_eq!(result, "1900-01-01T00:00:01");
    }

    // -----------------------------------------------------------------
    // tiberius_time_to_iso
    // -----------------------------------------------------------------

    #[test]
    fn time_zero() {
        assert_eq!(tiberius_time_to_iso(0, 0), "00:00:00");
    }

    #[test]
    fn time_one_second_scale_0() {
        // scale=0 means increments are whole seconds
        assert_eq!(tiberius_time_to_iso(3661, 0), "01:01:01");
    }

    #[test]
    fn time_scale_7_precision() {
        // 10^7 increments = 1 second at scale 7
        assert_eq!(tiberius_time_to_iso(10_000_000, 7), "00:00:01");
    }

    #[test]
    fn row_limit_below_limit_is_not_reported() {
        let mut stored = 0;
        let mut limited = false;
        for _ in 0..2 {
            if should_store_azure_row(stored, 3, &mut limited) {
                stored += 1;
            }
        }

        assert_eq!(stored, 2);
        assert!(!limited);
        assert_eq!(azure_result_message(stored, limited, 3), None);
    }

    #[test]
    fn row_limit_exact_limit_is_not_reported_without_an_extra_row() {
        let mut stored = 0;
        let mut limited = false;

        for _ in 0..3 {
            if should_store_azure_row(stored, 3, &mut limited) {
                stored += 1;
            }
        }

        assert_eq!(stored, 3);
        assert!(!limited);
        assert_eq!(azure_result_message(stored, limited, 3), None);
    }

    #[test]
    fn row_limit_above_limit_is_reported() {
        let mut stored = 0;
        let mut limited = false;

        for _ in 0..4 {
            if should_store_azure_row(stored, 3, &mut limited) {
                stored += 1;
            }
        }

        assert_eq!(stored, 3);
        assert!(limited);
        assert_eq!(
            azure_result_message(stored, limited, 3),
            Some("Row limit of 3 applied.".to_string())
        );
    }

    #[test]
    fn empty_result_uses_the_zero_rows_message() {
        assert_eq!(
            azure_result_message(0, false, 3),
            Some("Query returned 0 rows.".to_string())
        );
    }

    #[test]
    fn row_limit_state_is_independent_for_each_result_set() {
        let mut first_stored = 0;
        let mut first_limited = false;
        for _ in 0..4 {
            if should_store_azure_row(first_stored, 3, &mut first_limited) {
                first_stored += 1;
            }
        }

        let mut second_stored = 0;
        let mut second_limited = false;
        for _ in 0..2 {
            if should_store_azure_row(second_stored, 3, &mut second_limited) {
                second_stored += 1;
            }
        }

        assert_eq!(
            azure_result_message(first_stored, first_limited, 3),
            Some("Row limit of 3 applied.".to_string())
        );
        assert_eq!(azure_result_message(second_stored, second_limited, 3), None);
    }

    #[test]
    fn azure_parameters_accept_scalar_positional_values() {
        let parameters = QueryParameters {
            positional: vec![
                QueryParameterValue::Null,
                QueryParameterValue::Boolean { value: true },
                QueryParameterValue::Integer { value: 42 },
                QueryParameterValue::Float { value: 4.2 },
                QueryParameterValue::String {
                    value: "Ada".to_string(),
                },
            ],
            named: HashMap::new(),
        };

        assert!(validate_azure_parameters(&parameters).is_ok());
        assert!(bind_azure_parameters(TiberiusQuery::new("SELECT @P1"), &parameters).is_ok());
    }

    #[test]
    fn azure_parameters_reject_named_and_json_values() {
        let named = QueryParameters {
            positional: Vec::new(),
            named: HashMap::from([("id".to_string(), QueryParameterValue::Integer { value: 42 })]),
        };
        let named_error = validate_azure_parameters(&named);
        assert!(named_error.is_err());
        let named_message = match named_error {
            Ok(()) => String::new(),
            Err(error) => format!("{error:#}"),
        };
        assert!(named_message.contains("positional parameters only"));

        let json = QueryParameters {
            positional: vec![QueryParameterValue::Json {
                value: Value::Object(Map::new()),
            }],
            named: HashMap::new(),
        };
        let json_error = validate_azure_parameters(&json);
        assert!(json_error.is_err());
        let json_message = match json_error {
            Ok(()) => String::new(),
            Err(error) => format!("{error:#}"),
        };
        assert!(json_message.contains("unsupported type json"));
    }
}
