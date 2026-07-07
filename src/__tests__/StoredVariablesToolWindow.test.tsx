// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StoredVariablesToolWindow } from "../components/StoredVariablesToolWindow";
import type { StoredVariable } from "../types";

function variable(overrides?: Partial<StoredVariable>): StoredVariable {
  return {
    id: "variable-1",
    name: "account_id",
    scope: "app",
    type: "string",
    isSecret: false,
    value: "acct_123",
    updatedAt: "2026-07-03T00:00:00.000Z",
    ...overrides,
  } as StoredVariable;
}

function renderWindow(
  overrides?: Partial<Parameters<typeof StoredVariablesToolWindow>[0]>,
) {
  const props = {
    appVariables: [],
    projectVariables: [],
    sessionVariables: [],
    projectAvailable: true,
    onSaveVariable: vi.fn().mockResolvedValue(undefined),
    onDeleteVariable: vi.fn().mockResolvedValue(undefined),
    onCreateMissing: vi.fn().mockResolvedValue(undefined),
    onNotify: vi.fn(),
    ...overrides,
  };

  return {
    props,
    view: render(<StoredVariablesToolWindow {...props} />),
  };
}

describe("StoredVariablesToolWindow", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows structured keychain errors when saving a secret variable fails", async () => {
    const { props } = renderWindow({
      onSaveVariable: vi.fn().mockRejectedValue({
        code: "keychain",
        message: "Secret Service is unavailable.",
      }),
    });

    fireEvent.click(screen.getByRole("button", { name: /add parameter/i }));
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "api_token" },
    });
    fireEvent.click(
      screen.getByLabelText(/treat as a secret on this machine/i),
    );
    fireEvent.change(screen.getByLabelText("Secret value"), {
      target: { value: "super-secret" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(screen.getByText("Secret Service is unavailable.")).toBeTruthy(),
    );
    expect(props.onSaveVariable).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "api_token",
        isSecret: true,
        secretValue: "super-secret",
      }),
    );
  });

  it("confirms before deleting variables", async () => {
    const appVariable = variable();
    const { props } = renderWindow({ appVariables: [appVariable] });

    fireEvent.click(screen.getByRole("button", { name: "App" }));
    fireEvent.click(screen.getByTitle("Delete variable"));

    expect(
      screen.getByRole("dialog", { name: "Remove parameter permanently?" }),
    ).toBeTruthy();
    expect(screen.getByText(/Remove "account_id" permanently/)).toBeTruthy();
    expect(props.onDeleteVariable).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(props.onDeleteVariable).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTitle("Delete variable"));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));

    await waitFor(() =>
      expect(props.onDeleteVariable).toHaveBeenCalledWith(appVariable),
    );
  });
});
