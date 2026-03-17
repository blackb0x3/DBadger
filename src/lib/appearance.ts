import type {
  AppColorScheme,
  EditorColorScheme,
} from "../types";

export interface AppearanceOption {
  value: AppColorScheme | EditorColorScheme;
  title: string;
  description: string;
}

export const APP_THEME_ATTRIBUTE = "data-app-theme";

export const APP_COLOR_SCHEME_OPTIONS: AppearanceOption[] = [
  {
    value: "dbadger-dark",
    title: "DBadger Dark",
    description: "The current DBadger palette with warm amber accents.",
  },
  {
    value: "visual-studio-dark",
    title: "Visual Studio Dark",
    description: "A cool dark scheme inspired by the classic Visual Studio shell.",
  },
  {
    value: "visual-studio-light",
    title: "Visual Studio Light",
    description: "A bright neutral scheme modeled after Visual Studio's light UI.",
  },
  {
    value: "jetbrains-darcula",
    title: "JetBrains Darcula",
    description: "A graphite dark scheme based on the Darcula family used by JetBrains IDEs.",
  },
  {
    value: "jetbrains-light",
    title: "JetBrains Light",
    description: "A clean high-contrast light scheme similar to modern JetBrains light IDEs.",
  },
];

export const EDITOR_COLOR_SCHEME_OPTIONS: AppearanceOption[] = [
  {
    value: "dbadger-dark",
    title: "DBadger Dark",
    description: "A DBadger-tuned Monaco theme for SQL, JSON, and Cypher editors.",
  },
  {
    value: "visual-studio-dark",
    title: "Visual Studio Dark",
    description: "A Visual Studio-style dark editor with cooler highlights.",
  },
  {
    value: "visual-studio-light",
    title: "Visual Studio Light",
    description: "A Visual Studio-style light editor for brighter workspaces.",
  },
  {
    value: "jetbrains-darcula",
    title: "JetBrains Darcula",
    description: "A JetBrains-inspired Darcula editor theme with restrained contrast.",
  },
  {
    value: "jetbrains-light",
    title: "JetBrains Light",
    description: "A JetBrains-style light editor theme with soft neutral surfaces.",
  },
];

export function isAppColorScheme(value: string | undefined): value is AppColorScheme {
  return APP_COLOR_SCHEME_OPTIONS.some((option) => option.value === value);
}

export function isEditorColorScheme(
  value: string | undefined,
): value is EditorColorScheme {
  return EDITOR_COLOR_SCHEME_OPTIONS.some((option) => option.value === value);
}

export function getAppColorSchemeOption(value: AppColorScheme | EditorColorScheme) {
  return APP_COLOR_SCHEME_OPTIONS.find((option) => option.value === value);
}

export function getEditorColorSchemeOption(
  value: AppColorScheme | EditorColorScheme,
) {
  return EDITOR_COLOR_SCHEME_OPTIONS.find((option) => option.value === value);
}

export function getMonacoThemeName(scheme: EditorColorScheme) {
  return scheme;
}
