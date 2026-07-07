# DBadger Query API Reference

DBadger query tabs use the native query language for most engines:

- PostgreSQL, MySQL/MariaDB, SQLite, and Azure SQL use SQL.
- Neo4j uses Cypher.
- MongoDB uses DBadger JSON command documents described below.

This reference documents DBadger-specific query command shapes and parameter
placeholders. Nested MongoDB query, update, and aggregation payloads still use
official MongoDB syntax.

## Stored Variable Placeholders

Stored Variables can be used in supported query dialects. For MongoDB JSON
commands, a Stored Variable is referenced with a DBadger placeholder object:

```json
{ "$param": "variableName" }
```

Rules:

- The placeholder object must contain only `$param`.
- The `$param` value must be a string.
- The parameter name must be a valid Stored Variable name: letters or underscore
  first, then letters, numbers, or underscores.
- DBadger replaces the placeholder with the typed Stored Variable value before
  sending the command to MongoDB.
- Stored Variable values preserve their type. Strings become strings, integers
  become numbers, booleans become booleans, JSON variables become JSON objects or
  arrays, and null variables become null.

SQL tabs use named placeholders in query text. DBadger rewrites them to the
driver's bind-marker syntax before execution:

| Engine | Placeholder in editor | Driver bind markers |
|--------|-----------------------|---------------------|
| PostgreSQL | `:name` | `$1`, `$2`, ... |
| MySQL / MariaDB | `:name` | `?`, one bind per occurrence |
| SQLite | `:name` | `?1`, `?2`, ... |
| Azure SQL | `@name` | `@P1`, `@P2`, ... |

Repeated PostgreSQL, SQLite, and Azure SQL placeholder names reuse the same
bound value. MySQL/MariaDB receives a separate positional bind for each
occurrence because the driver marker is positional-only.

MongoDB example:

```json
{
  "collection": "products",
  "operation": "find",
  "filter": {
    "Sku": { "$param": "sku" }
  },
  "limit": 25
}
```

## MongoDB JSON Commands

MongoDB tabs execute a DBadger-specific top-level JSON command document. The
top-level wrapper identifies the MongoDB operation and the payload fields needed
by that operation.

General shape:

```json
{
  "database": "sample_mflix",
  "collection": "movies",
  "operation": "find",
  "filter": {},
  "limit": 25
}
```

Top-level fields:

| Field | Required | Description |
|-------|----------|-------------|
| `database` | No | MongoDB database name. Required only when the connection does not have a default database. |
| `collection` | Operation-dependent | Collection name for collection operations. |
| `operation` | Yes | Operation name. Case-insensitive. |
| `filter` | No | MongoDB filter document. Defaults to `{}` where applicable. |
| `document` | Operation-dependent | Single document payload or `runCommand` command document. |
| `documents` | Operation-dependent | Array of documents for `insertMany`. |
| `update` | Operation-dependent | MongoDB update document for update operations. |
| `replacement` | Operation-dependent | Replacement document for `replaceOne`. |
| `pipeline` | Operation-dependent | Aggregation pipeline array. |
| `limit` | No | Maximum number of documents for `find`. Combined with DBadger's row-limit setting by taking the lower value. |

The nested payloads are official MongoDB syntax. For example, `$regex`,
`$options`, `$gte`, `$in`, `$set`, and aggregation stages such as `$match` and
`$group` are MongoDB operators, not DBadger extensions.

### `find`

Returns matching documents.

```json
{
  "database": "sample_mflix",
  "collection": "movies",
  "operation": "find",
  "filter": {
    "title": {
      "$regex": "matrix",
      "$options": "i"
    }
  },
  "limit": 25
}
```

With a Stored Variable:

```json
{
  "collection": "products",
  "operation": "find",
  "filter": {
    "Sku": {
      "$regex": { "$param": "sku" },
      "$options": "i"
    }
  },
  "limit": 25
}
```

### `findOne`

Returns the first matching document.

```json
{
  "collection": "products",
  "operation": "findOne",
  "filter": {
    "Sku": { "$param": "sku" }
  }
}
```

### `aggregate`

Runs an aggregation pipeline.

```json
{
  "collection": "orders",
  "operation": "aggregate",
  "pipeline": [
    {
      "$match": {
        "status": "paid"
      }
    },
    {
      "$group": {
        "_id": "$customerId",
        "total": { "$sum": "$total" }
      }
    }
  ]
}
```

### `countDocuments`

Counts matching documents.

```json
{
  "collection": "products",
  "operation": "countDocuments",
  "filter": {
    "active": true
  }
}
```

### `insertOne`

Inserts one document.

```json
{
  "collection": "products",
  "operation": "insertOne",
  "document": {
    "Sku": { "$param": "sku" },
    "active": true
  }
}
```

### `insertMany`

Inserts multiple documents.

```json
{
  "collection": "products",
  "operation": "insertMany",
  "documents": [
    {
      "Sku": "SKU-001",
      "active": true
    },
    {
      "Sku": "SKU-002",
      "active": true
    }
  ]
}
```

### `updateOne` and `updateMany`

Updates one or many matching documents.

```json
{
  "collection": "products",
  "operation": "updateOne",
  "filter": {
    "Sku": { "$param": "sku" }
  },
  "update": {
    "$set": {
      "active": false
    }
  }
}
```

Use `updateMany` for all matching documents:

```json
{
  "collection": "products",
  "operation": "updateMany",
  "filter": {
    "category": "legacy"
  },
  "update": {
    "$set": {
      "active": false
    }
  }
}
```

### `replaceOne`

Replaces one matching document.

```json
{
  "collection": "products",
  "operation": "replaceOne",
  "filter": {
    "Sku": { "$param": "sku" }
  },
  "replacement": {
    "Sku": { "$param": "sku" },
    "active": true
  }
}
```

### `deleteOne` and `deleteMany`

Deletes one or many matching documents.

```json
{
  "collection": "products",
  "operation": "deleteOne",
  "filter": {
    "Sku": { "$param": "sku" }
  }
}
```

Use `deleteMany` for all matching documents:

```json
{
  "collection": "products",
  "operation": "deleteMany",
  "filter": {
    "active": false
  }
}
```

### `runCommand`

Runs a database command document against the selected database.

```json
{
  "database": "admin",
  "operation": "runCommand",
  "document": {
    "ping": 1
  }
}
```

## Common MongoDB Filter Examples

Exact string match:

```json
{
  "Sku": "ABC-123"
}
```

Case-insensitive contains match:

```json
{
  "Sku": {
    "$regex": "abc",
    "$options": "i"
  }
}
```

Case-insensitive exact match:

```json
{
  "Sku": {
    "$regex": "^abc$",
    "$options": "i"
  }
}
```

Numeric comparison:

```json
{
  "price": {
    "$gte": 10,
    "$lte": 100
  }
}
```

List membership:

```json
{
  "status": {
    "$in": ["draft", "active"]
  }
}
```
