/**
 * Pruebas de integracion entre formulario, motor, semilla y presentacion.
 *
 * Cubren los criterios B1, B4 y B8 del alcance congelado.
 */

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import {
  BLANK_FORM,
  applyReview,
  computeMetrics,
  createCaseRecord,
  demoRecords,
  formToEvidenceFile,
  newCaseId,
  pendingRecords,
  publishedRecords,
  scoreOf,
  type CaseRecord,
  type LabForm,
} from "./case-record.ts";

const AHORA = "2026-07-31T10:00:00.000Z";

function formValido(): LabForm {
  return {
    ...BLANK_FORM,
    claim: "El presupuesto de mantenimiento vial en Cajamarca aumento 12% en 2026.",
    channel: "Red social",
    region: "Cajamarca",
    topic: "Gasto publico",
    sourceTitle: "Consulta Amigable — ejecucion presupuestal 2026",
    sourceUrl: "https://apps5.mineco.gob.pe/transparencia/Navegador/",
    sourceIssuer: "Ministerio de Economia y Finanzas",
    sourcePublishedAt: "2026-06-30",
    declaredKind: "primary_official",
    ccIssuer: "Ministerio de Economia y Finanzas",
    ccDataDate: "2026-06-30",
    ccPeriod: "Ejercicio fiscal 2026",
    ccUnit: "Soles corrientes",
    ccScope: "Gobierno Regional de Cajamarca",
    evidence: "El portal muestra un presupuesto modificado para mantenimiento vial en Cajamarca superior al inicial.",
    limitGaps: "No cubre si el aumento corresponde a la misma etapa de obra.",
    limitPending: "Falta el expediente de contratacion en el SEACE.",
    limitWhatWouldChange: "Un cambio de alcance haria el aumento no comparable.",
    classification: "partial",
  };
}

describe("Adaptador formulario -> motor", () => {
  test("el formulario en blanco produce un expediente que puntua cero", () => {
    const r = scoreOf(createCaseRecord(BLANK_FORM, "es", AHORA));
    assert.equal(r.total, 0, "no puede haber puntos de regalo");
  });

  test("los seis campos del paso 3 llegan al motor por separado", () => {
    const f = formToEvidenceFile(formValido());
    assert.equal(f.crossCheck.issuer, "Ministerio de Economia y Finanzas");
    assert.equal(f.crossCheck.dataDate, "2026-06-30");
    assert.equal(f.crossCheck.period, "Ejercicio fiscal 2026");
    assert.equal(f.crossCheck.unit, "Soles corrientes");
    assert.equal(f.crossCheck.scope, "Gobierno Regional de Cajamarca");
    assert.ok(f.crossCheck.statement.length > 0);
  });

  test("los tres campos del paso 4 no se colapsan en uno solo", () => {
    const f = formToEvidenceFile(formValido());
    assert.notEqual(f.limits.gaps, f.limits.pendingSources);
    assert.notEqual(f.limits.pendingSources, f.limits.whatWouldChange);
  });

  test("un expediente completo alcanza banda ejemplar y desglose de cinco pasos", () => {
    const r = scoreOf(createCaseRecord(formValido(), "es", AHORA));
    assert.ok(r.total >= 85, `obtuvo ${r.total}`);
    assert.equal(r.dimensions.length, 5);
    assert.equal(r.requiresHumanReview, true);
  });

  test("B1: ningun registro persiste su puntaje", () => {
    const rec = createCaseRecord(formValido(), "es", AHORA);
    const claves = [...Object.keys(rec), ...Object.keys(rec.file)];
    for (const prohibida of ["score", "puntaje", "rigor", "total", "band"]) {
      assert.ok(!claves.includes(prohibida), `el registro no debe guardar '${prohibida}'`);
    }
  });

  test("los identificadores no colisionan aunque se generen en el mismo instante", () => {
    const ids = new Set(Array.from({ length: 500 }, () => newCaseId()));
    assert.equal(ids.size, 500, "Date.now() producia duplicados; crypto.randomUUID no debe");
  });
});

describe("B4: compuerta de moderacion", () => {
  test("todo caso nuevo entra como pending_review", () => {
    const rec = createCaseRecord(formValido(), "es", AHORA);
    assert.equal(rec.review.state, "pending_review");
    assert.equal(rec.isDemo, false);
  });

  test("un caso nuevo NO aparece en el registro publicado", () => {
    const nuevo = createCaseRecord(formValido(), "es", AHORA);
    const todos = [...demoRecords("es"), nuevo];
    const publicados = publishedRecords(todos);
    assert.ok(
      !publicados.some((r) => r.id === nuevo.id),
      "un caso sin aprobar no puede alcanzar el registro publicado"
    );
    assert.equal(publicados.length, 3, "solo los tres demos estan aprobados");
    assert.equal(pendingRecords(todos).length, 1);
  });

  test("solo tras aprobar aparece en el registro publicado", () => {
    const nuevo = createCaseRecord(formValido(), "es", AHORA);
    const aprobado = applyReview(nuevo, "approved", "Cumple el protocolo", "2026-07-31T11:00:00.000Z");
    assert.ok(publishedRecords([aprobado]).some((r) => r.id === nuevo.id));
  });

  test("rechazar o pedir cambios mantiene el caso fuera del registro", () => {
    const nuevo = createCaseRecord(formValido(), "es", AHORA);
    for (const estado of ["rejected", "changes_requested", "draft"] as const) {
      const r = applyReview(nuevo, estado, "motivo", AHORA);
      assert.equal(publishedRecords([r]).length, 0, `'${estado}' no debe publicarse`);
    }
  });

  test("la bitacora registra estado, fecha y motivo, y nunca se sobrescribe", () => {
    const nuevo = createCaseRecord(formValido(), "es", AHORA);
    const a = applyReview(nuevo, "changes_requested", "Falta la fuente primaria", "2026-08-01T09:00:00.000Z");
    const b = applyReview(a, "approved", "Fuente anadida y contrastada", "2026-08-02T09:00:00.000Z");

    assert.equal(b.review.log.length, 3, "cada decision anade una entrada");
    assert.equal(b.review.log[0]!.state, "pending_review");
    assert.equal(b.review.log[1]!.reason, "Falta la fuente primaria");
    assert.equal(b.review.log[2]!.state, "approved");
    // El original permanece intacto: las transiciones no mutan.
    assert.equal(nuevo.review.log.length, 1);
    assert.equal(nuevo.review.state, "pending_review");
  });
});

describe("B8: metricas que excluyen los casos demo", () => {
  test("los demos no contaminan el computo del panel", () => {
    const soloDemos = computeMetrics(demoRecords("es"));
    assert.equal(soloDemos.observedCount, 0, "los demos no son dato observado");
    assert.equal(soloDemos.demoCount, 3);
    assert.equal(soloDemos.averageTotal, null, "sin casos propios no hay promedio que mostrar");
    assert.equal(soloDemos.averageMethodRigor, null);
    assert.equal(soloDemos.officialSourceRate, null);
  });

  test("solo los casos propios APROBADOS entran en los promedios", () => {
    const pendiente = createCaseRecord(formValido(), "es", AHORA);
    const conPendiente = computeMetrics([...demoRecords("es"), pendiente]);
    assert.equal(conPendiente.observedCount, 1);
    assert.equal(conPendiente.averageTotal, null, "un caso sin aprobar no promedia");
    assert.equal(conPendiente.byState.pending_review, 1);

    const aprobado = applyReview(pendiente, "approved", "ok", AHORA);
    const conAprobado = computeMetrics([...demoRecords("es"), aprobado]);
    assert.ok(conAprobado.averageTotal !== null && conAprobado.averageTotal > 0);
    assert.equal(conAprobado.byState.approved, 1);
  });

  test("las tres medidas se informan por separado", () => {
    const aprobado = applyReview(createCaseRecord(formValido(), "es", AHORA), "approved", "ok", AHORA);
    const m = computeMetrics([aprobado]);
    assert.ok(m.averageTotal !== null);
    assert.ok(m.averageMethodRigor !== null);
    assert.ok(m.averageEvidenceStrength !== null);
  });

  test("el recuento por clasificacion no incluye demos", () => {
    const m = computeMetrics(demoRecords("es"));
    const suma = Object.values(m.byClassification).reduce((a, b) => a + b, 0);
    assert.equal(suma, 0);
  });
});

describe("Presentacion: rigor y evidencia no se confunden", () => {
  test("un caso honesto sin fuente muestra rigor alto y evidencia baja", () => {
    const honesto: LabForm = {
      ...BLANK_FORM,
      claim: "Una publicacion viral afirma que una obra vial se duplico en costo durante 2026.",
      channel: "WhatsApp",
      region: "Cajamarca",
      topic: "Gasto publico",
      evidence: "Se busco el expediente en el portal de contrataciones sin hallar documento publicado.",
      limitGaps: "No existe expediente de contratacion publicado para esta obra.",
      limitPending: "Solicitud de acceso a la informacion bajo la Ley N.º 27806.",
      limitWhatWouldChange: "El expediente con el monto adjudicado resolveria la afirmacion.",
      classification: "review",
    };
    const r = scoreOf(createCaseRecord(honesto, "es", AHORA));
    assert.equal(r.methodRigor, 100, "el metodo fue impecable");
    assert.ok(r.evidenceStrength < 25, "la evidencia es debil y debe verse asi");
    assert.ok(
      r.methodRigor > r.evidenceStrength,
      "presentar un unico numero ocultaria que el metodo fue correcto"
    );
  });

  test("cada dimension explica sus puntos obtenidos y faltantes en ambos idiomas", () => {
    const r = scoreOf(createCaseRecord(formValido(), "es", AHORA));
    for (const d of r.dimensions) {
      assert.ok(d.max > d.earned || d.max === d.earned);
      for (const s of d.signals) {
        assert.ok(["met", "unmet", "penalty"].includes(s.outcome));
        assert.ok(s.labelEs.trim() && s.labelEn.trim(), `${s.id} sin explicacion bilingue`);
      }
    }
  });

  test("los techos explican por que el puntaje quedo limitado", () => {
    const sinFuente: LabForm = { ...formValido(), sourceUrl: "", sourceTitle: "", sourceIssuer: "" };
    const r = scoreOf(createCaseRecord(sinFuente, "es", AHORA));
    assert.ok(r.caps.length > 0);
    for (const c of r.caps) {
      assert.ok(c.reasonEs.trim() && c.reasonEn.trim(), `${c.id} sin motivo bilingue`);
      assert.ok(c.ceiling >= 0 && c.ceiling <= 100);
    }
  });
});

describe("Semilla integrada", () => {
  test("los tres demos llegan aprobados y marcados", () => {
    const recs: CaseRecord[] = demoRecords("es");
    assert.equal(recs.length, 3);
    for (const r of recs) {
      assert.equal(r.isDemo, true);
      assert.equal(r.review.state, "approved");
      assert.ok(scoreOf(r).total > 0);
    }
  });

  test("el idioma de presentacion no altera el puntaje de los demos", () => {
    const es = demoRecords("es").map((r) => scoreOf(r).total);
    const en = demoRecords("en").map((r) => scoreOf(r).total);
    assert.deepEqual(es, en);
  });
});
