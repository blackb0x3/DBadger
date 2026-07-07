// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StoredVariablesToolWindow } from "../components/StoredVariablesToolWindow";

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
});
