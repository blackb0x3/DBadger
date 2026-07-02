# Diagnostics / Logs Tool Window

Use Plan mode. Design a Diagnostics / Logs tool window for inspecting safe frontend/backend workflow events from DBadger's existing logging paths.

Focus on filtering by level/source/workflow, copying sanitized entries, clearing visible entries, and surfacing recent IPC, settings, connection, schema, query, export, Monaco, and tool-window events. Do not introduce direct `console.*` logging or leak passwords, tokens, raw queries, file contents, replacement text, or full connection URLs.
