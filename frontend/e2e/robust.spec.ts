// Every page must survive a server that answers with garbage, nothing useful, or an error: no crash, no blank screen.
import { expect, test } from "@playwright/test";
const routes = ["#/","#/podcast","#/library","#/live","#/plan","#/settings","#/sessions","#/review","#/agent","#/claims","#/my-voice","#/quiz/lsn_0123456789abcdef","#/lesson/lsn_0123456789abcdef","#/pack/lsn_0123456789abcdef","#/shared/shr_0123456789abcdef0123456789abcdef"];
const bodies: Record<string,{status:number;body:string}> = {
  garbage: { status: 200, body: "not json at all" }, nul: { status: 200, body: "null" }, arr: { status: 200, body: "[1,2,3]" },
  empty: { status: 200, body: "{}" }, e500: { status: 500, body: "{\"error\":{\"code\":\"x\",\"message\":\"boom\"}}" }, html502: { status: 502, body: "<html>Bad gateway</html>" },
};
for (const [name,r] of Object.entries(bodies))
test(`api ${name}`, async ({ page }) => {
  const bad: string[] = [];
  await page.addInitScript(()=>localStorage.setItem("podclass.welcomed","1"));
  await page.route("**/api/v1/**", (route) => route.fulfill({ status: r.status, contentType: "application/json", body: r.body }));
  page.on("pageerror", (e) => bad.push("pageerror " + e.message));
  for (const h of routes) {
    await page.goto("/" + h); await page.waitForTimeout(600);
    const t = await page.locator("body").innerText();
    if (/ran into a problem|new version of PodClass/i.test(t)) bad.push(`CRASH ${h}: ` + (t.match(/Details for support: (.*)/)?.[1] ?? ""));
    else if (t.trim().length < 15) bad.push(`BLANK ${h}`);
  }
  expect(bad).toEqual([]);
});
