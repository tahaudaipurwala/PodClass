import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ForgotPasswordPage, ResetPasswordPage, tokenFromHash } from "./ResetPages";

const TOKEN = "0123456789abcdef".repeat(4);

describe("tokenFromHash", () => {
  it("reads a complete token and refuses a cut or edited one", () => {
    expect(tokenFromHash(`#/reset?token=${TOKEN}`)).toBe(TOKEN);
    expect(tokenFromHash("#/reset?token=abc")).toBe("");
    expect(tokenFromHash("#/reset")).toBe("");
    expect(tokenFromHash(`#/reset?token=${TOKEN.toUpperCase()}`)).toBe("");
  });
});

describe("ForgotPasswordPage", () => {
  it("asks for the email and gives the same answer for any address", async () => {
    const authForgot = vi.fn(async () => undefined);
    render(<ForgotPasswordPage api={{ authForgot }} />);
    await userEvent.type(screen.getByLabelText("Email"), "alice@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Send me the link" }));
    expect(authForgot).toHaveBeenCalledWith("alice@example.com");
    expect(await screen.findByRole("status")).toHaveTextContent("If an account uses alice@example.com");
  });

  it("shows the server's reason when it refuses (for example too many requests)", async () => {
    const authForgot = vi.fn(async () => {
      throw new Error("too many reset requests for that address; try again in an hour");
    });
    render(<ForgotPasswordPage api={{ authForgot }} />);
    await userEvent.type(screen.getByLabelText("Email"), "alice@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Send me the link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("too many reset requests");
  });
});

describe("ResetPasswordPage", () => {
  it("sets the new password and points to sign in", async () => {
    const authReset = vi.fn(async () => undefined);
    render(<ResetPasswordPage api={{ authReset }} token={TOKEN} />);
    await userEvent.type(screen.getByLabelText("New password"), "brand-new-password-9");
    await userEvent.type(screen.getByLabelText("Type it again"), "brand-new-password-9");
    await userEvent.click(screen.getByRole("button", { name: "Save the new password" }));
    expect(authReset).toHaveBeenCalledWith(TOKEN, "brand-new-password-9");
    expect(await screen.findByRole("heading", { name: "Password changed" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "#/signin");
  });

  it("does not send two different passwords", async () => {
    const authReset = vi.fn(async () => undefined);
    render(<ResetPasswordPage api={{ authReset }} token={TOKEN} />);
    await userEvent.type(screen.getByLabelText("New password"), "brand-new-password-9");
    await userEvent.type(screen.getByLabelText("Type it again"), "something-else-entirely");
    await userEvent.click(screen.getByRole("button", { name: "Save the new password" }));
    expect(authReset).not.toHaveBeenCalled();
    expect(await screen.findByRole("alert")).toHaveTextContent("not the same");
  });

  it("shows an expired link's reason and offers a new one", async () => {
    const authReset = vi.fn(async () => {
      throw new Error("this reset link is not valid or has expired: ask for a new one");
    });
    render(<ResetPasswordPage api={{ authReset }} token={TOKEN} />);
    await userEvent.type(screen.getByLabelText("New password"), "brand-new-password-9");
    await userEvent.type(screen.getByLabelText("Type it again"), "brand-new-password-9");
    await userEvent.click(screen.getByRole("button", { name: "Save the new password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("has expired");
  });

  it("explains a link that was cut off instead of showing an empty form", () => {
    render(<ResetPasswordPage api={{ authReset: vi.fn() }} token="" />);
    expect(screen.getByRole("heading", { name: "This link is not complete" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Send me a new link" })).toHaveAttribute("href", "#/forgot");
  });
});
