import type { Monaco } from "@monaco-editor/react";

let didInit = false;

export function configureMonaco(monaco: Monaco) {
  if (didInit) {
    return;
  }

  didInit = true;

  monaco.languages.json.jsonDefaults.setDiagnosticsOptions({
    validate: true,
    allowComments: false,
    trailingCommas: "error",
    schemaValidation: "error",
    comments: "error",
  });

  monaco.languages.register({ id: "cypher" });
  monaco.languages.setMonarchTokensProvider("cypher", {
    tokenizer: {
      root: [
        [
          /\b(MATCH|OPTIONAL|WHERE|RETURN|WITH|ORDER|BY|LIMIT|SKIP|CREATE|MERGE|DELETE|DETACH|SET|REMOVE|UNWIND|CALL|YIELD|AS|AND|OR|NOT|IN|DISTINCT|UNION)\b/,
          "keyword",
        ],
        [/\b(true|false|null)\b/, "constant.language"],
        [/\$[a-zA-Z_][\w]*/, "variable"],
        [/[a-zA-Z_][\w]*/, "identifier"],
        [/"([^"\\]|\\.)*$/, "string.invalid"],
        [/"/, { token: "string.quote", bracket: "@open", next: "@string" }],
        [/'([^'\\]|\\.)*$/, "string.invalid"],
        [/'/, { token: "string.quote", bracket: "@open", next: "@sstring" }],
        [/\d+(\.\d+)?/, "number"],
        [/[{}()[\]]/, "@brackets"],
        [/[,.]/, "delimiter"],
        [/[+\-*/=<>!:%]/, "operator"],
      ],
      string: [
        [/[^\\"]+/, "string"],
        [/\\./, "string.escape"],
        [/"/, { token: "string.quote", bracket: "@close", next: "@pop" }],
      ],
      sstring: [
        [/[^\\']+/, "string"],
        [/\\./, "string.escape"],
        [/'/, { token: "string.quote", bracket: "@close", next: "@pop" }],
      ],
    },
  });

  monaco.editor.defineTheme("dbadger-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [
      { token: "keyword", foreground: "f2b36f" },
      { token: "identifier", foreground: "cdd9f1" },
      { token: "string", foreground: "8ccf7e" },
      { token: "number", foreground: "79c7ff" },
      { token: "variable", foreground: "ff8aa0" },
    ],
    colors: {
      "editor.background": "#111726",
      "editor.lineHighlightBackground": "#1a2236",
      "editor.selectionBackground": "#2d436e",
      "editor.inactiveSelectionBackground": "#20314d",
      "editorCursor.foreground": "#f6f7fb",
      "editorIndentGuide.background1": "#22304b",
      "editorIndentGuide.activeBackground1": "#34517f",
    },
  });
}
