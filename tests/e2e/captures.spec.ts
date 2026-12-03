/*
 * Comparaison visuelle prototype V2 ↔ appli, onglet par onglet, mobile et PC.
 * Écrit les captures dans docs/captures/ (proto, appli, différence) et vérifie que l'écart reste minime.
 * Lancer : npm run captures
 */
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

const PROTO = pathToFileURL(resolve("reference/carnet-commun-v2-source.html")).href;
const OUT = "docs/captures";
const TABS = ["placards", "panier", "prix", "envies"] as const;
const VIEWS = {
  mobile: { viewport: { width: 390, height: 844 }, pc: false },
  pc: { viewport: { width: 1440, height: 900 }, pc: true },
};
/** Écart toléré (part des pixels) : polices et anticrénelage peuvent bouger d'un pixel. */
const MAX_DIFF = 0.005;
/** Écarts voulus depuis le prototype (déc. 2026) : placard en sections, panier avec sous-rayons. Captures écrites, pas comparées. */
const CHANGED = new Set<string>(["placards", "panier"]);

async function open(page: Page, url: string, pc: boolean) {
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  if (url === PROTO && pc) await page.evaluate(() => document.body.classList.add("pc"));
  if (url !== PROTO) await page.click("#demo"); // l'appli s'ouvre sur l'accueil ; la démo est l'équivalent du prototype
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({ content: "*{caret-color:transparent!important}" });
}

mkdirSync(OUT, { recursive: true });

for (const [view, { viewport, pc }] of Object.entries(VIEWS)) {
  test.describe(view, () => {
    test.use({ viewport });
    for (const tab of TABS) {
      test(`${tab} identique au prototype`, async ({ browser }) => {
        const shots: Buffer[] = [];
        for (const url of [PROTO, "/"]) {
          const page = await browser.newPage({ viewport, deviceScaleFactor: 1, locale: "fr-FR", timezoneId: "Europe/Paris" });
          await open(page, url === "/" ? "http://localhost:5173/" : url, pc);
          await page.click(`.tab[data-tab="${tab}"]`);
          await page.waitForTimeout(300);
          /* seul écart voulu : l'indicateur de synchro remplace « Mode Aperçu » (masqué des deux côtés) */
          shots.push(await page.screenshot({ mask: [page.locator(".sync")], maskColor: "#ff00ff" }));
          await page.close();
        }
        const [a, b] = shots.map((s) => PNG.sync.read(s));
        const diff = new PNG({ width: a.width, height: a.height });
        const n = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.1 });
        writeFileSync(`${OUT}/${view}-${tab}-proto.png`, shots[0]);
        writeFileSync(`${OUT}/${view}-${tab}-appli.png`, shots[1]);
        if (n) writeFileSync(`${OUT}/${view}-${tab}-diff.png`, PNG.sync.write(diff));
        const ratio = n / (a.width * a.height);
        test.info().annotations.push({ type: "écart", description: `${(ratio * 100).toFixed(3)} % (${n} px)` });
        if (!CHANGED.has(tab)) expect(ratio, `écart visuel ${view}/${tab}`).toBeLessThan(MAX_DIFF);
      });
    }
  });
}

/* Évolutions : placard en sections (mobile, et PC aux 4 niveaux de zoom), nouveaux dessins */
test.describe("évolutions", () => {
  test("placard en sections, mobile", async ({ browser }) => {
    const page = await browser.newPage({ viewport: VIEWS.mobile.viewport, deviceScaleFactor: 1, locale: "fr-FR" });
    await open(page, "http://localhost:5173/", false);
    await page.screenshot({ path: `${OUT}/mobile-sections.png` });
    await page.evaluate(() => document.querySelector("#main")!.scrollTo(0, 900));
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${OUT}/mobile-sections-defilement.png` });
    await page.close();
  });
  test("placard en sections, PC aux 4 zooms", async ({ browser }) => {
    const page = await browser.newPage({ viewport: VIEWS.pc.viewport, deviceScaleFactor: 1, locale: "fr-FR" });
    await open(page, "http://localhost:5173/", true);
    for (let i = 0; i < 2; i++) await page.click("[data-act=zoom-out]"); // Normal → Mosaïque
    for (const name of ["mosaique", "compact", "normal", "grand"]) {
      await page.evaluate(() => document.querySelector("#main")!.scrollTo(0, 260));
      await page.waitForTimeout(200);
      await page.screenshot({ path: `${OUT}/pc-sections-${name}.png` });
      if (name !== "grand") await page.click("[data-act=zoom-in]");
    }
    await page.evaluate(() => localStorage.removeItem("carnet-commun:zoom"));
    await page.close();
  });
  test("nouveaux dessins et variantes", async ({ browser }) => {
    const catalog = JSON.parse(readFileSync("assets/illustrations/catalog.json", "utf8")) as { key: string; nom: string; serie: number }[];
    const variants = JSON.parse(readFileSync("assets/illustrations/variantes.json", "utf8")) as Record<string, { couleurs: Record<string, string[]>; variantes: Record<string, string>[] }>;
    const svg = (k: string) => readFileSync(`assets/illustrations/avec-fond/${k}.svg`, "utf8").replace('width="256" height="256"', 'width="112" height="112"');
    const tiles: [string, string][] = [];
    for (const e of catalog.filter((x) => x.serie === 3)) {
      const set = variants[e.key];
      if (!set) { tiles.push([e.nom, svg(e.key)]); continue; }
      for (const v of set.variantes) {
        let out = svg(e.key);
        for (const [role, olds] of Object.entries(set.couleurs)) for (const old of olds) out = out.split(old).join(v[role]);
        tiles.push([v.nom, out]);
      }
    }
    const page = await browser.newPage({ viewport: { width: 1000, height: 600 }, deviceScaleFactor: 1 });
    await page.setContent(`<body style="margin:0;padding:16px;background:#181715;color:#A8A298;font:12px sans-serif;display:flex;flex-wrap:wrap;gap:12px">${tiles.map(([n, s]) => `<figure style="margin:0;width:112px;text-align:center">${s}<figcaption>${n}</figcaption></figure>`).join("")}</body>`);
    await page.screenshot({ path: `${OUT}/dessins-nouveaux.png`, fullPage: true });
    await page.close();
  });
});
