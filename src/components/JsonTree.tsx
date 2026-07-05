import type { JsonValue } from "../types";

interface JsonTreeProps {
  value: JsonValue;
  depth?: number;
  defaultExpandedDepth?: number;
  label?: string;
}

export function JsonTree({
  value,
  depth = 0,
  defaultExpandedDepth = 1,
  label,
}: JsonTreeProps) {
  if (value === null || typeof value !== "object") {
    return (
      <div className="flex gap-2 text-sm leading-6">
        {label ? <span className="db-text-muted">{label}:</span> : null}
        <span className="db-text-primary">{formatPrimitive(value)}</span>
      </div>
    );
  }

  if (Array.isArray(value)) {
    return (
      <details open={depth < defaultExpandedDepth} className="pl-3">
        <summary className="db-text-secondary cursor-pointer text-sm">
          {label ? `${label}: ` : ""}
          [{value.length}]
        </summary>
        <div className="mt-2 space-y-2 border-l border-[color:var(--db-border-strong)] pl-4">
          {value.map((item, index) => (
            <JsonTree
              key={`${label ?? "item"}-${index}`}
              value={item}
              depth={depth + 1}
              defaultExpandedDepth={defaultExpandedDepth}
              label={`${index}`}
            />
          ))}
        </div>
      </details>
    );
  }

  const entries = Object.entries(value);
  return (
    <details open={depth < defaultExpandedDepth} className="pl-3">
      <summary className="db-text-secondary cursor-pointer text-sm">
        {label ? `${label}: ` : ""}
        {"{"}
        {entries.length}
        {"}"}
      </summary>
      <div className="mt-2 space-y-2 border-l border-[color:var(--db-border-strong)] pl-4">
        {entries.map(([key, child]) => (
          <JsonTree
            key={key}
            value={child}
            depth={depth + 1}
            defaultExpandedDepth={defaultExpandedDepth}
            label={key}
          />
        ))}
      </div>
    </details>
  );
}

function formatPrimitive(value: JsonValue) {
  if (typeof value === "string") {
    return `"${value}"`;
  }

  return String(value);
}
