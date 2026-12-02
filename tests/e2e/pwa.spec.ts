/* Version construite (service worker) : installable et utilisable hors ligne. */
import { expect, test } from "@playwright/test";

test("manifeste et icônes valides", async ({ page, request }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await request.get(href!)).json();
  expect(manifest).toMatchObject({ name: "Le Carnet Commun", display: "standalone", theme_color: "#181715", start_url: "./" });
  for (const icon of manifest.icons) expect((await request.get(icon.src)).status(), icon.src).toBe(200);
  expect(manifest.icons.some((i: any) => i.purpose === "maskable")).toBe(true);
});

test("démarre et garde les modifications hors ligne", async ({ page, context }) => {
  await page.goto("/");
  await page.click("#demo");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // la page est maintenant contrôlée par le service worker
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  const oeufs = page.locator("article.card", { has: page.locator(".name", { hasText: "Œufs" }) });
  await expect(page.locator("h1")).toContainText("Le Carnet");
  await expect(oeufs).toBeVisible();
  const before = Number((await oeufs.locator(".qty").innerText()).match(/\d+/)![0]);
  await oeufs.locator("[data-act=inc]").click();
  await page.waitForTimeout(200);
  await page.reload();
  await expect(oeufs.locator(".qty")).toContainText(String(before + 1));
  await context.setOffline(false);
});
