/**
 * Migracion de `traza-cases-v1` a `traza-cases-v2`.
 *
 * PRINCIPIO RECTOR: no perder nada y no mentir sobre nada.
 *
 * - v1 se LEE, jamas se escribe ni se borra. Queda intacta como via de vuelta.
 * - Cada registro se valida antes de convertirse. Los que no pasan no se
 *   descartan en silencio: se cuentan, se explican y se conservan en v1.
 * - Los puntajes de v1 NO se migran. Procedian de safeScore(), una funcion ya
 *   reemplazada; presentarlos como vigentes seria exhibir el defecto corregido.
 *   El puntaje se recalcula siempre con el motor actual.
 * - La migracion es idempotente: ejecutarla dos veces no duplica casos.
 * - Si una conversion falla, el resto sobrevive y la aplicacion sigue en pie.
 */

import type { Classification, EvidenceFile, Language } from "../scoring/types.ts";
import type { CaseRecord, ContentLanguage, ReviewState } from "./case-record.ts";

export const V1_KEY = "traza-cases-v1";
export const V2_KEY = "traza-cases-v2";

/** Forma de un registro v1, tal como lo escribia la version anterior. */
type LegacyCase = {
  id: string;
  claimEs: string;
  claimEn: string;
  region: string;
  topic: string;
  sourceTitle: string;
  sourceUrl: string;
  evidenceEs: string;
  evidenceEn: string;
  uncertaintyEs: string;
  uncertaintyEn: string;
  classification: Classification;
  score: number;
  createdAt: string;
  officialSource: boolean;
  isDemo: boolean;
};

export type SkipReason =
  | "json_invalido"
  | "no_es_lista"
  | "registro_no_es_objeto"
  | "sin_id"
  | "sin_afirmacion"
  | "clasificacion_desconocida"
  | "fecha_invalida"
  | "ya_migrado"
  | "error_de_conversion";

export type MigrationReport = {
  /** Version de origen detectada. */
  from: "v1" | "desconocida" | "ninguna";
  /** Registros hallados en el origen. */
  found: number;
  migrated: CaseRecord[];
  /** Registros no convertidos, con su motivo. Nunca se eliminan de v1. */
  skipped: Array<{ id: string; reason: SkipReason; detail?: string }>;
  /** Cierto si v1 permanece disponible para volver atras. */
  rollbackAvailable: boolean;
  /** Copia literal del contenido de v1, para respaldo previo a migrar. */
  backup: string | null;
};

const CLASIFICACIONES: Classification[] = ["verified", "partial", "false", "review"];

function esFechaISO(v: unknown): v is string {
  if (typeof v !== "string" || !v.trim()) return false;
  const d = new Date(v);
  return !Number.isNaN(d.getTime());
}

function esLegacy(v: unknown): v is LegacyCase {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  return typeof r.id === "string" && typeof r.classification === "string";
}

/**
 * Detecta el idioma original y si hay traduccion real.
 *
 * v1 escribia `claimEs: form.claim, claimEn: form.claim`, es decir el MISMO
 * texto en ambos campos presentandolo como traduccion. Cuando los dos textos
 * coinciden, no hubo traduccion: se conserva un solo idioma y se declara.
 */
function resolverIdioma(a: string, b: string): { lang: ContentLanguage; traducido: boolean } {
  const es = (a ?? "").trim();
  const en = (b ?? "").trim();

  // Textos distintos en ambos campos: hubo traduccion real. El original es el
  // campo espanol, que es donde v1 escribia primero.
  if (es && en && es !== en) return { lang: "es", traducido: true };

  // Mismo texto duplicado: v1 lo copiaba de un campo a otro. No hubo traduccion
  // y NO se puede saber en que idioma se escribio. Suponerlo seria inventar un
  // dato sobre el registro de otra persona.
  if (es && en && es === en) return { lang: "und", traducido: false };

  // Un solo campo con contenido: tampoco es concluyente. v1 escribia siempre en
  // ambos, asi que un unico campo relleno significa datos parciales, no idioma
  // declarado.
  if (es || en) return { lang: "und", traducido: false };

  return { lang: "und", traducido: false };
}

function convertir(legacy: LegacyCase, now: string): CaseRecord {
  const { lang } = resolverIdioma(legacy.claimEs, legacy.claimEn);
  // Con idioma indeterminado se conserva una sola version: la primera no vacia.
  const pick = (es: string, en: string) => (lang === "en" ? en || es : es || en) ?? "";

  const file: EvidenceFile = {
    claim: {
      text: pick(legacy.claimEs, legacy.claimEn),
      channel: "",
      region: legacy.region ?? "",
      topic: legacy.topic ?? "",
    },
    source: {
      title: legacy.sourceTitle ?? "",
      url: legacy.sourceUrl ?? "",
      issuer: "",
      publishedAt: "",
      // La casilla de v1 era autodeclarada; el motor la contrasta contra el
      // dominio, asi que se traslada como declaracion, no como hecho.
      declaredKind: legacy.officialSource ? "primary_official" : "unknown",
    },
    crossCheck: {
      issuer: "",
      dataDate: "",
      period: "",
      unit: "",
      scope: "",
      statement: pick(legacy.evidenceEs, legacy.evidenceEn),
    },
    limits: {
      // v1 tenia un unico campo de incertidumbre. Se traslada a "vacios" y los
      // otros dos quedan en blanco: inventarlos falsearia el expediente.
      gaps: pick(legacy.uncertaintyEs, legacy.uncertaintyEn),
      pendingSources: "",
      whatWouldChange: "",
    },
    classification: legacy.classification,
  };

  /*
    Estado de revision.

    v1 no tenia moderacion: nadie reviso nunca estos casos. Marcarlos como
    `approved` afirmaria que una persona los valido, que es precisamente la
    clase de afirmacion falsa que TRAZA existe para evitar. Tampoco pueden
    entrar en la cola: nadie los ha enviado a revisar.

    Van a `legacy_unreviewed`: visibles para su propietario en su propia
    seccion, fuera del registro publicado, sin contar como moderados, y con la
    opcion de que la persona los envie a revision cuando quiera.
  */
  const state: ReviewState = "legacy_unreviewed";
  const reason = "Importado de una version anterior; pendiente de revision.";

  return {
    id: legacy.id,
    createdAt: esFechaISO(legacy.createdAt) ? legacy.createdAt : now,
    updatedAt: now,
    isDemo: legacy.isDemo === true,
    lang,
    file,
    review: { state, log: [{ at: now, state, reason }] },
  };
}

/**
 * Migra desde una cadena cruda de v1.
 *
 * `existentes` son los registros ya presentes en v2: sus identificadores se
 * usan para no duplicar si la migracion se ejecuta varias veces.
 */
export function migrateFromV1(
  rawV1: string | null,
  existentes: CaseRecord[],
  now: string
): MigrationReport {
  const base: MigrationReport = {
    from: "ninguna",
    found: 0,
    migrated: [],
    skipped: [],
    rollbackAvailable: rawV1 !== null,
    backup: rawV1,
  };

  if (rawV1 === null || rawV1.trim() === "") return base;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawV1);
  } catch {
    return { ...base, from: "desconocida", skipped: [{ id: "(todo)", reason: "json_invalido" }] };
  }

  if (!Array.isArray(parsed)) {
    return { ...base, from: "desconocida", skipped: [{ id: "(todo)", reason: "no_es_lista" }] };
  }

  const yaPresentes = new Set(existentes.map((r) => r.id));
  const migrated: CaseRecord[] = [];
  const skipped: MigrationReport["skipped"] = [];

  parsed.forEach((item, i) => {
    const etiqueta =
      typeof item === "object" && item !== null && typeof (item as { id?: unknown }).id === "string"
        ? (item as { id: string }).id
        : `#${i}`;

    if (!esLegacy(item)) {
      skipped.push({ id: etiqueta, reason: "registro_no_es_objeto" });
      return;
    }
    if (!item.id.trim()) {
      skipped.push({ id: etiqueta, reason: "sin_id" });
      return;
    }
    if (yaPresentes.has(item.id) || migrated.some((m) => m.id === item.id)) {
      skipped.push({ id: item.id, reason: "ya_migrado" });
      return;
    }
    const texto = `${item.claimEs ?? ""}${item.claimEn ?? ""}`.trim();
    if (!texto) {
      skipped.push({ id: item.id, reason: "sin_afirmacion" });
      return;
    }
    if (!CLASIFICACIONES.includes(item.classification)) {
      skipped.push({
        id: item.id,
        reason: "clasificacion_desconocida",
        detail: String(item.classification),
      });
      return;
    }

    try {
      migrated.push(convertir(item, now));
    } catch (e) {
      // Una conversion fallida no puede tumbar la aplicacion ni el resto del lote.
      skipped.push({
        id: item.id,
        reason: "error_de_conversion",
        detail: e instanceof Error ? e.message : String(e),
      });
    }
  });

  return { from: "v1", found: parsed.length, migrated, skipped, rollbackAvailable: true, backup: rawV1 };
}

/** Resumen legible para mostrar a la persona tras migrar. */
export function describeMigration(r: MigrationReport, lang: Language): string {
  if (r.from === "ninguna") {
    return lang === "es" ? "No había datos anteriores que migrar." : "There was no earlier data to migrate.";
  }
  if (r.from === "desconocida") {
    return lang === "es"
      ? "Se encontraron datos anteriores en un formato no reconocido. No se ha modificado nada; tus datos siguen intactos."
      : "Earlier data was found in an unrecognised format. Nothing was changed; your data remains intact.";
  }
  const m = r.migrated.length;
  const s = r.skipped.length;
  return lang === "es"
    ? `Se migraron ${m} de ${r.found} casos. ${s} quedaron sin migrar y siguen guardados en la versión anterior. Los puntajes se recalcularon con el método vigente.`
    : `Migrated ${m} of ${r.found} cases. ${s} were not migrated and remain stored in the previous version. Scores were recalculated with the current method.`;
}

/** Nombre de archivo del respaldo previo a migrar. */
export function backupFilename(now: string): string {
  return `traza-respaldo-v1-${now.slice(0, 10)}.json`;
}
