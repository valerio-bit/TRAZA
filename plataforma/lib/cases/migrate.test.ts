/**
 * Pruebas de la migracion v1 -> v2.
 * Cubre el criterio B6 del alcance congelado.
 */

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { migrateFromV1, describeMigration, V1_KEY, V2_KEY } from "./migrate.ts";
import {
  applyReview,
  computeMetrics,
  legacyRecords,
  pendingRecords,
  publishedRecords,
  scoreOf,
  submitForReview,
  type CaseRecord,
} from "./case-record.ts";

const AHORA = "2026-07-31T12:00:00.000Z";

/** Registro v1 valido, con traduccion REAL (textos distintos). */
function v1Traducido() {
  return {
    id: "case-001",
    claimEs: "El presupuesto vial de Cajamarca aumento 12% en 2026.",
    claimEn: "The road budget in Cajamarca rose 12% in 2026.",
    region: "Cajamarca",
    topic: "Gasto publico",
    sourceTitle: "Consulta Amigable",
    sourceUrl: "https://apps5.mineco.gob.pe/transparencia/Navegador/",
    evidenceEs: "El portal muestra un presupuesto modificado superior al inicial.",
    evidenceEn: "The portal shows a modified budget higher than the initial one.",
    uncertaintyEs: "No verifique si corresponde a la misma etapa.",
    uncertaintyEn: "I did not verify whether it is the same phase.",
    classification: "partial" as const,
    score: 91,
    createdAt: "2026-07-20T10:00:00.000Z",
    officialSource: true,
    isDemo: false,
  };
}

/** Registro v1 con el bug de duplicacion: mismo texto en ambos idiomas. */
function v1Duplicado() {
  const c = v1Traducido();
  return { ...c, id: "case-002", claimEn: c.claimEs, evidenceEn: c.evidenceEs, uncertaintyEn: c.uncertaintyEs };
}

const crudo = (x: unknown) => JSON.stringify(x);

describe("Migracion correcta", () => {
  test("convierte un caso valido y conserva sus campos", () => {
    const r = migrateFromV1(crudo([v1Traducido()]), [], AHORA);
    assert.equal(r.from, "v1");
    assert.equal(r.found, 1);
    assert.equal(r.migrated.length, 1);
    assert.equal(r.skipped.length, 0);

    const m = r.migrated[0]!;
    assert.equal(m.id, "case-001");
    assert.equal(m.createdAt, "2026-07-20T10:00:00.000Z", "la fecha original se conserva");
    assert.equal(m.file.claim.region, "Cajamarca");
    assert.equal(m.file.classification, "partial");
    assert.equal(m.file.source.url, "https://apps5.mineco.gob.pe/transparencia/Navegador/");
    assert.equal(m.file.source.declaredKind, "primary_official");
    assert.equal(m.file.limits.gaps, "No verifique si corresponde a la misma etapa.");
  });

  test("NO migra el puntaje antiguo: se recalcula con el motor vigente", () => {
    const r = migrateFromV1(crudo([v1Traducido()]), [], AHORA);
    const m = r.migrated[0]!;
    assert.ok(!("score" in m), "el registro migrado no debe llevar campo score");
    const recalculado = scoreOf(m);
    assert.notEqual(recalculado.total, 91, "91 procedia de safeScore y no puede sobrevivir");
    assert.ok(recalculado.total >= 0 && recalculado.total <= 100);
  });

  test("conserva la traduccion real cuando los textos difieren", () => {
    const r = migrateFromV1(crudo([v1Traducido()]), [], AHORA);
    assert.equal(r.migrated[0]!.lang, "es", "hubo traduccion real: el original es el espanol");
  });

  test("idioma INDETERMINADO cuando v1 duplico el mismo texto", () => {
    const r = migrateFromV1(crudo([v1Duplicado()]), [], AHORA);
    const m = r.migrated[0]!;
    assert.equal(m.lang, "und", "no se puede saber en que idioma se escribio: no se inventa");
    // El texto duplicado no viaja: no habia traduccion que conservar.
    assert.ok(!JSON.stringify(m.file).includes("claimEn"));
    assert.equal(m.file.claim.text, v1Duplicado().claimEs);
  });

  test("marca correctamente los casos de demostracion", () => {
    const demo = { ...v1Traducido(), id: "demo-x", isDemo: true };
    const r = migrateFromV1(crudo([demo]), [], AHORA);
    assert.equal(r.migrated[0]!.isDemo, true);
  });
});

describe("Casos importados: nunca publicados, nunca aprobados", () => {
  const importado = () => migrateFromV1(crudo([v1Traducido()]), [], AHORA).migrated[0]!;

  test("recibe el estado legacy_unreviewed, NO approved", () => {
    const m = importado();
    assert.equal(m.review.state, "legacy_unreviewed");
    assert.notEqual(m.review.state, "approved", "nadie reviso nunca estos casos");
    assert.match(m.review.log[0]!.reason, /Importado de una version anterior/);
  });

  test("sigue siendo recuperable: no se pierde ni se oculta a su propietario", () => {
    const m = importado();
    assert.equal(m.id, "case-001");
    assert.ok(m.file.claim.text.length > 0);
    assert.equal(legacyRecords([m]).length, 1, "aparece en su propia seccion");
  });

  test("NO aparece en el registro publicado", () => {
    const m = importado();
    assert.equal(publishedRecords([m]).length, 0);
  });

  test("NO entra automaticamente en la cola de revision: nadie lo envio", () => {
    const m = importado();
    assert.equal(pendingRecords([m]).length, 0);
  });

  test("NO incrementa las metricas publicas", () => {
    const m = importado();
    const met = computeMetrics([m]);
    assert.equal(met.byState.approved, 0, "no cuenta como moderado");
    assert.equal(met.byState.legacy_unreviewed, 1);
    assert.equal(met.averageTotal, null, "no promedia: solo promedian los aprobados");
    assert.equal(met.officialSourceRate, null);
    const suma = Object.values(met.byClassification).reduce((a, b) => a + b, 0);
    assert.equal(suma, 0, "no entra en la distribucion por clasificacion");
  });

  test("puede enviarse a revision por decision de la persona", () => {
    const enviado = submitForReview(importado(), "2026-08-01T09:00:00.000Z");
    assert.equal(enviado.review.state, "pending_review");
    assert.equal(pendingRecords([enviado]).length, 1);
    assert.equal(publishedRecords([enviado]).length, 0, "aun sin aprobar");
    assert.equal(enviado.review.log.length, 2, "la bitacora acumula, no sobrescribe");
  });

  test("solo tras aprobarlo explicitamente aparece en el registro publicado", () => {
    const enviado = submitForReview(importado(), "2026-08-01T09:00:00.000Z");
    const aprobado = applyReview(enviado, "approved", "Revisado y conforme", "2026-08-02T09:00:00.000Z");
    assert.equal(publishedRecords([aprobado]).length, 1);
    assert.equal(legacyRecords([aprobado]).length, 0, "deja de ser importado sin revisar");
    assert.equal(aprobado.review.log.length, 3);
    assert.equal(computeMetrics([aprobado]).byState.approved, 1);
  });

  test("un lote mixto separa importados, en cola y publicados", () => {
    const imp = importado();
    const enCola = submitForReview(migrateFromV1(crudo([v1Duplicado()]), [], AHORA).migrated[0]!, AHORA);
    const pub = applyReview(enCola, "approved", "ok", AHORA);
    const todos = [imp, enCola, pub];
    assert.equal(legacyRecords(todos).length, 1);
    assert.equal(pendingRecords(todos).length, 1);
    assert.equal(publishedRecords(todos).length, 1);
  });
});

describe("Ejecucion repetida e idempotencia", () => {
  test("migrar dos veces no duplica casos", () => {
    const raw = crudo([v1Traducido(), v1Duplicado()]);
    const primera = migrateFromV1(raw, [], AHORA);
    assert.equal(primera.migrated.length, 2);

    const segunda = migrateFromV1(raw, primera.migrated, AHORA);
    assert.equal(segunda.migrated.length, 0, "nada nuevo que migrar");
    assert.equal(segunda.skipped.length, 2);
    assert.ok(segunda.skipped.every((s) => s.reason === "ya_migrado"));
  });

  test("identificadores repetidos dentro del MISMO lote no se duplican", () => {
    const dup = v1Traducido();
    const r = migrateFromV1(crudo([dup, { ...dup }]), [], AHORA);
    assert.equal(r.migrated.length, 1);
    assert.equal(r.skipped.filter((s) => s.reason === "ya_migrado").length, 1);
  });

  test("una migracion parcial se puede completar despues", () => {
    const raw = crudo([v1Traducido(), v1Duplicado()]);
    const soloUno: CaseRecord[] = migrateFromV1(crudo([v1Traducido()]), [], AHORA).migrated;
    const resto = migrateFromV1(raw, soloUno, AHORA);
    assert.equal(resto.migrated.length, 1);
    assert.equal(resto.migrated[0]!.id, "case-002");
  });
});

describe("Datos incompletos, corruptos o desconocidos", () => {
  test("JSON corrupto no rompe la aplicacion y no altera nada", () => {
    const r = migrateFromV1("{esto no es json valido", [], AHORA);
    assert.equal(r.from, "desconocida");
    assert.equal(r.migrated.length, 0);
    assert.equal(r.skipped[0]!.reason, "json_invalido");
    assert.equal(r.rollbackAvailable, true);
  });

  test("un JSON valido que no es lista se rechaza sin perder datos", () => {
    const r = migrateFromV1(crudo({ cases: [] }), [], AHORA);
    assert.equal(r.from, "desconocida");
    assert.equal(r.skipped[0]!.reason, "no_es_lista");
    assert.equal(r.backup, crudo({ cases: [] }), "el contenido original se conserva integro");
  });

  test("registros invalidos se omiten pero los validos del mismo lote se migran", () => {
    const lote = [
      v1Traducido(),
      null,
      "texto suelto",
      { id: "", claimEs: "x", classification: "verified" },
      { id: "sin-texto", claimEs: "", claimEn: "", classification: "verified" },
      { id: "mala-clase", claimEs: "algo", classification: "inventada" },
      { ...v1Duplicado(), id: "case-003" },
    ];
    const r = migrateFromV1(crudo(lote), [], AHORA);
    assert.equal(r.found, 7);
    assert.equal(r.migrated.length, 2, "los dos validos sobreviven");
    assert.equal(r.skipped.length, 5);

    const motivos = r.skipped.map((s) => s.reason);
    assert.ok(motivos.includes("registro_no_es_objeto"));
    assert.ok(motivos.includes("sin_id"));
    assert.ok(motivos.includes("sin_afirmacion"));
    assert.ok(motivos.includes("clasificacion_desconocida"));
  });

  test("una fecha invalida no descarta el registro: se sustituye por la actual", () => {
    const r = migrateFromV1(crudo([{ ...v1Traducido(), createdAt: "ayer" }]), [], AHORA);
    assert.equal(r.migrated.length, 1);
    assert.equal(r.migrated[0]!.createdAt, AHORA);
  });

  test("una lista vacia o ausente no produce error", () => {
    for (const entrada of [null, "", "[]"]) {
      const r = migrateFromV1(entrada, [], AHORA);
      assert.equal(r.migrated.length, 0);
      assert.equal(r.skipped.length, 0);
    }
  });
});

describe("Rollback y respaldo", () => {
  test("v1 se conserva intacta y byte a byte", () => {
    const raw = crudo([v1Traducido()]);
    const r = migrateFromV1(raw, [], AHORA);
    assert.equal(r.backup, raw, "el respaldo es el contenido literal de v1");
    assert.equal(r.rollbackAvailable, true);
    // La migracion es una funcion pura: no puede tocar el almacenamiento.
    assert.equal(raw, crudo([v1Traducido()]), "la entrada no se muta");
  });

  test("el rollback esta disponible incluso cuando nada se pudo migrar", () => {
    const r = migrateFromV1("basura", [], AHORA);
    assert.equal(r.rollbackAvailable, true);
    assert.equal(r.backup, "basura");
  });

  test("las claves v1 y v2 son distintas: nunca se sobrescribe el origen", () => {
    assert.notEqual(V1_KEY, V2_KEY);
    assert.equal(V1_KEY, "traza-cases-v1");
    assert.equal(V2_KEY, "traza-cases-v2");
  });
});

describe("Reporte legible", () => {
  test("informa cuantos se migraron y cuantos no, en ambos idiomas", () => {
    const r = migrateFromV1(crudo([v1Traducido(), { id: "malo" }]), [], AHORA);
    for (const lang of ["es", "en"] as const) {
      const texto = describeMigration(r, lang);
      assert.ok(texto.includes("1"), `${lang}: debe indicar cuantos se migraron`);
      assert.ok(texto.length > 20);
    }
    assert.match(describeMigration(r, "es"), /recalcularon/);
  });

  test("declara cuando no hay datos previos, sin alarmar", () => {
    const r = migrateFromV1(null, [], AHORA);
    assert.match(describeMigration(r, "es"), /No había datos anteriores/);
  });

  test("ante formato desconocido dice que nada se modifico", () => {
    const r = migrateFromV1("{roto", [], AHORA);
    assert.match(describeMigration(r, "es"), /intactos/);
    assert.match(describeMigration(r, "en"), /intact/);
  });
});
