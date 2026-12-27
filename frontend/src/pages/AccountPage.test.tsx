import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthContext } from "../auth/AuthContext";
import { ToastProvider } from "../ui/Toast";
import { AccountMenu } from "../ui/AccountMenu";
import { AccountPage, formatJoined, passwordStrength } from "./AccountPage";
import type { AuthState } from "../api/types";

const alice: AuthState = { required: true, user: { id: "usr_0123456789abcdef", username: "alice", createdAt: 1_700_000_000 }, sessions: 2 };

function setup(auth: AuthState | null, apiOver: Partial<Parameters<typeof AccountPage>[0]["api"]> = {}) {
  const api = { authChangePassword: vi.fn(async () => undefined), authLogoutAll: vi.fn(async () => undefined), ...apiOver };
  const signOut = vi.fn();
  const endedHere = vi.fn();
  render(
    <ToastProvider>
      <AuthContext.Provider value={{ auth, signOut, endedHere }}>
        <AccountMenu />
        <AccountPage api={api} />
      </AuthContext.Provider>
    </ToastProvider>,
  );
  return { api, signOut, endedHere };
}

describe("AccountPage", () => {
  it("shows who is signed in, since when, and on how many devices", () => {
    setup(alice);
    expect(screen.getByRole("heading", { name: "alice" })).toBeInTheDocument();
    expect(screen.getByText(/Member since/)).toBeInTheDocument();
    expect(screen.getByText(/2 devices signed in/)).toBeInTheDocument();
  });

  it("signs out from the page", async () => {
    const { signOut } = setup(alice);
    await userEvent.click(screen.getAllByRole("button", { name: /Sign out$/ })[0]!);
    expect(signOut).toHaveBeenCalled();
  });

  it("only allows saving a new password that is long enough, repeated, and different", async () => {
    const { api } = setup(alice);
    const save = screen.getByRole("button", { name: "Change password" });
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Current password"), "old-password-1");
    await userEvent.type(screen.getByLabelText("New password"), "short");
    await userEvent.type(screen.getByLabelText("Repeat the new password"), "short");
    expect(save).toBeDisabled();
    await userEvent.clear(screen.getByLabelText("New password"));
    await userEvent.clear(screen.getByLabelText("Repeat the new password"));
    await userEvent.type(screen.getByLabelText("New password"), "brand-new-password");
    await userEvent.type(screen.getByLabelText("Repeat the new password"), "brand-new-passwor");
    expect(await screen.findByRole("alert")).toHaveTextContent("not the same");
    expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Repeat the new password"), "d");
    expect(save).toBeEnabled();
    await userEvent.click(save);
    expect(api.authChangePassword).toHaveBeenCalledWith("old-password-1", "brand-new-password");
    expect(await screen.findByText("Password changed.")).toBeInTheDocument();
  });

  it("shows the server's reason when the current password is wrong", async () => {
    setup(alice, { authChangePassword: vi.fn(async () => { throw new Error("the current password is not right"); }) });
    await userEvent.type(screen.getByLabelText("Current password"), "wrong-password");
    await userEvent.type(screen.getByLabelText("New password"), "brand-new-password");
    await userEvent.type(screen.getByLabelText("Repeat the new password"), "brand-new-password");
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));
    expect(await screen.findByText("the current password is not right")).toBeInTheDocument();
  });

  it("signs out of every device and leaves this screen", async () => {
    const { api, endedHere } = setup(alice);
    await userEvent.click(screen.getByRole("button", { name: "Sign out of all devices" }));
    expect(api.authLogoutAll).toHaveBeenCalled();
    expect(endedHere).toHaveBeenCalled();
  });

  it("offers sign in, not a fake profile, when nobody is signed in", () => {
    setup({ required: false, user: null });
    expect(screen.getByRole("heading", { name: "You are not signed in" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Sign in" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Change password" })).not.toBeInTheDocument();
  });

  it("the header avatar opens a menu with Account and Sign out", async () => {
    const { signOut } = setup(alice);
    await userEvent.click(screen.getByRole("button", { name: "Account menu for alice" }));
    expect(screen.getByRole("menuitem", { name: /Account/ })).toHaveAttribute("href", "#/account");
    await userEvent.click(screen.getByRole("menuitem", { name: /Sign out/ }));
    expect(signOut).toHaveBeenCalled();
  });
});

describe("helpers", () => {
  it("rates passwords by length and variety", () => {
    expect(passwordStrength("")).toBe(0);
    expect(passwordStrength("abc")).toBe(1);
    expect(passwordStrength("abcdefghij")).toBeGreaterThanOrEqual(1);
    expect(passwordStrength("Abcdefghij1!xyz")).toBe(4);
  });
  it("formats the join date, and says nothing when it is unknown", () => {
    expect(formatJoined(undefined)).toBeNull();
    expect(formatJoined(0)).toBeNull();
    expect(formatJoined(1_700_000_000)).toMatch(/2023/);
  });
});
