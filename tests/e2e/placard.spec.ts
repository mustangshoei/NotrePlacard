/* Évolutions du placard : sections, sous-catégories, seuil vide, nouveaux dessins. Mobile (390×844) et PC (1440×900). */
import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.click("#demo");
});

const card = (page: Page, name: string) => page.locator("article.card", { has: page.locator(".name", { hasText: name }) });
const section = (page: Page, cat: string) => page.locator("section.sec", { has: page.locator(".sec-name", { hasText: cat }) });
const noOverflow = (page: Page) => page.evaluate(() => [...document.querySelectorAll("#app *")].some((el) =>
  el.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && getComputedStyle(el).position !== "fixed" && !el.closest(".chips,.store-filter")));

test("placard en sections, dans l'ordre des catégories, sans débordement", async ({ page }) => {
  await expect(page.locator(".sec-name")).toHaveText(["Épicerie salée", "Sucré", "Frais", "Boissons", "Maison"]);
  await expect(section(page, "Épicerie salée").locator(".sec-n")).toHaveText("5");
  /* articles sans sous-catégorie d'abord, puis les sous-intitulés */
  const sucre = section(page, "Sucré");
  await expect(sucre.locator(".sub-head")).toHaveText(["Chocolat & confiseries"]);
  await expect(sucre.locator(".list").first().locator(".name")).toHaveText(["Farine de blé T55"]);
  expect(await noOverflow(page)).toBe(false);
});

test("un filtre n'affiche qu'une section ; la recherche marche dans les sections", async ({ page }) => {
  await page.click('[data-act=cat][data-id="Frais"]');
  await expect(page.locator(".sec-name")).toHaveText(["Frais"]);
  await page.click('[data-act=cat][data-id="Tout"]');
  await page.fill("#q", "fromages"); // nom de sous-catégorie
  await expect(page.locator("article.card .name")).toHaveText(["Comté 12 mois"]);
});

test("replier une section, mémorisé sur l'appareil", async ({ page }) => {
  await page.click('[data-act=fold][data-id="Frais"]');
  await expect(section(page, "Frais").locator("article.card")).toHaveCount(0);
  await expect(section(page, "Frais").locator(".sec-head button")).toHaveAttribute("aria-expanded", "false");
  await page.reload();
  await expect(section(page, "Frais").locator("article.card")).toHaveCount(0);
  await page.click('[data-act=fold][data-id="Frais"]');
  await expect(card(page, "Œufs")).toHaveCount(1);
});

test("l'intitulé reste collé sous la recherche pendant le défilement", async ({ page }) => {
  await page.evaluate(() => document.querySelector("#main")!.scrollTo(0, 700));
  const head = section(page, "Épicerie salée").locator(".sec-head");
  const tools = await page.locator(".tools").boundingBox();
  const box = await head.boundingBox();
  expect(Math.abs(box!.y - (tools!.y + tools!.height))).toBeLessThan(3);
});

test("seuil vide : jamais d'alerte, même à zéro ; seuil 0 : alerte", async ({ page }) => {
  const steak = card(page, "Steak haché");
  await expect(steak.locator(".flag")).toHaveCount(0);
  await expect(steak.locator(".qty")).toHaveClass(/none/);
  await expect(page.locator('[data-act=cat][data-id="__low"]')).toContainText("Stock bas · 5");
  await steak.locator(".hit").click({ position: { x: 24, y: 24 } });
  await expect(page.locator("[name=threshold]")).toHaveValue("");
  await page.fill("[name=threshold]", "0");
  await page.click("#sheetForm [type=submit]");
  await expect(card(page, "Steak haché").locator(".flag")).toContainText("Épuisé");
  await expect(page.locator('[data-act=cat][data-id="__low"]')).toContainText("Stock bas · 6");
  /* et on revient à « vide » : le champ reste vide */
  await card(page, "Steak haché").locator(".hit").click({ position: { x: 24, y: 24 } });
  await page.fill("[name=threshold]", "");
  await page.click("#sheetForm [type=submit]");
  await expect(card(page, "Steak haché").locator(".flag")).toHaveCount(0);
});

test("nouvel article : rayon, sous-catégorie et dessin suggérés d'après le nom", async ({ page }) => {
  await page.click("[data-act=add]");
  await page.fill("[name=name]", "Parmesan râpé");
  await expect(page.locator("[name=category]")).toHaveValue("Frais");
  await expect(page.locator("[name=subcategory] option:checked")).toHaveText("Fromages");
  await expect(page.locator("#artHow")).toContainText("Parmesan");
  await page.fill("[name=qty]", "100");
  await page.click("#sheetForm [type=submit]");
  const fromages = section(page, "Frais").locator(".sub-head", { hasText: "Fromages" });
  await expect(fromages).toHaveCount(1);
  await expect(card(page, "Parmesan râpé")).toHaveCount(1);
});

test("yaourt par parfum, et le sélecteur montre les variantes", async ({ page }) => {
  await page.click("[data-act=add]");
  await page.fill("[name=name]", "Yaourt pistache");
  await expect(page.locator("#artHow")).toContainText("Dessin automatique : Yaourt pistache");
  await page.click("#artChange");
  await page.fill("#artq", "yaourt");
  await expect(page.locator('[data-art="potyaourt~fraise"]')).toBeVisible();
  await page.click('[data-art="potyaourt~myrtille"]');
  await expect(page.locator("#artHow")).toContainText("Dessin choisi : Yaourt myrtille");
});

test("gérer les sous-catégories : ajouter, puis ranger automatiquement (annulable)", async ({ page }) => {
  await page.click("[data-act=subs]");
  await page.click('[data-add-sub="Boissons"]');
  await page.locator('.sub-cat[data-cat="Boissons"] input').fill("Café & thé");
  await page.click("#sheetForm [type=submit]");
  await expect(page.locator("#toast")).toContainText("Sous-catégories mises à jour.");
  await page.click("[data-act=subs]");
  await page.click("#autoFile");
  await expect(page.locator("#toast")).toContainText("Rien à ranger");
  /* un article rangé « sans sous-catégorie » à la main… */
  await page.click("[data-act=add]");
  await page.fill("[name=name]", "Biscuits");
  await page.fill("[name=qty]", "1");
  await page.selectOption("[name=unit]", "paquet");
  await page.selectOption("[name=subcategory]", "");
  await page.click("#sheetForm [type=submit]");
  await expect(section(page, "Sucré").locator(".list").first().locator(".name")).toContainText(["Biscuits"]);
  /* …est rangé automatiquement, et c'est annulable */
  await page.click("[data-act=subs]");
  await page.click("#autoFile");
  await expect(page.locator("#toast")).toContainText("1 article rangé dans sa sous-catégorie.");
  await expect(section(page, "Sucré").locator(".sub-head", { hasText: "Biscuits & gâteaux" })).toHaveCount(1);
  await page.click("#toast [data-act=toast]"); // Annuler
  await expect(page.locator("#toast")).toContainText("C'est annulé");
  await expect(section(page, "Sucré").locator(".sub-head", { hasText: "Biscuits & gâteaux" })).toHaveCount(0);
  /* le café peut aller dans la nouvelle sous-catégorie, à la main */
  await card(page, "Café en grains").locator(".hit").click({ position: { x: 24, y: 24 } });
  await page.selectOption("[name=subcategory]", { label: "Café & thé" });
  await page.click("#sheetForm [type=submit]");
  await expect(section(page, "Boissons").locator(".sub-head")).toHaveText(["Café & thé"]);
});

test("panier par rayon : mêmes sections et sous-sections ; la sous-catégorie suit l'article", async ({ page }) => {
  await card(page, "Steak haché").locator("[data-act=send]").click();
  await page.click('.tab[data-tab="panier"]');
  await expect(page.locator(".aisle.sub", { hasText: "Viandes & poissons" })).toHaveCount(1);
  await expect(page.locator(".aisle.sub", { hasText: "Laitiers & yaourts" })).toHaveCount(1);
  expect(await noOverflow(page)).toBe(false);
});
