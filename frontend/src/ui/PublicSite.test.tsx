import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PublicSite, viewFromHash } from "./PublicSite";

const api = () => ({
  authLogin: vi.fn(async () => ({ required: true, user: { id: "usr_0123456789abcdef", username: "alice" } })),
  authRegister: vi.fn(async () => ({ required: true, user: { id: "usr_0123456789abcdef", username: "newbie" } })),
  authForgot: vi.fn(async () => undefined),
  authReset: vi.fn(async () => undefined),
});

afterEach(() => {
  window.location.hash = "";
});

describe("PublicSite", () => {
  it("maps the address to a view", () => {
    expect(viewFromHash("")).toBe("home");
    expect(viewFromHash("#/signin")).toBe("signin");
    expect(viewFromHash("#/signup")).toBe("signup");
    expect(viewFromHash("#/forgot")).toBe("forgot");
    expect(viewFromHash("#/reset?token=abc")).toBe("reset");
    expect(viewFromHash("#/lesson/x")).toBe("home");
  });

  it("explains the product and offers sign up and sign in, without any app links", () => {
    window.location.hash = "";
    render(<PublicSite api={api()} onSignedIn={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Built to be trusted" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Create your account" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Sign in" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Library" })).not.toBeInTheDocument();
  });

  it("creates an account with the invite code and hands the signed-in state on", async () => {
    window.location.hash = "#/signup";
    const a = api();
    const onSignedIn = vi.fn();
    render(<PublicSite api={a} onSignedIn={onSignedIn} />);
    expect(screen.getByRole("heading", { name: "Create your account" })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Username"), "newbie");
    await userEvent.type(screen.getByLabelText("Email"), "newbie@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "a-long-enough-password");
    await userEvent.type(screen.getByLabelText(/Invite code/), "secret-invite");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(a.authRegister).toHaveBeenCalledWith("newbie", "a-long-enough-password", "secret-invite", "newbie@example.com");
    expect(onSignedIn).toHaveBeenCalledWith({ required: true, user: { id: "usr_0123456789abcdef", username: "newbie" } });
  });

  it("shows the forgot-password and reset screens from their addresses", async () => {
    window.location.hash = "#/forgot";
    const { unmount } = render(<PublicSite api={api()} onSignedIn={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Forgot your password?" })).toBeInTheDocument();
    unmount();
    window.location.hash = `#/reset?token=${"a".repeat(64)}`;
    render(<PublicSite api={api()} onSignedIn={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Choose a new password" })).toBeInTheDocument();
  });

  it("follows the address when it changes", async () => {
    window.location.hash = "";
    render(<PublicSite api={api()} onSignedIn={vi.fn()} />);
    await act(async () => {
      window.location.hash = "#/signin";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(await screen.findByRole("heading", { name: "Sign in to PodClass" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to the home page/ })).toHaveAttribute("href", "#/welcome");
  });
});
