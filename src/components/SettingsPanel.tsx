import type { PropsWithChildren } from "react";

import type {
  AppSettings,
  EditorWordWrapMode,
  TabSwitchingMode,
} from "../types";

interface SettingsPanelProps {
  open: boolean;
  settings: AppSettings;
  saving: boolean;
  onClose: () => void;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onReset: () => void;
}

export function SettingsPanel({
  open,
  settings,
  saving,
  onClose,
  onUpdate,
  onReset,
}: SettingsPanelProps) {
  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50 flex bg-slate-950/80 backdrop-blur-sm">
      <div className="m-auto flex h-[min(760px,88vh)] w-[min(880px,92vw)] flex-col overflow-hidden rounded-[28px] border border-slate-800 bg-[#0c1321] shadow-[0_40px_120px_rgba(0,0,0,0.6)]">
        <header className="border-b border-slate-800 px-6 py-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-300/70">
                Preferences
              </p>
              <h2 className="mt-2 font-display text-2xl text-slate-50">Settings</h2>
              <p className="mt-1 max-w-2xl text-sm text-slate-400">
                Stored locally in `AppConfig/dbadger/settings.json` and applied to
                the desktop workspace.
              </p>
            </div>
            <button
              type="button"
              className="rounded-full border border-slate-700 px-4 py-2 text-sm text-slate-300 transition hover:border-slate-500 hover:text-white"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </header>

        <div className="grid min-h-0 flex-1 gap-6 overflow-auto px-6 py-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="space-y-6">
            <SettingsSection
              eyebrow="Tabs"
              title="Keyboard tab switching"
              description="Choose how DBadger should move between query tabs when you press Ctrl+Tab or Cmd+Tab."
            >
              <OptionGrid<TabSwitchingMode>
                value={settings.tabSwitchingMode}
                disabled={saving}
                options={[
                  {
                    value: "cycle",
                    title: "Cycle in order",
                    description:
                      "Move through open tabs from left to right, then wrap.",
                  },
                  {
                    value: "lastViewed",
                    title: "Jump to previous tab",
                    description:
                      "Swap back to the most recently focused tab, similar to app switching.",
                  },
                ]}
                onChange={(tabSwitchingMode) => onUpdate({ tabSwitchingMode })}
              />
            </SettingsSection>

            <SettingsSection
              eyebrow="Editor"
              title="Monaco display"
              description="Keep editor preferences in one place so later execution and navigation work can reuse the same settings state."
            >
              <OptionGrid<EditorWordWrapMode>
                value={settings.editorWordWrap}
                disabled={saving}
                options={[
                  {
                    value: "off",
                    title: "No wrap",
                    description:
                      "Preserve long lines and rely on horizontal scrolling.",
                  },
                  {
                    value: "on",
                    title: "Wrap long lines",
                    description:
                      "Fold wide queries inside the editor viewport.",
                  },
                ]}
                onChange={(editorWordWrap) => onUpdate({ editorWordWrap })}
              />
            </SettingsSection>

            <SettingsSection
              eyebrow="Results"
              title="Column headers"
              description="Choose whether to show data-type annotations below column names in SQL result tables."
            >
              <OptionGrid<"show" | "hide">
                value={settings.showColumnTypes ? "show" : "hide"}
                disabled={saving}
                options={[
                  {
                    value: "show",
                    title: "Show data types",
                    description:
                      "Display the column type and nullability under each header.",
                  },
                  {
                    value: "hide",
                    title: "Hide data types",
                    description:
                      "Keep headers compact with just the column name.",
                  },
                ]}
                onChange={(v) => onUpdate({ showColumnTypes: v === "show" })}
              />
            </SettingsSection>

            <SettingsSection
              eyebrow="Results"
              title="Row limit"
              description="Cap the number of rows returned from each query to keep the UI responsive."
            >
              <OptionGrid<string>
                value={String(settings.queryRowLimit)}
                disabled={saving}
                options={[
                  {
                    value: "500",
                    title: "500 rows",
                    description: "Lightweight preview for large tables.",
                  },
                  {
                    value: "1000",
                    title: "1,000 rows",
                    description: "Default balance of data and performance.",
                  },
                  {
                    value: "5000",
                    title: "5,000 rows",
                    description: "Larger result sets for analysis queries.",
                  },
                  {
                    value: "10000",
                    title: "10,000 rows",
                    description: "Maximum row count before virtualisation.",
                  },
                ]}
                onChange={(v) => onUpdate({ queryRowLimit: Number(v) })}
              />
            </SettingsSection>
          </div>

          <aside className="space-y-4 rounded-[24px] border border-slate-800 bg-slate-950/70 p-5">
            <h3 className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
              Workspace
            </h3>
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-sm text-slate-400">
              <p>Changes save immediately after you select an option.</p>
              <p>
                The tab-switching preference applies immediately to keyboard
                navigation in the editor and workspace.
              </p>
            </div>
            <button
              type="button"
              className="db-button-secondary w-full"
              disabled={saving}
              onClick={onReset}
            >
              Reset defaults
            </button>
          </aside>
        </div>
      </div>
    </div>
  );
}

function SettingsSection({
  eyebrow,
  title,
  description,
  children,
}: PropsWithChildren<{
  eyebrow: string;
  title: string;
  description: string;
}>) {
  return (
    <section className="rounded-[24px] border border-slate-800 bg-slate-950/55 p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-slate-500">
        {eyebrow}
      </p>
      <h3 className="mt-2 font-display text-xl text-slate-100">{title}</h3>
      <p className="mt-2 max-w-2xl text-sm text-slate-400">{description}</p>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function OptionGrid<Value extends string>({
  value,
  disabled,
  options,
  onChange,
}: {
  value: Value;
  disabled: boolean;
  options: { value: Value; title: string; description: string }[];
  onChange: (value: Value) => void;
}) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {options.map((option) => {
        const selected = option.value === value;

        return (
          <button
            key={option.value}
            type="button"
            className={`rounded-[22px] border p-4 text-left transition ${
              selected
                ? "border-amber-300/60 bg-amber-400/10"
                : "border-slate-800 bg-slate-900/70 hover:border-slate-700"
            }`}
            disabled={disabled || selected}
            onClick={() => onChange(option.value)}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-slate-100">{option.title}</div>
                <p className="mt-2 text-sm text-slate-400">{option.description}</p>
              </div>
              <span
                className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs ${
                  selected
                    ? "border-amber-300/70 bg-amber-300/20 text-amber-100"
                    : "border-slate-700 text-transparent"
                }`}
              >
                •
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}
