import { describe, expect, it, vi } from "vitest";
import type { editor } from "monaco-editor";

import {
  createMonacoEditorBridge,
  hasEditorSelection,
  resolveQueryToRun,
} from "../lib/commands/editorBridge";

function makeSelection(empty = false) {
  return {
    startLineNumber: 1,
    startColumn: 1,
    endLineNumber: 1,
    endColumn: empty ? 1 : 5,
    isEmpty: () => empty,
  };
}

function makeEditor(options?: {
  selectionEmpty?: boolean;
  selectedText?: string;
  value?: string;
  multiSelections?: Array<ReturnType<typeof makeSelection>>;
}) {
  const selection = makeSelection(options?.selectionEmpty ?? false);
  const model = {
    getValueInRange: vi.fn().mockReturnValue(options?.selectedText ?? "select 2;"),
  };

  return {
    focus: vi.fn(),
    trigger: vi.fn(),
    executeEdits: vi.fn(),
    getModel: vi.fn().mockReturnValue(model),
    getSelection: vi.fn().mockReturnValue(selection),
    getSelections: vi
      .fn()
      .mockReturnValue(options?.multiSelections ?? [selection]),
    getValue: vi.fn().mockReturnValue(options?.value ?? "select 1;"),
  } as unknown as editor.IStandaloneCodeEditor;
}

describe("editor bridge", () => {
  it("detects whether the editor has a non-empty selection", () => {
    expect(hasEditorSelection(makeEditor({ selectionEmpty: false }))).toBe(true);
    expect(hasEditorSelection(makeEditor({ selectionEmpty: true }))).toBe(false);
    expect(hasEditorSelection(null)).toBe(false);
  });

  it("resolves run text from the selection before falling back to the editor value", () => {
    expect(
      resolveQueryToRun(
        makeEditor({ selectionEmpty: false, selectedText: " select 2; ", value: "select 1;" }),
        "fallback",
      ),
    ).toBe("select 2;");

    expect(
      resolveQueryToRun(
        makeEditor({ selectionEmpty: true, value: "select 1;" }),
        "fallback",
      ),
    ).toBe("select 1;");
  });

  it("routes Monaco actions through trigger and executes delete edits for selections", () => {
    const nonEmptySelection = makeSelection(false);
    const emptySelection = makeSelection(true);
    const editorInstance = makeEditor({
      multiSelections: [nonEmptySelection, emptySelection],
    });
    const onRun = vi.fn();
    const bridge = createMonacoEditorBridge({
      getEditor: () => editorInstance,
      getQuery: () => "select fallback;",
      onRun,
    });

    bridge.undo();
    bridge.find();
    bridge.replace();
    bridge.deleteSelection();
    bridge.runSelectionOrQuery();

    expect(editorInstance.focus).toHaveBeenCalledTimes(4);
    expect(editorInstance.trigger).toHaveBeenNthCalledWith(
      1,
      "dbadger-menu",
      "undo",
      null,
    );
    expect(editorInstance.trigger).toHaveBeenNthCalledWith(
      2,
      "dbadger-menu",
      "actions.find",
      null,
    );
    expect(editorInstance.trigger).toHaveBeenNthCalledWith(
      3,
      "dbadger-menu",
      "editor.action.startFindReplaceAction",
      null,
    );
    expect(editorInstance.executeEdits).toHaveBeenCalledWith("dbadger-menu", [
      {
        range: nonEmptySelection,
        text: "",
        forceMoveMarkers: true,
      },
    ]);
    expect(onRun).toHaveBeenCalledWith("select 2;");
  });
});
