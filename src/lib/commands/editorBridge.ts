import type { editor } from "monaco-editor";

import type { EditorCommandBridge } from "./types";

const EDITOR_COMMAND_SOURCE = "dbadger-menu";

export function createMonacoEditorBridge(options: {
  getEditor: () => editor.IStandaloneCodeEditor | null;
  getQuery: () => string | undefined;
  onRun: (query: string) => void;
}): EditorCommandBridge {
  const { getEditor, getQuery, onRun } = options;

  return {
    hasSelection: () => hasEditorSelection(getEditor()),
    undo: () => triggerEditorCommand(getEditor(), "undo"),
    redo: () => triggerEditorCommand(getEditor(), "redo"),
    cut: () => triggerEditorCommand(getEditor(), "editor.action.clipboardCutAction"),
    copy: () => triggerEditorCommand(getEditor(), "editor.action.clipboardCopyAction"),
    paste: () => triggerEditorCommand(getEditor(), "editor.action.clipboardPasteAction"),
    deleteSelection: () => deleteEditorSelection(getEditor()),
    selectAll: () => triggerEditorCommand(getEditor(), "editor.action.selectAll"),
    find: () => triggerEditorCommand(getEditor(), "actions.find"),
    replace: () =>
      triggerEditorCommand(getEditor(), "editor.action.startFindReplaceAction"),
    runSelectionOrQuery: () => {
      const query = resolveQueryToRun(getEditor(), getQuery() ?? "");

      if (query.trim().length === 0) {
        return;
      }

      onRun(query);
    },
  };
}

export function hasEditorSelection(
  editorInstance: editor.IStandaloneCodeEditor | null,
) {
  const selection = editorInstance?.getSelection();
  const model = editorInstance?.getModel();

  return Boolean(selection && model && !selection.isEmpty());
}

export function resolveQueryToRun(
  editorInstance: editor.IStandaloneCodeEditor | null,
  fallbackQuery: string,
) {
  const selection = editorInstance?.getSelection();
  const model = editorInstance?.getModel();

  if (selection && model && !selection.isEmpty()) {
    const selectedQuery = model.getValueInRange(selection).trim();

    if (selectedQuery.length > 0) {
      return selectedQuery;
    }
  }

  return editorInstance?.getValue() ?? fallbackQuery;
}

function triggerEditorCommand(
  editorInstance: editor.IStandaloneCodeEditor | null,
  commandId: string,
) {
  if (!editorInstance) {
    return;
  }

  editorInstance.focus();
  editorInstance.trigger(EDITOR_COMMAND_SOURCE, commandId, null);
}

function deleteEditorSelection(editorInstance: editor.IStandaloneCodeEditor | null) {
  if (!editorInstance) {
    return;
  }

  const model = editorInstance.getModel();
  const selections = editorInstance.getSelections();

  if (!model || !selections || selections.length === 0) {
    return;
  }

  const nonEmptySelections = selections.filter((selection) => !selection.isEmpty());

  if (nonEmptySelections.length === 0) {
    return;
  }

  editorInstance.focus();
  editorInstance.executeEdits(
    EDITOR_COMMAND_SOURCE,
    nonEmptySelections.map((selection) => ({
      range: selection,
      text: "",
      forceMoveMarkers: true,
    })),
  );
}
