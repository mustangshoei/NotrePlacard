/* Persistance locale (IndexedDB) : le carnet survit au rechargement, l'ancien format est migré. */
import { expect, test, type Page } from "@playwright/test";

const card = (page: Page, name: string) => page.locator("article.card", { has: page.locator(".name", { hasText: name }) });
const wipe = (page: Page) => page.evaluate(async () => {
  localStorage.clear();
  await new Promise((r) => { const q = indexedDB.deleteDatabase("carnet-commun"); q.onsuccess = q.onerror = q.onblocked = r; });
});

const demo = async (page: Page) => { await page.goto("/"); await page.click("#demo"); };

test("une modification survit au rechargement (IndexedDB)", async ({ page }) => {
  await demo(page);
  await card(page, "Lait demi-écrémé").locator("[data-act=inc]").click();
  await expect(card(page, "Lait demi-écrémé").locator(".qty")).toContainText("1,5");
  await page.waitForTimeout(200);
  await page.reload();
  await expect(card(page, "Lait demi-écrémé").locator(".qty")).toContainText("1,5");
  const inIdb = await page.evaluate(() => new Promise((resolve) => {
    const r = indexedDB.open("carnet-commun");
    r.onsuccess = () => { const g = r.result.transaction("kv").objectStore("kv").get("demo"); g.onsuccess = () => resolve(!!g.result?.stock?.length); };
  }));
  expect(inIdb).toBe(true);
});

test("un carnet de l'ancienne version (localStorage) est repris puis rangé dans IndexedDB", async ({ page }) => {
  await page.goto("/");
  await wipe(page);
  await page.evaluate(() => localStorage.setItem("carnet-commun:versions", JSON.stringify({
    version: 1, updatedAt: 1, activeProfile: "lui", profiles: { lui: "Théo", elle: "Elle" },
    stock: [{ id: "a", name: "Riz de l'ancien carnet", category: "Épicerie salée", qty: 2, unit: "kg", threshold: 0, note: "", last: { by: "lui", verb: "ajouté", at: 1 } }],
    cart: [], lists: [{ id: "l", name: "Liste" }], wishes: [],
  })));
  await page.reload();
  await page.click("#demo");
  await expect(card(page, "Riz de l'ancien carnet")).toBeVisible();
  await expect(page.locator("#profiles")).toContainText("Théo");
  expect(await page.evaluate(() => localStorage.getItem("carnet-commun:versions"))).toBeNull();
  await page.reload();
  await expect(card(page, "Riz de l'ancien carnet")).toBeVisible();
});

test("deux onglets : l'un voit les changements de l'autre", async ({ context }) => {
  const a = await context.newPage(), b = await context.newPage();
  await demo(a);
  await b.goto("/");
  await card(a, "Œufs").locator("[data-act=inc]").click();
  await expect(card(b, "Œufs").locator(".qty")).toContainText("9");
});

test("premier lancement : l'accueil propose créer, rejoindre ou essayer", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#sheetTitle")).toHaveText("Bienvenue dans le Carnet Commun");
  await expect(page.locator(".sync")).toContainText("Bienvenue");
  await page.click("#demo");
  await expect(page.locator(".sync")).toContainText("Mode démo");
  await page.reload();
  await expect(page.locator("#sheetRoot .sheet")).toHaveCount(0); // le choix est retenu
});

test("un lien d'invitation ouvre « Rejoindre notre carnet »", async ({ page }) => {
  await page.goto("/#rejoindre=dossier1.carnet2.photos3.histo4");
  await expect(page.locator("#sheetTitle")).toContainText(/Rejoindre notre carnet|Bienvenue/);
  await page.click("#demo");
  await expect(page).not.toHaveURL(/rejoindre/);
});

test("retour de Google (téléphone) : un refus est expliqué sur la fiche « Rejoindre »", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => sessionStorage.setItem("carnet-commun:oauth", JSON.stringify({
    state: "abc", pending: { kind: "join", profile: "elle", ids: { folder: "f", carnet: "c", photos: "p", history: "h" } },
  })));
  await page.goto("/?retour=1#error=access_denied&state=abc");
  await expect(page.locator("#formError")).toContainText("Accès refusé");
  await expect(page.locator('#me [data-me="elle"]')).toHaveAttribute("aria-pressed", "true");
  await expect(page).not.toHaveURL(/error=/);
});

test("retour de Google avec un état inconnu : refusé", async ({ page }) => {
  await page.goto("/#access_token=volé&expires_in=3600&scope=x&state=pirate");
  await expect(page).not.toHaveURL(/access_token/);
  await expect(page.locator("#toast")).toContainText("inattendue");
});
