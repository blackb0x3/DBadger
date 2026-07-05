import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import diagnosticsLogsSource from "../src/components/DiagnosticsLogsToolWindow.tsx?raw";
import queryHistorySource from "../src/components/QueryHistoryToolWindow.tsx?raw";
import snippetsSource from "../src/components/SnippetsToolWindow.tsx?raw";
import storedVariablesSource from "../src/components/StoredVariablesToolWindow.tsx?raw";
import tableResultsSource from "../src/components/results/TableResultsView.tsx?raw";
import { APP_COLOR_SCHEME_OPTIONS } from "../src/lib/appearance";
import type { AppColorScheme } from "../src/types";

const REQUIRED_THEME_TOKENS = [
  "--db-bg",
  "--db-shell-bg",
  "--db-header-bg",
  "--db-panel-bg",
  "--db-panel-soft-bg",
  "--db-panel-muted-bg",
  "--db-panel-elevated-bg",
  "--db-input-bg",
  "--db-select-option-bg",
  "--db-overlay-bg",
  "--db-border-strong",
  "--db-border-subtle",
  "--db-border-hover",
  "--db-text-primary",
  "--db-text-secondary",
  "--db-text-muted",
  "--db-text-subtle",
  "--db-text-kicker",
  "--db-accent",
  "--db-accent-border",
  "--db-accent-text",
  "--db-accent-soft-bg",
  "--db-accent-muted-bg",
  "--db-success",
  "--db-success-bg",
  "--db-info",
  "--db-info-bg",
  "--db-warning",
  "--db-warning-bg",
  "--db-danger",
  "--db-danger-bg",
  "--db-status-neutral",
  "--db-status-neutral-bg",
  "--db-surface-hover",
  "--db-surface-selected",
  "--db-scrollbar",
  "--db-shadow-strong",
  "--db-shadow-soft",
  "--db-editor-bg",
  "--db-editor-line-highlight-bg",
  "--db-editor-selection-bg",
  "--db-editor-inactive-selection-bg",
  "--db-editor-cursor",
  "--db-editor-indent-guide",
  "--db-editor-indent-guide-active",
  "--db-editor-keyword",
  "--db-editor-identifier",
  "--db-editor-string",
  "--db-editor-number",
  "--db-editor-variable",
] as const;

const LIGHT_SCHEMES: AppColorScheme[] = [
  "visual-studio-light",
  "jetbrains-light",
];

type ThemeTokens = Record<string, string>;
type Rgba = {
  r: number;
  g: number;
  b: number;
  a: number;
};

function parseThemeTokens() {
  const themes = new Map<AppColorScheme, ThemeTokens>();
  const stylesCss = readFileSync("src/styles.css", "utf8");
  const themeBlockPattern =
    /(?::root,\s*)?:root\[data-app-theme="([^"]+)"\]\s*\{([^}]*)\}/g;

  for (const match of stylesCss.matchAll(themeBlockPattern)) {
    const scheme = match[1] as AppColorScheme;
    const body = match[2] ?? "";
    const tokens: ThemeTokens = {};

    for (const declaration of body.matchAll(/(--db-[\w-]+):\s*([^;]+);/g)) {
      tokens[declaration[1] ?? ""] = (declaration[2] ?? "").trim();
    }

    themes.set(scheme, tokens);
  }

  return themes;
}

function requiredToken(tokens: ThemeTokens, token: string) {
  const value = tokens[token];
  if (!value) {
    throw new Error(`Missing theme token ${token}`);
  }
  return value;
}

function parseColor(value: string): Rgba {
  const hex = value.match(/^#([0-9a-fA-F]{6})$/);
  if (hex) {
    const raw = hex[1] ?? "";
    return {
      r: Number.parseInt(raw.slice(0, 2), 16),
      g: Number.parseInt(raw.slice(2, 4), 16),
      b: Number.parseInt(raw.slice(4, 6), 16),
      a: 1,
    };
  }

  const rgba = value.match(/^rgba?\(([^)]+)\)$/);
  if (rgba) {
    const parts = (rgba[1] ?? "").split(",").map((part) => part.trim());
    return {
      r: Number(parts[0]),
      g: Number(parts[1]),
      b: Number(parts[2]),
      a: parts[3] === undefined ? 1 : Number(parts[3]),
    };
  }

  throw new Error(`Unsupported color value in contrast test: ${value}`);
}

function compositeOver(foreground: Rgba, background: Rgba): Rgba {
  const alpha = foreground.a + background.a * (1 - foreground.a);
  return {
    r:
      (foreground.r * foreground.a +
        background.r * background.a * (1 - foreground.a)) /
      alpha,
    g:
      (foreground.g * foreground.a +
        background.g * background.a * (1 - foreground.a)) /
      alpha,
    b:
      (foreground.b * foreground.a +
        background.b * background.a * (1 - foreground.a)) /
      alpha,
    a: alpha,
  };
}

function relativeLuminance(color: Rgba) {
  const channels = [color.r, color.g, color.b].map((channel) => {
    const normalized = channel / 255;
    return normalized <= 0.03928
      ? normalized / 12.92
      : ((normalized + 0.055) / 1.055) ** 2.4;
  });

  return (
    0.2126 * (channels[0] ?? 0) +
    0.7152 * (channels[1] ?? 0) +
    0.0722 * (channels[2] ?? 0)
  );
}

function contrastRatio(foreground: Rgba, background: Rgba) {
  const foregroundLuminance = relativeLuminance(foreground);
  const backgroundLuminance = relativeLuminance(background);
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

function assertContrast(
  tokens: ThemeTokens,
  foregroundToken: string,
  backgroundToken: string,
  minimum: number,
) {
  const panelBackground = parseColor(requiredToken(tokens, "--db-panel-bg"));
  const foreground = compositeOver(
    parseColor(requiredToken(tokens, foregroundToken)),
    panelBackground,
  );
  const background = compositeOver(
    parseColor(requiredToken(tokens, backgroundToken)),
    panelBackground,
  );

  expect(
    contrastRatio(foreground, background),
    `${foregroundToken} on ${backgroundToken}`,
  ).toBeGreaterThanOrEqual(minimum);
}

describe("theme color tokens", () => {
  it("defines the same semantic token surface for every app color scheme", () => {
    const themes = parseThemeTokens();

    expect(Array.from(themes.keys()).sort()).toEqual(
      APP_COLOR_SCHEME_OPTIONS.map((option) => option.value).sort(),
    );

    for (const option of APP_COLOR_SCHEME_OPTIONS) {
      const tokens = themes.get(option.value);
      expect(tokens, option.value).toBeDefined();

      for (const token of REQUIRED_THEME_TOKENS) {
        expect(tokens?.[token], `${option.value} ${token}`).toBeTruthy();
      }
    }
  });

  it("keeps light scheme text readable against its associated backgrounds", () => {
    const themes = parseThemeTokens();

    for (const scheme of LIGHT_SCHEMES) {
      const tokens = themes.get(scheme);
      expect(tokens, scheme).toBeDefined();
      if (!tokens) {
        continue;
      }

      for (const textToken of [
        "--db-text-primary",
        "--db-text-secondary",
        "--db-text-muted",
        "--db-text-subtle",
        "--db-text-kicker",
      ]) {
        assertContrast(tokens, textToken, "--db-panel-bg", 4.5);
        assertContrast(tokens, textToken, "--db-panel-soft-bg", 4.5);
        assertContrast(tokens, textToken, "--db-panel-muted-bg", 4.5);
      }

      for (const [foregroundToken, backgroundToken] of [
        ["--db-status-neutral", "--db-status-neutral-bg"],
        ["--db-info", "--db-info-bg"],
        ["--db-success", "--db-success-bg"],
        ["--db-warning", "--db-warning-bg"],
        ["--db-danger", "--db-danger-bg"],
      ] as const) {
        assertContrast(tokens, foregroundToken, backgroundToken, 4.5);
      }
    }
  });

  it("keeps hard-coded component color escapes out of themed surfaces", () => {
    const themedSources = [
      diagnosticsLogsSource,
      queryHistorySource,
      snippetsSource,
      storedVariablesSource,
      tableResultsSource,
    ].join("\n");

    expect(themedSources).not.toMatch(
      /\b(?:bg|text)-(?:emerald|rose|slate|sky|amber)-\d+/,
    );
    expect(themedSources).not.toContain("var(--db-border)");
    expect(themedSources).not.toMatch(/shadow-\[[^\]]*rgba/);
  });
});
