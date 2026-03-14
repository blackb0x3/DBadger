use std::time::Instant;

use anyhow::{Context, Result};
use async_trait::async_trait;
use azure_core::credentials::{Secret, TokenCredential};
use futures::TryStreamExt;
use azure_identity::{
    ClientSecretCredential, DeveloperToolsCredential, ManagedIdentityCredential,
    ManagedIdentityCredentialOptions, UserAssignedId,
};
use serde_json::{Map, Value};
use tiberius::{
    error::Error as TiberiusError, AuthMethod, Client as TiberiusClient, ColumnData, ColumnType,
    Config as TiberiusConfig, EncryptionLevel, QueryItem,
};
use tokio::net::TcpStream;
use tokio_util::compat::{Compat, TokioAsyncWriteCompatExt};

use super::{
    build_columns, bundle_execution_result, query_log_entry, schema_node, split_sql_statements,
    table_result_set, AzureSqlAuth, AzureSqlSchemaVisibility, DatabaseAdapter,
    QueryExecutionResult, QueryLogEntry, QueryResultSet, SchemaNode, SqlResultColumn,
};

type AzureSqlClient = TiberiusClient<Compat<TcpStream>>;
const AZURE_SQL_SCOPE: &str = "https://database.windows.net/.default";

pub(crate) struct AzureSqlAdapter {
    #[allow(dead_code)]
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
        let mut client = self.connect().await?;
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

        Ok(format!(
            "Connection established successfully to {database_name}."
        ))
    }

    async fn fetch_schema(&self, node: Option<SchemaNode>) -> Result<Vec<SchemaNode>> {
        match node {
            None => {
                let database_name = self.database.clone();
                Ok(vec![schema_node(
                    "database",
                    &database_name,
                    vec![database_name.clone()],
                    false,
                )])
            }
            Some(node) if node.kind == "database" => {
                let mut client = self.connect().await?;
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
                    .filter_map(|row| row.get::<&str, _>("name").map(ToOwned::to_owned))
                    .collect::<Vec<_>>();
                let visible_schema_names = self.visible_schema_names(schema_names);

                Ok(visible_schema_names
                    .into_iter()
                    .map(|schema_name| {
                        schema_node(
                            "schema",
                            &schema_name,
                            vec![node.path[0].clone(), schema_name.clone()],
                            false,
                        )
                    })
                    .collect())
            }
            Some(node) if node.kind == "schema" => {
                let schema_name = node
                    .path
                    .get(1)
                    .context("Missing Azure SQL schema name in path.")?
                    .clone();
                let mut client = self.connect().await?;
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

                Ok(rows
                    .into_iter()
                    .map(|row| {
                        let name = row.get::<&str, _>("name").unwrap_or_default().to_string();
                        let kind = row.get::<&str, _>("kind").unwrap_or("table").to_string();
                        schema_node(
                            &kind,
                            &name,
                            vec![node.path[0].clone(), schema_name.clone(), name.clone()],
                            true,
                        )
                    })
                    .collect())
            }
            Some(_) => Ok(vec![]),
        }
    }

    async fn execute_query(&self, query: &str, row_limit: Option<usize>) -> Result<QueryExecutionResult> {
        let started_at = Instant::now();
        let mut client = self.connect().await?;
        let statements = split_sql_statements(query);
        let mut result_sets = Vec::new();
        let mut logs = Vec::new();
        let mut result_index = 0usize;

        for (statement_index, statement) in statements.iter().enumerate() {
            match self.describe_query(&mut client, statement).await {
                Ok(_columns) if !_columns.is_empty() => {
                    let (mut statement_sets, mut statement_logs, next_index) =
                        azure_query_result_sets(
                            &mut client,
                            statement,
                            statement_index + 1,
                            result_index,
                            row_limit,
                        )
                        .await?;
                    result_sets.append(&mut statement_sets);
                    logs.append(&mut statement_logs);
                    result_index = next_index;
                }
                Ok(_) => {
                    let result = client.execute(statement, &[]).await?;
                    let row_counts = result.rows_affected().to_vec();
                    let rows_affected: u64 = row_counts.iter().sum();
                    logs.push(query_log_entry(
                        format!("log-statement-{}", statement_index + 1),
                        "success",
                        format!(
                            "Statement {} completed with {} rows affected",
                            statement_index + 1,
                            rows_affected
                        ),
                        Some(statement.to_string()),
                        Some(statement_index + 1),
                    ));
                }
                Err(_) if azure_query_should_fetch_rows(statement) => {
                    let (mut statement_sets, mut statement_logs, next_index) =
                        azure_query_result_sets(
                            &mut client,
                            statement,
                            statement_index + 1,
                            result_index,
                            row_limit,
                        )
                        .await?;
                    result_sets.append(&mut statement_sets);
                    logs.append(&mut statement_logs);
                    result_index = next_index;
                }
                Err(_) => {
                    let result = client.execute(statement, &[]).await?;
                    let row_counts = result.rows_affected().to_vec();
                    let rows_affected: u64 = row_counts.iter().sum();
                    logs.push(query_log_entry(
                        format!("log-statement-{}", statement_index + 1),
                        "success",
                        format!(
                            "Statement {} completed with {} rows affected",
                            statement_index + 1,
                            rows_affected
                        ),
                        Some(statement.to_string()),
                        Some(statement_index + 1),
                    ));
                }
            }
        }

        Ok(bundle_execution_result(result_sets, logs, started_at))
    }
}

impl AzureSqlAdapter {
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

    async fn connect(&self) -> Result<AzureSqlClient> {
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

    async fn describe_query(
        &self,
        client: &mut AzureSqlClient,
        query: &str,
    ) -> Result<Vec<SqlResultColumn>> {
        let rows = client
            .query("EXEC sp_describe_first_result_set @P1, NULL, 0", &[&query])
            .await?
            .into_first_result()
            .await?;
        Ok(build_columns(rows.into_iter().enumerate().map(|(index, row)| {
            let base_name = row
                .get::<&str, _>("name")
                .filter(|name| !name.is_empty())
                .map(ToOwned::to_owned)
                .unwrap_or_else(|| format!("column_{}", index + 1));
            let data_type = row
                .get::<&str, _>("system_type_name")
                .map(ToOwned::to_owned)
                .unwrap_or_else(|| "sql_variant".to_string());
            (base_name, data_type, row.get::<bool, _>("is_nullable"))
        })))
    }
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
        (base_name, azure_column_type_name(column.column_type()), None)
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
        ColumnData::DateTime(Some(value)) => {
            Value::String(tiberius_datetime_to_iso(value.days() as i64, value.seconds_fragments() as f64 / 300.0))
        }
        ColumnData::SmallDateTime(Some(value)) => {
            Value::String(tiberius_datetime_to_iso(value.days() as i64, value.seconds_fragments() as f64 / 300.0))
        }
        ColumnData::Time(Some(value)) => {
            Value::String(tiberius_time_to_iso(value.increments(), value.scale()))
        }
        ColumnData::Date(Some(value)) => {
            let base = chrono::NaiveDate::from_ymd_opt(1, 1, 1).unwrap();
            let date = base + chrono::Duration::days(value.days() as i64);
            Value::String(date.format("%Y-%m-%d").to_string())
        }
        ColumnData::DateTime2(Some(value)) => {
            let base = chrono::NaiveDate::from_ymd_opt(1, 1, 1).unwrap();
            let date = base + chrono::Duration::days(value.date().days() as i64);
            let time = tiberius_increments_to_time(value.time().increments(), value.time().scale());
            Value::String(chrono::NaiveDateTime::new(date, time).format("%Y-%m-%dT%H:%M:%S").to_string())
        }
        ColumnData::DateTimeOffset(Some(value)) => {
            let base = chrono::NaiveDate::from_ymd_opt(1, 1, 1).unwrap();
            let dt2 = value.datetime2();
            let date = base + chrono::Duration::days(dt2.date().days() as i64);
            let time = tiberius_increments_to_time(dt2.time().increments(), dt2.time().scale());
            let naive = chrono::NaiveDateTime::new(date, time);
            let offset = chrono::FixedOffset::east_opt(value.offset() as i32 * 60)
                .unwrap_or(chrono::FixedOffset::east_opt(0).unwrap());
            Value::String(naive.and_local_timezone(offset).unwrap().to_rfc3339())
        }
        _ => Value::Null,
    }
}

/// Convert tiberius DateTime/SmallDateTime (days since 1900-01-01 + fractional seconds) to ISO string.
fn tiberius_datetime_to_iso(days_since_1900: i64, total_seconds: f64) -> String {
    let base = chrono::NaiveDate::from_ymd_opt(1900, 1, 1).unwrap();
    let date = base + chrono::Duration::days(days_since_1900);
    let secs = total_seconds as u32;
    let nanos = ((total_seconds - secs as f64) * 1_000_000_000.0) as u32;
    let time = chrono::NaiveTime::from_num_seconds_from_midnight_opt(secs, nanos).unwrap_or_default();
    chrono::NaiveDateTime::new(date, time).format("%Y-%m-%dT%H:%M:%S").to_string()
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
    tiberius_increments_to_time(increments, scale).format("%H:%M:%S").to_string()
}

fn azure_query_should_fetch_rows(query: &str) -> bool {
    let normalized = query.trim().to_ascii_lowercase();

    normalized.starts_with("select")
        || normalized.starts_with("with")
        || normalized.starts_with("exec")
        || normalized.starts_with("execute")
        || normalized.contains(" output ")
}

async fn azure_query_result_sets(
    client: &mut AzureSqlClient,
    query: &str,
    statement_index: usize,
    result_index_start: usize,
    row_limit: Option<usize>,
) -> Result<(Vec<QueryResultSet>, Vec<QueryLogEntry>, usize)> {
    let limit = row_limit.unwrap_or(usize::MAX);
    let mut stream = client.query(query, &[]).await?;
    let mut result_sets = Vec::new();
    let mut logs = Vec::new();
    let mut current_columns: Option<Vec<SqlResultColumn>> = None;
    let mut current_rows: Vec<Map<String, Value>> = Vec::new();
    let mut result_index = result_index_start;

    while let Some(item) = stream.try_next().await? {
        match item {
            QueryItem::Metadata(metadata) => {
                if let Some(columns) = current_columns.take() {
                    result_index += 1;
                    let row_count = current_rows.len();
                    result_sets.push(table_result_set(
                        format!("result-{result_index}"),
                        format!("Result {result_index}"),
                        columns,
                        std::mem::take(&mut current_rows),
                        if row_count == 0 {
                            Some("Query returned 0 rows.".to_string())
                        } else {
                            None
                        },
                    ));
                    logs.push(query_log_entry(
                        format!("log-statement-{statement_index}-result-{result_index}"),
                        "info",
                        format!(
                            "Statement {} produced result set {} with {} rows",
                            statement_index, result_index, row_count
                        ),
                        Some(query.to_string()),
                        Some(statement_index),
                    ));
                }

                current_columns = Some(azure_stream_columns(metadata.columns()));
            }
            QueryItem::Row(row) => {
                if current_columns.is_none() {
                    current_columns = Some(azure_stream_columns(row.columns()));
                }

                if current_rows.len() < limit {
                    if let Some(columns) = current_columns.as_ref() {
                        current_rows.push(azure_row_to_json(&row, columns));
                    }
                }
            }
        }
    }

    if let Some(columns) = current_columns.take() {
        result_index += 1;
        let row_count = current_rows.len();
        result_sets.push(table_result_set(
            format!("result-{result_index}"),
            format!("Result {result_index}"),
            columns,
            current_rows,
            if row_count == 0 {
                Some("Query returned 0 rows.".to_string())
            } else {
                None
            },
        ));
        logs.push(query_log_entry(
            format!("log-statement-{statement_index}-result-{result_index}"),
            "info",
            format!(
                "Statement {} produced result set {} with {} rows",
                statement_index, result_index, row_count
            ),
            Some(query.to_string()),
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
            Some(query.to_string()),
            Some(statement_index),
        ));
    }

    Ok((result_sets, logs, result_index))
}
