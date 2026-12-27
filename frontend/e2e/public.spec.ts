import { expect, test } from "@playwright/test";

const ME_SIGNED_OUT = { auth_required: true, user: null };
const USER = { id: "usr_0123456789abcdef", username: "newbie" };

test("a signed-out visitor sees the landing page, signs up, and lands in the app", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && !m.text().includes("live-call") && !m.text().includes("502") && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));

  let signedIn = false;
  await page.route("**/api/v1/auth/me", (r) => r.fulfill({ json: signedIn ? { auth_required: true, user: USER } : ME_SIGNED_OUT }));
  await page.route("**/api/v1/auth/register", (r) => {
    expect(r.request().postDataJSON()).toMatchObject({ username: "newbie", invite_code: "let-me-in" });
    signedIn = true;
    return r.fulfill({ json: { auth_required: true, user: USER } });
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Built to be trusted" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Library" })).toHaveCount(0);

  // Hard reload part-way down must not leave the page blank.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Built to be trusted" })).toBeVisible();

  await page.getByRole("link", { name: "Get started" }).click();
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.getByLabel("Username").fill("newbie");
  await page.getByLabel("Password").fill("a-long-enough-password");
  await page.getByLabel(/Invite code/).fill("let-me-in");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByRole("heading", { name: "Turn your notes into a lesson" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the landing page can be previewed on a server that does not ask for sign-in", async ({ page }) => {
  await page.goto("/#/welcome");
  await expect(page.getByRole("heading", { name: "Built to be trusted" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Create your account" }).first()).toBeVisible();
});

test("sign in is reachable directly and has a way back", async ({ page }) => {
  await page.route("**/api/v1/auth/me", (r) => r.fulfill({ json: ME_SIGNED_OUT }));
  await page.goto("/#/signin");
  await expect(page.getByRole("heading", { name: "Sign in to PodClass" })).toBeVisible();
  await page.getByRole("link", { name: /Back to the home page/ }).click();
  await expect(page.getByRole("heading", { name: "Built to be trusted" })).toBeVisible();
});
