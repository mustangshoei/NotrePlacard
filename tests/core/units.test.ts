import { describe, expect, it } from "vitest";
import { convert, parseNum, round, sameFamily, stepDelta, stepOf, FAMILY } from "../../src/core/units";
import { fmt, qtyText, euros, unitLabel } from "../../src/core/format";

describe("unités et conversions", () => {
  it("convertit dans une même famille", () => {
    expect(convert(1.5, "kg", "g")).toBe(1500);
    expect(convert(250, "ml", "L")).toBe(0.25);
    expect(convert(3, "boîte", "boîte")).toBe(3);
  });
  it("unité, boîte et paquet sont trois familles séparées", () => {
    expect(sameFamily("g", "kg")).toBe(true);
    expect(sameFamily("ml", "L")).toBe(true);
    expect(sameFamily("unité", "boîte")).toBe(false);
    expect(sameFamily("boîte", "paquet")).toBe(false);
    expect(FAMILY["paquet"][0]).toBe("paquet");
  });
  it("arrondit au millième", () => {
    expect(round(0.1 + 0.2)).toBe(0.3);
    expect(round(1.23456)).toBe(1.235);
  });
});

describe("pas des boutons − / +", () => {
  it("palier automatique selon l'unité", () => {
    expect(stepDelta({ unit: "g" }, "stepUp")).toBe(50);
    expect(stepDelta({ unit: "kg" }, "stepDown")).toBe(0.25);
    expect(stepDelta({ unit: "L" }, "stepUp")).toBe(0.5);
    expect(stepDelta({ unit: "paquet" }, "stepUp")).toBe(1);
  });
  it("palier personnalisé, converti dans l'unité de l'article (« + » ajoute 1 L à un article en mL)", () => {
    const lait = { unit: "ml" as const, stepUp: { value: 1, unit: "L" as const }, stepDown: { value: 100, unit: "ml" as const } };
    expect(stepDelta(lait, "stepUp")).toBe(1000);
    expect(stepDelta(lait, "stepDown")).toBe(100);
  });
  it("ignore un palier d'une autre famille ou nul", () => {
    expect(stepOf({ unit: "g", stepUp: { value: 2, unit: "L" } }, "stepUp")).toEqual({ value: 50, unit: "g" });
    expect(stepOf({ unit: "g", stepUp: { value: 0, unit: "g" } }, "stepUp")).toEqual({ value: 50, unit: "g" });
    expect(stepOf({ unit: "g", stepUp: null }, "stepUp")).toEqual({ value: 50, unit: "g" });
  });
});

describe("saisie des nombres", () => {
  it("accepte la virgule et les espaces", () => {
    expect(parseNum("1,5")).toBe(1.5);
    expect(parseNum("1 000")).toBe(1000);
    expect(parseNum(".5")).toBe(0.5);
    expect(parseNum("0")).toBe(0);
  });
  it("refuse le négatif et le texte", () => {
    expect(parseNum("-2")).toBeNaN();
    expect(parseNum("abc")).toBeNaN();
    expect(parseNum("")).toBeNaN();
  });
});

describe("affichage", () => {
  it("pluriel des unités de comptage seulement", () => {
    expect(unitLabel("boîte", 2)).toBe("boîtes");
    expect(unitLabel("boîte", 1)).toBe("boîte");
    expect(unitLabel("g", 500)).toBe("g");
    expect(qtyText(1.5, "kg")).toBe("1,5 kg");
  });
  it("euros à la française", () => {
    expect(euros(69).replace(/\s/g, " ")).toBe("69 €");
    expect(euros(1.5).replace(/\s/g, " ")).toBe("1,50 €");
    expect(fmt(0.25)).toBe("0,25");
  });
});
