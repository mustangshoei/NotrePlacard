/*
 * Comparaison visuelle prototype V2 ↔ appli, onglet par onglet, mobile et PC.
 * Écrit les captures dans docs/captures/ (proto, appli, différence) et vérifie que l'écart reste minime.
 * Lancer : npm run captures
 */
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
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
        expect(ratio, `écart visuel ${view}/${tab}`).toBeLessThan(MAX_DIFF);
      });
    }
  });
}
