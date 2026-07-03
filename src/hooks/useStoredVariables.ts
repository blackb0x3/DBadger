import { useCallback, useEffect, useState } from "react";

import type { StoredVariableSaveRequest } from "../components/StoredVariablesToolWindow";
import {
  invokeDeleteSecretVariable,
  invokeSetSecretVariable,
} from "../lib/ipc";
import { logger } from "../lib/logger";
import type { AppSettingsSaveOptions } from "../lib/settings";
import {
  defaultValueForVariableType,
  loadProjectVariables,
  makeStoredVariable,
  saveProjectVariables,
} from "../lib/variables";
import type {
  AppSettings,
  AppToast,
  QueryTab,
  StoredVariable,
  StoredVariableScope,
  WorkspaceProject,
} from "../types";

interface UseStoredVariablesOptions {
  activeProject?: WorkspaceProject;
  appVariables: StoredVariable[];
  transformSettings: (
    transform: (current: AppSettings) => AppSettings,
    options?: AppSettingsSaveOptions,
  ) => void;
  pushToast: (toast: Omit<AppToast, "id">) => void;
}

interface StoredVariablesTabContext {
  activeTab?: QueryTab;
  updateTab: (tabId: string, patch: Partial<QueryTab>) => void;
}

export function useStoredVariables({
  activeProject,
  appVariables,
  transformSettings,
  pushToast,
}: UseStoredVariablesOptions) {
  const [projectVariables, setProjectVariables] = useState<StoredVariable[]>([]);
  const [sessionVariables, setSessionVariables] = useState<StoredVariable[]>([]);

  useEffect(() => {
    let cancelled = false;

    if (!activeProject) {
      setProjectVariables([]);
      return;
    }

    logger.info("variables.project.load.start", {
      variableCount: 0,
    });
    void loadProjectVariables(activeProject.rootPath)
      .then((variables) => {
        if (cancelled) {
          return;
        }
        setProjectVariables(variables);
        logger.info("variables.project.load.success", {
          variableCount: variables.length,
          secretCount: variables.filter((variable) => variable.isSecret).length,
        });
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        setProjectVariables([]);
        logger.warn("variables.project.load.failed", {
          errorName: error instanceof Error ? error.name : typeof error,
        });
        pushToast({
          tone: "error",
          title: "Could not load project variables",
          message: error instanceof Error ? error.message : "Unable to read project variables.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [activeProject, pushToast]);

  const replaceVariablesForScope = useCallback(async (
    scope: StoredVariableScope,
    variables: StoredVariable[],
    tabContext?: StoredVariablesTabContext,
  ) => {
    if (scope === "app") {
      transformSettings((current) => ({
        ...current,
        variables: {
          ...current.variables,
          app: variables,
        },
      }), { reason: "settings" });
      return;
    }

    if (scope === "project") {
      if (!activeProject) {
        throw new Error("Open a project before saving project variables.");
      }
      await saveProjectVariables(activeProject.rootPath, variables);
      setProjectVariables(variables);
      return;
    }

    if (scope === "tab") {
      if (!tabContext?.activeTab) {
        throw new Error("Open a tab before saving tab variables.");
      }
      tabContext.updateTab(tabContext.activeTab.id, { variables });
      return;
    }

    setSessionVariables(variables);
  }, [activeProject, transformSettings]);

  const getVariablesForScope = useCallback((
    scope: StoredVariableScope,
    activeTab?: QueryTab,
  ) => {
    switch (scope) {
      case "app":
        return appVariables;
      case "project":
        return projectVariables;
      case "tab":
        return activeTab?.variables ?? [];
      case "session":
        return sessionVariables;
    }
  }, [
    appVariables,
    projectVariables,
    sessionVariables,
  ]);

  const saveVariable = useCallback(async (
    request: StoredVariableSaveRequest,
    tabContext?: StoredVariablesTabContext,
  ) => {
    const existing = request.existing;
    if (request.isSecret && !existing?.isSecret && request.secretValue === undefined) {
      throw new Error("Enter a secret value.");
    }

    const variable = makeStoredVariable({
      id: existing?.id,
      name: request.name,
      scope: request.scope,
      type: request.type,
      isSecret: request.isSecret,
      value: request.value ?? defaultValueForVariableType(request.type),
      keychainRef:
        request.isSecret && existing?.isSecret
          ? existing.keychainRef
          : undefined,
      description: request.description,
    });

    if (variable.isSecret && request.secretValue !== undefined) {
      await invokeSetSecretVariable(variable.keychainRef, request.secretValue);
    }

    if (
      existing?.isSecret &&
      (!variable.isSecret || existing.keychainRef !== variable.keychainRef)
    ) {
      await invokeDeleteSecretVariable(existing.keychainRef);
    }

    const sourceVariables = getVariablesForScope(
      request.scope,
      tabContext?.activeTab,
    );
    const nextVariables = upsertVariable(sourceVariables, variable);
    await replaceVariablesForScope(request.scope, nextVariables, tabContext);

    if (existing && existing.scope !== request.scope) {
      await replaceVariablesForScope(
        existing.scope,
        getVariablesForScope(existing.scope, tabContext?.activeTab).filter(
          (entry) => entry.id !== existing.id,
        ),
        tabContext,
      );
    }

    logger.info("variables.saved", {
      scope: request.scope,
      variableCount: nextVariables.length,
      secretCount: nextVariables.filter((entry) => entry.isSecret).length,
    });
  }, [getVariablesForScope, replaceVariablesForScope]);

  const deleteVariable = useCallback(async (
    variable: StoredVariable,
    tabContext?: StoredVariablesTabContext,
  ) => {
    if (variable.isSecret) {
      await invokeDeleteSecretVariable(variable.keychainRef);
    }

    const nextVariables = getVariablesForScope(
      variable.scope,
      tabContext?.activeTab,
    ).filter((entry) => entry.id !== variable.id);
    await replaceVariablesForScope(variable.scope, nextVariables, tabContext);
    logger.info("variables.deleted", {
      scope: variable.scope,
      variableCount: nextVariables.length,
      secretCount: nextVariables.filter((entry) => entry.isSecret).length,
    });
  }, [getVariablesForScope, replaceVariablesForScope]);

  const createMissingVariables = useCallback(async (
    scope: StoredVariableScope,
    names: string[],
    tabContext?: StoredVariablesTabContext,
  ) => {
    const existingVariables = getVariablesForScope(scope, tabContext?.activeTab);
    const existingNames = new Set(existingVariables.map((variable) => variable.name));
    const created = names
      .filter((name) => !existingNames.has(name))
      .map((name) =>
        makeStoredVariable({
          name,
          scope,
          type: "string",
          isSecret: false,
          value: "",
        }),
      );

    if (created.length === 0) {
      return;
    }

    const nextVariables = [...existingVariables, ...created];
    await replaceVariablesForScope(scope, nextVariables, tabContext);
    logger.info("variables.missing.created", {
      scope,
      variableCount: nextVariables.length,
      missingParameterCount: created.length,
      secretCount: nextVariables.filter((entry) => entry.isSecret).length,
    });
  }, [getVariablesForScope, replaceVariablesForScope]);

  return {
    projectVariables,
    sessionVariables,
    saveVariable,
    deleteVariable,
    createMissingVariables,
  };
}

function upsertVariable(
  variables: StoredVariable[],
  variable: StoredVariable,
): StoredVariable[] {
  const withoutExisting = variables.filter((entry) => entry.id !== variable.id);
  const withoutNameConflict = withoutExisting.filter(
    (entry) => entry.name !== variable.name,
  );

  return [...withoutNameConflict, variable];
}
