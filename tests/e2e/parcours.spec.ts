/* Parcours principaux, en mobile (390×844) et en PC (1440×900). Mode démo local. */
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.clear());
  await page.reload();
});

const card = (page: import("@playwright/test").Page, name: string) => page.locator("article.card", { has: page.locator(".name", { hasText: name }) });

test("aucun débordement horizontal, sur chaque onglet", async ({ page }) => {
  for (const tab of ["placards", "panier", "prix", "envies"]) {
    await page.click(`.tab[data-tab="${tab}"]`);
    const over = await page.evaluate(() => [...document.querySelectorAll("#app *")].some((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && getComputedStyle(el).position !== "fixed" && !el.closest(".chips,.store-filter")));
    expect(over, `débordement sur ${tab}`).toBe(false);
  }
});

test("+ / − suivent le pas de l'article, jamais en dessous de zéro", async ({ page }) => {
  const lait = card(page, "Lait demi-écrémé");
  await expect(lait.locator(".qty")).toContainText("1");
  await lait.locator("[data-act=inc]").click();
  await expect(lait.locator(".qty")).toContainText("1,5");
  for (let i = 0; i < 4; i++) await lait.locator("[data-act=dec]").click({ force: true });
  await expect(lait.locator(".qty")).toContainText("0");
  await expect(lait.locator("[data-act=dec]")).toBeDisabled();
});

test("pas personnalisé : « + » ajoute 1 L à un article en mL", async ({ page }) => {
  await card(page, "Jus de pomme").locator(".hit").click({ position: { x: 24, y: 24 } });
  await page.fill("[name=stepUpValue]", "1");
  await page.selectOption("[name=stepUpUnit]", "L");
  await page.click("#sheetForm [type=submit]");
  const jus = card(page, "Jus de pomme");
  await expect(jus.locator(".step-hint")).toContainText("+ ajoute 1 L");
  await jus.locator("[data-act=inc]").click();
  await expect(jus.locator(".qty")).toContainText("1 750");
});

test("envoyer au panier puis ranger les courses", async ({ page }) => {
  await card(page, "Chocolat noir").locator("[data-act=send]").click();
  await expect(page.locator("#toast")).toContainText("Chocolat noir : 3 unités au panier.");
  await page.click('.tab[data-tab="panier"]');
  await card(page, "Chocolat noir").locator(".hit").click({ position: { x: 24, y: 24 } });
  await card(page, "Café en grains").locator(".hit").click({ position: { x: 24, y: 24 } });
  await page.click("[data-act=putaway]");
  await expect(page.locator("#toast")).toContainText("Courses rangées : 2 stocks complétés.");
  await page.click('.tab[data-tab="placards"]');
  await expect(card(page, "Chocolat noir").locator(".qty")).toContainText("4");
  await expect(card(page, "Café en grains").locator(".qty")).toContainText("720");
});

test("annuler le rangement remet tout comme avant", async ({ page }) => {
  await page.click('.tab[data-tab="panier"]');
  await card(page, "Café en grains").locator(".hit").click({ position: { x: 24, y: 24 } });
  await page.click("[data-act=putaway]");
  await expect(card(page, "Café en grains")).toHaveCount(0);
  await page.click("#toast [data-act=toast]"); // Annuler
  await expect(page.locator("#toast")).toContainText("C'est annulé");
  await expect(card(page, "Café en grains")).toHaveCount(1);
  await page.click('.tab[data-tab="placards"]');
  await expect(card(page, "Café en grains").locator(".qty")).toContainText("220");
});

test("tri du panier par enseigne avec estimation", async ({ page }) => {
  await page.click('.tab[data-tab="panier"]');
  await page.click("[data-act=cart-sort][data-id=enseigne]");
  await expect(page.locator(".aisle.store").first()).toContainText("Lidl");
  await expect(page.locator(".estimate-note")).toContainText("prorata");
});

test("comparateur : fiche produit et classement", async ({ page }) => {
  await page.click('.tab[data-tab="prix"]');
  await card(page, "Pennes").locator(".hit").click({ position: { x: 24, y: 24 } });
  await expect(page.locator(".ranking li.first")).toContainText("Carrefour");
  await expect(page.getByRole("img", { name: /Évolution des prix/ })).toBeVisible();
});

test("sélecteur de dessin : choisir et mémoriser pour ce nom", async ({ page }) => {
  await card(page, "Éponges").locator(".hit").click({ position: { x: 24, y: 24 } });
  await page.click("#artChange");
  await page.fill("#artq", "gants");
  await page.click('[data-art="gants"]');
  await expect(page.locator("#artHow")).toContainText("Dessin choisi : Gants ménage");
  await page.click("#sheetForm [type=submit]");
  await card(page, "Éponges").locator(".hit").click({ position: { x: 24, y: 24 } });
  await expect(page.locator("#artHow")).toContainText("Dessin mémorisé : Gants ménage");
});
