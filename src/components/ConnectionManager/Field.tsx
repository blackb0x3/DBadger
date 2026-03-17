import type { ReactNode } from "react";

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="db-text-muted mb-2 block text-xs font-semibold uppercase tracking-[0.2em]">
        {label}
      </span>
      {children}
    </label>
  );
}
