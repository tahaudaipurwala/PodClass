import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LoginPage } from "./LoginPage";

const signedIn = { required: true, user: { id: "usr_0123456789abcdef", username: "alice" } };

describe("LoginPage", () => {
  it("signs in and reports the person", async () => {
    const authLogin = vi.fn(async () => signedIn);
    const onSignedIn = vi.fn();
    render(<LoginPage api={{ authLogin, authRegister: vi.fn() }} onSignedIn={onSignedIn} />);
    await userEvent.type(screen.getByLabelText("Username"), "alice");
    await userEvent.type(screen.getByLabelText("Password"), "correct horse battery");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(authLogin).toHaveBeenCalledWith("alice", "correct horse battery");
    expect(onSignedIn).toHaveBeenCalledWith(signedIn);
  });

  it("shows the server's reason when the sign-in is refused", async () => {
    const authLogin = vi.fn(async () => {
      throw new Error("wrong username or password");
    });
    render(<LoginPage api={{ authLogin, authRegister: vi.fn() }} onSignedIn={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Username"), "alice");
    await userEvent.type(screen.getByLabelText("Password"), "nope");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("wrong username or password");
  });

  it("registers with an invite code", async () => {
    const authRegister = vi.fn(async () => signedIn);
    render(<LoginPage api={{ authLogin: vi.fn(), authRegister }} onSignedIn={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "I need an account" }));
    await userEvent.type(screen.getByLabelText("Username"), "alice");
    await userEvent.type(screen.getByLabelText("Password"), "correct horse battery");
    await userEvent.type(screen.getByLabelText(/Invite code/), "letmein");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(authRegister).toHaveBeenCalledWith("alice", "correct horse battery", "letmein");
  });
});
