import { expect, test } from "@playwright/test";

const USER = { id: "usr_0123456789abcdef", username: "alice", created_at: 1_700_000_000 };

test("a signed-in person can see their profile, change the password, and sign out", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  let signedIn = true;
  let passwordBody: unknown = null;
  await page.route("**/api/v1/auth/me", (r) => r.fulfill({ json: signedIn ? { auth_required: true, user: USER, sessions: 2 } : { auth_required: true, user: null } }));
  await page.route("**/api/v1/auth/password", (r) => { passwordBody = r.request().postDataJSON(); return r.fulfill({ json: { ok: true } }); });
  await page.route("**/api/v1/auth/logout", (r) => { signedIn = false; return r.fulfill({ json: { ok: true } }); });

  await page.goto("/#/account");
  await expect(page.getByRole("heading", { name: "alice" })).toBeVisible();
  await expect(page.getByText(/2 devices signed in/)).toBeVisible();

  await page.getByLabel("Current password").fill("old-password-12");
  await page.getByLabel("New password", { exact: true }).fill("brand-new-password");
  await page.getByLabel("Repeat the new password").fill("brand-new-password");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("Password changed.", { exact: true })).toBeVisible();
  expect(passwordBody).toEqual({ current_password: "old-password-12", new_password: "brand-new-password" });

  // Settings has the account card too.
  await page.goto("/#/settings");
  await expect(page.getByRole("link", { name: "Manage account" })).toBeVisible();

  // The avatar menu signs out, and a signed-out visitor goes back to the landing page.
  await page.getByRole("button", { name: "Account menu for alice" }).click();
  await page.getByRole("menuitem", { name: /Sign out/ }).click();
  await expect(page.getByRole("heading", { name: "Built to be trusted" })).toBeVisible();
  expect(errors).toEqual([]);
});
