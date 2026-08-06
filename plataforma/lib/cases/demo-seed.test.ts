/**
 * Pruebas de la semilla de casos de demostracion.
 *
 * Cubren el criterio B1 del alcance congelado: ningun caso demo conserva el
 * puntaje heredado de la funcion rota, y ninguno almacena puntaje alguno.
 * Cubren tambien el bloque D: no puede haber traducciones falsas.
 */

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { DEMO_CASES, scoreDemo, type Localized } from "./demo-seed.ts";
import type { Language } from "../scoring/types.ts";

const IDIOMAS: Language[] = ["es", "en"];
/** Puntajes que producia safeScore() y que no deben sobrevivir. */
const HEREDADOS = [94, 91, 58];

describe("Semilla de casos demo", () => {
  test("se conservan los tres casos originales, con su identidad", () => {
    assert.equal(DEMO_CASES.length, 3);
    assert.deepEqual(
      DEMO_CASES.map((c) => c.id).sort(),
      ["demo-law", "demo-road", "demo-unesco"]
    );
    for (const c of DEMO_CASES) {
      assert.equal(c.isDemo, true, `${c.id} debe ir marcado como demostracion`);
    }
  });

  test("B1: ningun caso almacena un puntaje; se calcula con el motor vigente", () => {
    for (const c of DEMO_CASES) {
      const claves = Object.keys(c);
      for (const prohibida of ["score", "puntaje", "rigor", "total"]) {
        assert.ok(!claves.includes(prohibida), `${c.id} no debe almacenar '${prohibida}'`);
      }
    }
  });

  test("B1: ningun caso reproduce los puntajes de la funcion rota", () => {
    for (const c of DEMO_CASES) {
      for (const lang of IDIOMAS) {
        const r = scoreDemo(c, lang);
        assert.ok(
          !HEREDADOS.includes(r.total) || r.total !== heredadoDe(c.id),
          `${c.id} (${lang}) conserva su puntaje heredado ${r.total}`
        );
      }
    }
  });

  test("el puntaje es identico en ambos idiomas: se puntua el metodo, no el idioma", () => {
    for (const c of DEMO_CASES) {
      const es = scoreDemo(c, "es");
      const en = scoreDemo(c, "en");
      assert.equal(es.total, en.total, `${c.id}: el idioma altera el puntaje`);
      assert.equal(es.methodRigor, en.methodRigor);
      assert.equal(es.evidenceStrength, en.evidenceStrength);
      assert.equal(es.band, en.band);
    }
  });

  test("todos exigen revision humana", () => {
    for (const c of DEMO_CASES) {
      assert.equal(scoreDemo(c).requiresHumanReview, true);
    }
  });

  test("cada puntaje se explica por sus cinco dimensiones", () => {
    for (const c of DEMO_CASES) {
      const r = scoreDemo(c);
      assert.equal(r.dimensions.length, 5, `${c.id}`);
      assert.deepEqual(r.dimensions.map((d) => d.step), [1, 2, 3, 4, 5]);
    }
  });
});

describe("Bilinguismo real, sin traducciones falsas", () => {
  /** Recorre el arbol y devuelve todos los pares {es, en} encontrados. */
  function pares(obj: unknown, ruta = ""): Array<[string, Localized]> {
    const out: Array<[string, Localized]> = [];
    if (obj === null || typeof obj !== "object") return out;
    const o = obj as Record<string, unknown>;
    if (typeof o.es === "string" && typeof o.en === "string" && Object.keys(o).length === 2) {
      out.push([ruta, o as Localized]);
      return out;
    }
    for (const [k, v] of Object.entries(o)) out.push(...pares(v, ruta ? `${ruta}.${k}` : k));
    return out;
  }

  test("ningun texto no vacio es identico en los dos idiomas", () => {
    // Excepciones legitimas: nombres propios y siglas que no se traducen.
    const NO_TRADUCIBLES = new Set(["UNESCO", "UNESCO 2026", "Peru"]);
    for (const c of DEMO_CASES) {
      for (const [ruta, par] of pares(c)) {
        if (!par.es.trim() && !par.en.trim()) continue; // ambos vacios: legitimo
        if (NO_TRADUCIBLES.has(par.es.trim())) continue;
        assert.notEqual(
          par.es,
          par.en,
          `${c.id}.${ruta}: mismo texto en ambos idiomas — eso es una traduccion falsa`
        );
      }
    }
  });

  test("si un idioma tiene texto, el otro tambien: no hay traducciones a medias", () => {
    for (const c of DEMO_CASES) {
      for (const [ruta, par] of pares(c)) {
        assert.equal(
          Boolean(par.es.trim()),
          Boolean(par.en.trim()),
          `${c.id}.${ruta}: existe en un idioma y falta en el otro`
        );
      }
    }
  });

  test("los datos no textuales son comunes: no se duplican por idioma", () => {
    for (const c of DEMO_CASES) {
      assert.equal(typeof c.source.url, "string", `${c.id}: la URL debe ser unica`);
      assert.equal(typeof c.source.publishedAt, "string");
      assert.equal(typeof c.crossCheck.dataDate, "string");
      assert.equal(typeof c.claim.region, "string");
    }
  });
});

describe("Valor pedagogico de cada caso", () => {
  test("demo-road demuestra que 'en investigacion' es un resultado legitimo", () => {
    const road = DEMO_CASES.find((c) => c.id === "demo-road")!;
    assert.equal(road.classification, "review");
    assert.equal(road.source.url, "", "el caso debe carecer de fuente localizable");

    const r = scoreDemo(road);
    assert.equal(r.methodRigor, 100, "aplico el metodo de forma impecable");
    assert.notEqual(r.band, "insufficient", "la honestidad no puede leerse como fracaso");

    // La evidencia es debil pero NO nula: el expediente documenta donde se busco
    // (portal de contrataciones y portal de transparencia regional) y ese texto
    // conecta con la afirmacion. Documentar una busqueda infructuosa es trabajo
    // metodologico real y el motor lo reconoce, sin llegar a compensar la
    // ausencia del registro.
    assert.ok(
      r.evidenceStrength > 0 && r.evidenceStrength < 20,
      `la busqueda documentada debe valer poco pero no cero; dio ${r.evidenceStrength}`
    );
    assert.ok(
      r.methodRigor > r.evidenceStrength * 4,
      "el rigor debe superar con holgura a la fuerza de la evidencia en este caso"
    );

    const honestidad = r.dimensions.find((d) => d.id === "epistemic_honesty")!;
    assert.equal(honestidad.earned, honestidad.max, "declarar limites debe puntuar al maximo");
  });

  test("demo-law es prudente: la fuente es una copia archivada, no el texto vigente", () => {
    const law = DEMO_CASES.find((c) => c.id === "demo-law")!;
    assert.equal(law.classification, "partial", "afirmar 'verificada' excederia la evidencia");
    assert.match(
      law.limits.pendingSources.es,
      /PENDIENTE DE VALIDACION POR PROFESIONAL PERUANO/,
      "la validacion legal debe quedar marcada como pendiente"
    );
  });

  test("demo-unesco supera a demo-road en evidencia, pero no en rigor", () => {
    const unesco = scoreDemo(DEMO_CASES.find((c) => c.id === "demo-unesco")!);
    const road = scoreDemo(DEMO_CASES.find((c) => c.id === "demo-road")!);
    assert.ok(unesco.evidenceStrength > road.evidenceStrength);
    assert.equal(road.methodRigor, unesco.methodRigor, "ambos aplican el metodo igual de bien");
  });

  test("ningun caso demo senala a una persona identificable", () => {
    // Prohibicion absoluta: TRAZA no es un servicio de acusacion ni de perfilamiento.
    const PERSONAS = /\b(alcalde|gobernador|ministro|congresista|presidente|senor|senora|don|dona)\s+[A-ZÁÉÍÓÚÑ]/;
    for (const c of DEMO_CASES) {
      for (const texto of [c.claim.text.es, c.claim.text.en, c.crossCheck.statement.es]) {
        assert.ok(!PERSONAS.test(texto), `${c.id} parece senalar a una persona identificable`);
      }
    }
  });
});

function heredadoDe(id: string): number {
  return { "demo-unesco": 94, "demo-law": 91, "demo-road": 58 }[id] ?? -1;
}
