/**
 * Registro de caso y adaptador entre el formulario y el motor de puntuacion.
 *
 * Toda la logica vive aqui, en .ts puro sin React, por dos razones: el runner
 * nativo no puede cargar .tsx, y el dominio no debe depender del framework.
 *
 * NINGUN registro almacena su puntaje. Se calcula con el motor vigente cada vez
 * que se necesita. Persistirlo fue el error que dejo a los tres casos demo
 * arrastrando los valores de una funcion ya reemplazada.
 */

import { score } from "../scoring/score.ts";
import type {
  Classification,
  EvidenceFile,
  Language,
  ScoreResult,
  SourceKind,
} from "../scoring/types.ts";
import { DEMO_CASES, toEvidenceFile } from "./demo-seed.ts";

/**
 * Estado de moderacion. Ningun caso llega al registro publicado sin aprobacion.
 *
 * `legacy_unreviewed` es el estado de los casos importados desde v1, donde no
 * existia moderacion. No son borradores —ya estaban escritos— ni estan en cola
 * —nadie los ha enviado a revisar—, y sobre todo NO estan aprobados: nadie los
 * reviso jamas. Marcarlos como aprobados afirmaria que una persona los valido,
 * que es exactamente la clase de afirmacion falsa que TRAZA existe para evitar.
 */
export type ReviewState =
  | "draft"
  | "legacy_unreviewed"
  | "pending_review"
  | "changes_requested"
  | "approved"
  | "rejected";

/**
 * Formulario del laboratorio. Los seis campos del paso 3 son ahora explicitos:
 * "contrastar el registro oficial" exige poder comprobar emisor, fecha, periodo,
 * unidad, alcance y contexto por separado, no contarlos dentro de un textarea.
 */
export type LabForm = {
  claim: string;
  channel: string;
  region: string;
  topic: string;
  sourceTitle: string;
  sourceUrl: string;
  sourceIssuer: string;
  sourcePublishedAt: string;
  declaredKind: SourceKind;
  ccIssuer: string;
  ccDataDate: string;
  ccPeriod: string;
  ccUnit: string;
  ccScope: string;
  evidence: string;
  limitGaps: string;
  limitPending: string;
  limitWhatWouldChange: string;
  classification: Classification;
};

export const BLANK_FORM: LabForm = {
  claim: "",
  channel: "",
  region: "",
  topic: "",
  sourceTitle: "",
  sourceUrl: "",
  sourceIssuer: "",
  sourcePublishedAt: "",
  declaredKind: "unknown",
  ccIssuer: "",
  ccDataDate: "",
  ccPeriod: "",
  ccUnit: "",
  ccScope: "",
  evidence: "",
  limitGaps: "",
  limitPending: "",
  limitWhatWouldChange: "",
  classification: "review",
};

/** Adaptador formulario -> expediente. Sin transformaciones ocultas. */
export function formToEvidenceFile(form: LabForm): EvidenceFile {
  return {
    claim: { text: form.claim, channel: form.channel, region: form.region, topic: form.topic },
    source: {
      title: form.sourceTitle,
      url: form.sourceUrl,
      issuer: form.sourceIssuer,
      publishedAt: form.sourcePublishedAt,
      declaredKind: form.declaredKind,
    },
    crossCheck: {
      issuer: form.ccIssuer,
      dataDate: form.ccDataDate,
      period: form.ccPeriod,
      unit: form.ccUnit,
      scope: form.ccScope,
      statement: form.evidence,
    },
    limits: {
      gaps: form.limitGaps,
      pendingSources: form.limitPending,
      whatWouldChange: form.limitWhatWouldChange,
    },
    classification: form.classification,
  };
}

/**
 * Caso guardado.
 *
 * `lang` es el idioma en que la persona ESCRIBIO el expediente. No se copia
 * texto de un idioma a otro: si no hay traduccion revisada, se muestra el
 * original con la etiqueta correspondiente. Presentar un duplicado como
 * traduccion es afirmar algo falso sobre el propio registro.
 */
/**
 * Idioma del CONTENIDO, distinto del idioma de la interfaz.
 *
 * `und` es el codigo BCP 47 para «indeterminado». Se usa cuando el idioma no
 * puede establecerse de forma fiable —por ejemplo al importar de v1, que
 * escribia el mismo texto en ambos campos—. Suponer un idioma seria inventar
 * un dato sobre el registro de otra persona.
 */
export type ContentLanguage = Language | "und";

export type CaseRecord = {
  id: string;
  createdAt: string;
  updatedAt: string;
  isDemo: boolean;
  lang: ContentLanguage;
  file: EvidenceFile;
  review: {
    state: ReviewState;
    /** Historial de decisiones. Nunca se sobrescribe: se anade. */
    log: Array<{ at: string; state: ReviewState; reason: string }>;
  };
};

/** Identificador sin colisiones. `Date.now()` duplicaba en el mismo milisegundo. */
export function newCaseId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `case-${globalThis.crypto.randomUUID()}`;
  }
  // Respaldo para entornos sin WebCrypto. No es criptografico: solo evita colisiones.
  return `case-${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;
}

export function createCaseRecord(form: LabForm, lang: Language, now: string): CaseRecord {
  return {
    id: newCaseId(),
    createdAt: now,
    updatedAt: now,
    isDemo: false,
    lang,
    file: formToEvidenceFile(form),
    // Todo caso nuevo entra a revision. No existe ruta que salte este estado.
    review: { state: "pending_review", log: [{ at: now, state: "pending_review", reason: "" }] },
  };
}

/** Los tres casos de demostracion, ya aprobados y marcados como tales. */
export function demoRecords(lang: Language): CaseRecord[] {
  return DEMO_CASES.map((d) => ({
    id: d.id,
    createdAt: d.createdAt,
    updatedAt: d.createdAt,
    isDemo: true,
    lang: d.originalLang,
    file: toEvidenceFile(d, lang),
    review: {
      state: "approved" as ReviewState,
      log: [{ at: d.createdAt, state: "approved" as ReviewState, reason: "Caso de demostracion" }],
    },
  }));
}

/** Puntaje vigente. Se calcula, nunca se lee de disco. */
export function scoreOf(record: CaseRecord): ScoreResult {
  return score(record.file);
}

/**
 * Solo los casos aprobados forman el registro publicado.
 * Es la compuerta que hace real la promesa de revision humana previa.
 */
export function publishedRecords(records: CaseRecord[]): CaseRecord[] {
  return records.filter((r) => r.review.state === "approved");
}

/** Casos en espera de decision. Los importados NO estan aqui: nadie los envio. */
export function pendingRecords(records: CaseRecord[]): CaseRecord[] {
  return records.filter((r) => r.review.state === "pending_review" || r.review.state === "changes_requested");
}

/**
 * Casos importados de una version anterior, sin revisar.
 * Visibles para su propietario en su propia seccion, nunca en el registro
 * publicado y nunca contados como moderados.
 */
export function legacyRecords(records: CaseRecord[]): CaseRecord[] {
  return records.filter((r) => r.review.state === "legacy_unreviewed");
}

/** Envia un caso importado a la cola local de revision, por decision de la persona. */
export function submitForReview(record: CaseRecord, now: string): CaseRecord {
  return applyReview(record, "pending_review", "Enviado a revisión por su autor", now);
}

export function applyReview(
  record: CaseRecord,
  state: ReviewState,
  reason: string,
  now: string
): CaseRecord {
  return {
    ...record,
    updatedAt: now,
    review: { state, log: [...record.review.log, { at: now, state, reason }] },
  };
}

// ---------------------------------------------------------------------------
// Metricas
// ---------------------------------------------------------------------------

/**
 * Metricas del panel.
 *
 * EXCLUYE los casos de demostracion. El panel rotulaba "REAL" un computo que
 * los incluia, de modo que el numero mas visible procedia de contenido de
 * ejemplo y de una rubrica ya reemplazada.
 */
export type Metrics = {
  /** Casos propios, sin los de demostracion. */
  observedCount: number;
  demoCount: number;
  /** Promedios sobre casos propios APROBADOS. null si no hay ninguno. */
  averageTotal: number | null;
  averageMethodRigor: number | null;
  averageEvidenceStrength: number | null;
  officialSourceRate: number | null;
  byClassification: Record<Classification, number>;
  byState: Record<ReviewState, number>;
};

export function computeMetrics(records: CaseRecord[]): Metrics {
  const own = records.filter((r) => !r.isDemo);
  const approved = own.filter((r) => r.review.state === "approved");
  const scores = approved.map(scoreOf);

  const avg = (xs: number[]) =>
    xs.length === 0 ? null : Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);

  const byClassification: Record<Classification, number> = { verified: 0, partial: 0, false: 0, review: 0 };
  for (const r of approved) byClassification[r.file.classification]++;

  const byState: Record<ReviewState, number> = {
    draft: 0, legacy_unreviewed: 0, pending_review: 0, changes_requested: 0, approved: 0, rejected: 0,
  };
  for (const r of own) byState[r.review.state]++;

  return {
    observedCount: own.length,
    demoCount: records.length - own.length,
    averageTotal: avg(scores.map((s) => s.total)),
    averageMethodRigor: avg(scores.map((s) => s.methodRigor)),
    averageEvidenceStrength: avg(scores.map((s) => s.evidenceStrength)),
    officialSourceRate:
      approved.length === 0
        ? null
        : Math.round(
            (scores.filter((s) =>
              s.dimensions
                .find((d) => d.id === "source_quality")!
                .signals.some((g) => g.id === "source_official_confirmed" && g.outcome === "met")
            ).length /
              approved.length) *
              100
          ),
    byClassification,
    byState,
  };
}

export type { Classification, EvidenceFile, Language, ScoreResult };
