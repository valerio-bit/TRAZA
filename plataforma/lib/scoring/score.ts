/**
 * Motor de puntuacion metodologica de TRAZA.
 *
 * QUE SE PUNTUA: el metodo. Nunca el veredicto, nunca la popularidad, nunca
 * quien formulo la afirmacion.
 *
 * Sustituye a safeScore(), que otorgaba 20 puntos de regalo, media tres de sus
 * seis criterios por longitud de cadena y aceptaba la cadena literal "http"
 * como fuente valida. Medido sobre la funcion anterior: basura pura obtenia
 * 100/100, una investigacion real 76/100 y un caso honesto 58/100.
 *
 * GARANTIAS ESTRUCTURALES DE ESTE MODULO:
 *  1. No recibe identidad de autor. La firma de score() solo acepta el
 *     expediente, por lo que es imposible puntuar distinto segun quien escriba.
 *  2. No decide ni sugiere si una afirmacion es verdadera o falsa. Solo evalua
 *     si la clasificacion que la persona eligio esta respaldada por su evidencia.
 *  3. No publica. Devuelve requiresHumanReview: true de forma invariable.
 *  4. Ninguna dimension puntua por longitud de texto.
 */

import type {
  Cap,
  Classification,
  DimensionId,
  DimensionScore,
  EvidenceFile,
  ScoreResult,
  Signal,
} from "./types.ts";
import {
  inspectUrl,
  looksLikeFiller,
  matchOfficialDomain,
  sharesSubstantiveTerms,
} from "./sources.ts";

const has = (v: string | undefined | null): boolean => Boolean((v ?? "").trim());

/** Un campo cuenta como diligenciado si tiene contenido y no es relleno. */
const meaningful = (v: string | undefined | null): boolean =>
  has(v) && !looksLikeFiller(v);

function signal(
  id: string,
  met: boolean,
  points: number,
  labelEs: string,
  labelEn: string
): Signal {
  return { id, outcome: met ? "met" : "unmet", points: met ? points : 0, labelEs, labelEn };
}

function penalty(id: string, points: number, labelEs: string, labelEn: string): Signal {
  return { id, outcome: "penalty", points: -Math.abs(points), labelEs, labelEn };
}

/** Marcadores de opinion: descalifican una afirmacion como proposicion verificable. */
const OPINION_MARKERS =
  /\b(creo|opino|pienso|me parece|deberia|deberian|es terrible|es genial|es horrible|es lo mejor|es lo peor|obviamente|claramente|sin duda|nadie puede negar|todo el mundo sabe|i think|i believe|in my opinion|should be|is terrible|is amazing|is the best|is the worst|obviously|clearly|no one can deny|everybody knows)\b/i;

/** Elementos que hacen comprobable una afirmacion: cifra, fecha, magnitud. */
const VERIFIABLE_ANCHOR =
  /(\d[\d.,]*\s*(%|por ciento|percent|soles|s\/|usd|\$|millones|million|mil|habitantes|personas|dias|days|meses|months|anos|años|years))|(\b(19|20)\d{2}\b)|(\b\d[\d.,]{2,}\b)/i;

// ---------------------------------------------------------------------------
// Dimension 1 — Paso 1: Aislar la afirmacion  (18 puntos)
// ---------------------------------------------------------------------------
function scoreClaimPrecision(file: EvidenceFile): DimensionScore {
  const text = file.claim.text ?? "";
  const signals: Signal[] = [];

  const notFiller = meaningful(text);
  signals.push(
    signal("claim_present", notFiller, 6,
      "Escribiste una afirmacion con contenido real.",
      "You wrote a claim with actual content.")
  );

  // Verificable: contiene un anclaje comprobable (cifra, fecha, magnitud).
  const anchored = notFiller && VERIFIABLE_ANCHOR.test(text);
  signals.push(
    signal("claim_verifiable_anchor", anchored, 7,
      "La afirmacion incluye un dato comprobable (cifra, fecha o magnitud).",
      "The claim includes something checkable (a figure, date or magnitude).")
  );

  // Contexto: canal, region y tema situan la afirmacion.
  const situated = has(file.claim.channel) && has(file.claim.region) && has(file.claim.topic);
  signals.push(
    signal("claim_situated", situated, 5,
      "Registraste donde circulaba, en que region y sobre que tema.",
      "You recorded where it circulated, in which region and on what topic.")
  );

  // Penalizacion: es una opinion, no una proposicion verificable.
  if (notFiller && OPINION_MARKERS.test(text)) {
    signals.push(
      penalty("claim_is_opinion", 6,
        "Esto esta redactado como opinion. El paso 1 pide una proposicion que pueda comprobarse.",
        "This reads as an opinion. Step 1 asks for a proposition that can be checked.")
    );
  }

  return finalize("claim_precision", 1, signals, 18);
}

// ---------------------------------------------------------------------------
// Dimension 2 — Paso 2: Llegar a la fuente primaria  (24 puntos)
// ---------------------------------------------------------------------------
function scoreSourceQuality(file: EvidenceFile): DimensionScore {
  const { source, claim } = file;
  const url = inspectUrl(source.url);
  const official = url.valid ? matchOfficialDomain(url.normalizedHost) : { official: false };
  const signals: Signal[] = [];

  // Estructura real de URL. La cadena "http" NO pasa por aqui.
  signals.push(
    signal("source_url_valid", url.valid, 8,
      "La direccion de la fuente es una URL bien formada y accesible publicamente.",
      "The source address is a well-formed, publicly addressable URL.")
  );

  signals.push(
    signal("source_titled", meaningful(source.title), 3,
      "Identificaste el documento con un titulo.",
      "You identified the document with a title.")
  );

  signals.push(
    signal("source_issuer", meaningful(source.issuer), 3,
      "Registraste que entidad emite el documento.",
      "You recorded which entity issues the document.")
  );

  signals.push(
    signal("source_dated", isIsoDate(source.publishedAt), 3,
      "Registraste la fecha de publicacion de la fuente.",
      "You recorded the source's publication date.")
  );

  // Pertinencia: la fuente debe guardar relacion con la afirmacion.
  // Una URL valida pero ajena al tema no suma como evidencia.
  const relevant =
    url.valid &&
    sharesSubstantiveTerms(claim.text, source.title, source.issuer, file.crossCheck.statement);
  signals.push(
    signal("source_relevant", relevant, 4,
      "La fuente guarda relacion tematica con la afirmacion.",
      "The source is topically connected to the claim.")
  );

  // Oficialidad CONTRASTADA contra el dominio, no autodeclarada.
  const officialConfirmed = url.valid && official.official;
  signals.push(
    signal("source_official_confirmed", officialConfirmed, 3,
      "El dominio corresponde a una entidad oficial reconocida.",
      "The domain belongs to a recognised official entity.")
  );

  // Aviso: la persona declaro oficial una fuente cuyo dominio no lo es.
  // No es fraude — puede ser un PDF oficial alojado en otro sitio — pero el
  // moderador humano debe verlo.
  if (source.declaredKind === "primary_official" && url.valid && !official.official) {
    signals.push(
      penalty("source_official_unconfirmed", 3,
        "Marcaste la fuente como oficial, pero el dominio no lo confirma. Un moderador lo revisara.",
        "You marked the source as official, but the domain does not confirm it. A moderator will check.")
    );
  }

  return finalize("source_quality", 2, signals, 24);
}

// ---------------------------------------------------------------------------
// Dimension 3 — Paso 3: Contrastar el registro oficial  (26 puntos)
// ---------------------------------------------------------------------------
function scoreRecordCrosscheck(file: EvidenceFile): DimensionScore {
  const cc = file.crossCheck;
  const signals: Signal[] = [];

  // Los cinco elementos exigidos por el protocolo, cada uno por separado.
  const parts: Array<[string, boolean, number, string, string]> = [
    ["cc_issuer", meaningful(cc.issuer), 4, "Identificaste quien emite el dato.", "You identified who issues the data."],
    ["cc_date", isIsoDate(cc.dataDate), 4, "Registraste la fecha a la que corresponde el dato.", "You recorded the date the data refers to."],
    ["cc_period", meaningful(cc.period), 4, "Delimitaste el periodo que cubre.", "You delimited the period it covers."],
    ["cc_unit", meaningful(cc.unit), 4, "Especificaste la unidad de medida.", "You specified the unit of measurement."],
    ["cc_scope", meaningful(cc.scope), 4, "Definiste el alcance geografico o poblacional.", "You defined the geographic or population scope."],
  ];
  for (const [id, met, pts, es, en] of parts) signals.push(signal(id, met, pts, es, en));

  // Que demuestra exactamente la fuente, y su relacion con la afirmacion.
  const statementOk = meaningful(cc.statement);
  const connected = statementOk && sharesSubstantiveTerms(file.claim.text, cc.statement);
  signals.push(
    signal("cc_statement_connected", connected, 6,
      "Explicaste que demuestra la fuente y su relacion con la afirmacion.",
      "You explained what the source proves and how it relates to the claim.")
  );

  return finalize("record_crosscheck", 3, signals, 26);
}

// ---------------------------------------------------------------------------
// Dimension 4 — Paso 4: Declarar limites  (20 puntos)
// ---------------------------------------------------------------------------
/**
 * Esta dimension es el corazon de TRAZA. Un expediente que no encontro
 * evidencia pero declara con precision QUE falta, QUE fuente queda pendiente y
 * QUE cambiaria la conclusion obtiene aqui la puntuacion maxima. Declarar
 * incertidumbre es un logro metodologico, no un fracaso.
 */
function scoreEpistemicHonesty(file: EvidenceFile): DimensionScore {
  const l = file.limits;
  const signals: Signal[] = [];

  signals.push(
    signal("limits_gaps", meaningful(l.gaps), 7,
      "Declaraste con precision que NO cubre tu evidencia.",
      "You precisely stated what your evidence does NOT cover.")
  );

  signals.push(
    signal("limits_pending", meaningful(l.pendingSources), 6,
      "Identificaste que fuentes quedan pendientes de consultar o solicitar.",
      "You identified which sources remain to be consulted or requested.")
  );

  signals.push(
    signal("limits_falsifiable", meaningful(l.whatWouldChange), 7,
      "Dijiste que hallazgo cambiaria tu conclusion. Eso es pensamiento falsable.",
      "You stated which finding would change your conclusion. That is falsifiable thinking.")
  );

  return finalize("epistemic_honesty", 4, signals, 20);
}

// ---------------------------------------------------------------------------
// Dimension 5 — Paso 5: Clasificar con evidencia  (12 puntos)
// ---------------------------------------------------------------------------
/**
 * No evalua si la clasificacion es CORRECTA — eso lo decide una persona, nunca
 * el motor. Evalua si la clasificacion elegida esta RESPALDADA por la evidencia
 * que la propia persona aporto.
 *
 * Ser mas prudente de lo que la evidencia permitiria nunca se penaliza.
 * Exceder la evidencia si.
 */
function scoreClassificationCare(file: EvidenceFile, ev: EvidenceStrength): DimensionScore {
  const signals: Signal[] = [];
  const assertive = file.classification === "verified" || file.classification === "false";

  // Sin afirmacion no hay expediente, y sin expediente no hay nada que clasificar.
  // El valor por defecto del formulario es "en investigacion": si esta dimension
  // puntuara igualmente, un formulario vacio recibiria puntos de regalo — el vicio
  // exacto de safeScore() que este motor existe para erradicar.
  if (!ev.hasSubstance) {
    signals.push(
      signal("class_backed", false, 12,
        "La clasificacion se evaluara cuando el expediente tenga contenido.",
        "The classification will be assessed once the file has content.")
    );
    return finalize("classification_care", 5, signals, 12);
  }

  // Informativa, CERO puntos. Elegir una casilla no es un logro metodologico:
  // el formulario siempre trae una clasificacion seleccionada, asi que puntuarla
  // seria regalar puntos por existir. Solo puntua que este RESPALDADA.
  signals.push(
    signal("class_chosen", true, 0,
      "Elegiste una clasificacion y quedara sujeta a revision humana.",
      "You chose a classification and it will remain subject to human review.")
  );

  // Una clasificacion asertiva exige fuente verificable Y contraste del registro.
  const backed = assertive
    ? ev.verifiableSource && ev.crosscheckSolid
    : file.classification === "partial"
      ? ev.verifiableSource
      : true; // "en investigacion" siempre esta respaldada: es la categoria prudente

  signals.push(
    signal("class_backed", backed, 12,
      "La clasificacion que elegiste esta respaldada por la evidencia que aportaste.",
      "The classification you chose is supported by the evidence you provided.")
  );

  if (!backed) {
    signals.push(
      penalty("class_overreach", 8,
        assertive
          ? "Tu conclusion excede tu evidencia. Sin fuente verificable y registro contrastado, la categoria prudente es «En investigacion»."
          : "Tu conclusion excede tu evidencia. Sin una fuente verificable, la categoria prudente es «En investigacion».",
        assertive
          ? "Your conclusion exceeds your evidence. Without a verifiable source and a checked record, the cautious category is “Under review”."
          : "Your conclusion exceeds your evidence. Without a verifiable source, the cautious category is “Under review”.")
    );
  }

  return finalize("classification_care", 5, signals, 12);
}

// ---------------------------------------------------------------------------
// Techos
// ---------------------------------------------------------------------------
type EvidenceStrength = {
  verifiableSource: boolean;
  relevantSource: boolean;
  crosscheckSolid: boolean;
  fillerDetected: boolean;
  honestyStrong: boolean;
  /** Hay una afirmacion real. Sin ella no existe expediente que evaluar. */
  hasSubstance: boolean;
  /** Ningun campo del paso 4 fue diligenciado. */
  limitsAbsent: boolean;
};

function assessEvidence(file: EvidenceFile): EvidenceStrength {
  const url = inspectUrl(file.source.url);
  const cc = file.crossCheck;

  const crosscheckFields = [cc.issuer, cc.dataDate, cc.period, cc.unit, cc.scope];
  const crosscheckSolid = crosscheckFields.filter(meaningful).length >= 4 && meaningful(cc.statement);

  const fillerDetected =
    [file.claim.text, cc.statement, file.limits.gaps]
      .filter(has)
      .some((t) => looksLikeFiller(t));

  const honestyStrong =
    meaningful(file.limits.gaps) &&
    meaningful(file.limits.pendingSources) &&
    meaningful(file.limits.whatWouldChange);

  return {
    verifiableSource: url.valid,
    relevantSource:
      url.valid &&
      sharesSubstantiveTerms(file.claim.text, file.source.title, file.source.issuer, cc.statement),
    crosscheckSolid,
    fillerDetected,
    honestyStrong,
    hasSubstance: meaningful(file.claim.text),
    limitsAbsent:
      !has(file.limits.gaps) &&
      !has(file.limits.pendingSources) &&
      !has(file.limits.whatWouldChange),
  };
}

function computeCaps(file: EvidenceFile, ev: EvidenceStrength): Cap[] {
  const caps: Cap[] = [];

  // Relleno: el expediente no puede superar una banda insuficiente.
  if (ev.fillerDetected) {
    caps.push({
      id: "cap_filler",
      ceiling: 25,
      reasonEs: "Se detecto texto de relleno sin contenido informativo. Un expediente asi no puede puntuar alto.",
      reasonEn: "Filler text with no informational content was detected. Such a file cannot score high.",
    });
  }

  // Sin fuente verificable: techo alto, no castigo. Un expediente honesto que
  // no encontro el registro sigue siendo metodologicamente solido, pero no
  // puede ser ejemplar: le falta la evidencia.
  if (!ev.verifiableSource) {
    caps.push({
      id: "cap_no_verifiable_source",
      ceiling: ev.honestyStrong ? 72 : 55,
      reasonEs: ev.honestyStrong
        ? "No hay fuente verificable, pero declaraste tus limites con precision. Tu metodo es solido; el expediente queda abierto."
        : "No hay una fuente verificable y los limites no estan declarados con precision.",
      reasonEn: ev.honestyStrong
        ? "There is no verifiable source, but you stated your limits precisely. Your method is solid; the file stays open."
        : "There is no verifiable source and the limits are not stated precisely.",
    });
  }

  // Paso 4 omitido por completo. Declarar limites no es un extra opcional que
  // mejora la nota: es un paso obligatorio del protocolo. Un expediente que lo
  // salta esta incompleto por mucha fuente que aporte, y no puede competir con
  // uno que no hallo evidencia pero declaro con precision que le faltaba.
  if (ev.hasSubstance && ev.limitsAbsent) {
    caps.push({
      id: "cap_no_limits",
      ceiling: 60,
      reasonEs: "No declaraste ningun limite. El paso 4 del protocolo es obligatorio: sin el, el expediente esta incompleto.",
      reasonEn: "You declared no limits. Step 4 of the protocol is mandatory: without it, the file is incomplete.",
    });
  }

  // Fuente valida pero ajena al tema: no cuenta como evidencia.
  if (ev.verifiableSource && !ev.relevantSource) {
    caps.push({
      id: "cap_irrelevant_source",
      ceiling: 58,
      reasonEs: "La fuente es una URL valida, pero no se aprecia relacion con la afirmacion. Una fuente ajena al tema no sostiene una conclusion.",
      reasonEn: "The source is a valid URL, but no connection to the claim is apparent. An unrelated source does not support a conclusion.",
    });
  }

  // Conclusion que excede la evidencia.
  const assertive = file.classification === "verified" || file.classification === "false";
  if (assertive && !(ev.verifiableSource && ev.crosscheckSolid)) {
    caps.push({
      id: "cap_overreach",
      ceiling: 45,
      reasonEs: "Clasificaste de forma asertiva sin fuente verificable y registro contrastado. La conclusion excede la evidencia.",
      reasonEn: "You classified assertively without a verifiable source and a checked record. The conclusion exceeds the evidence.",
    });
  }

  return caps;
}

// ---------------------------------------------------------------------------
// API publica
// ---------------------------------------------------------------------------

/**
 * Puntua un expediente.
 *
 * No recibe — ni puede recibir — identidad de autor, region de origen, ni
 * ningun dato de quien formulo la afirmacion. Los mismos criterios se aplican
 * a todo expediente por construccion, no por politica.
 */
export function score(file: EvidenceFile): ScoreResult {
  const ev = assessEvidence(file);

  const dimensions: DimensionScore[] = [
    scoreClaimPrecision(file),
    scoreSourceQuality(file),
    scoreRecordCrosscheck(file),
    scoreEpistemicHonesty(file),
    scoreClassificationCare(file, ev),
  ];

  const rawTotal = clamp(dimensions.reduce((sum, d) => sum + d.earned, 0), 0, 100);

  const caps = computeCaps(file, ev);
  const ceiling = caps.reduce((min, c) => Math.min(min, c.ceiling), 100);
  const total = Math.min(rawTotal, ceiling);

  // Dos lecturas separadas del mismo expediente. Mezclarlas en un unico numero
  // es lo que hacia opaca la puntuacion: no permitia distinguir a quien aplico
  // mal el metodo de quien lo aplico bien y no hallo registro.
  const rigorDims: DimensionId[] = ["claim_precision", "epistemic_honesty", "classification_care"];
  const evidenceDims: DimensionId[] = ["source_quality", "record_crosscheck"];
  const pct = (ids: DimensionId[]) => {
    const sel = dimensions.filter((d) => ids.includes(d.id));
    const max = sel.reduce((s, d) => s + d.max, 0);
    const got = sel.reduce((s, d) => s + d.earned, 0);
    return max === 0 ? 0 : Math.round((got / max) * 100);
  };

  return {
    total,
    rawTotal,
    methodRigor: pct(rigorDims),
    evidenceStrength: pct(evidenceDims),
    dimensions,
    caps,
    band: bandFor(total),
    requiresHumanReview: true,
  };
}

/** Bandas cualitativas. No son medallas ni niveles: describen el expediente. */
function bandFor(total: number): ScoreResult["band"] {
  if (total < 40) return "insufficient";
  if (total < 65) return "developing";
  if (total < 85) return "solid";
  return "exemplary";
}

export const BAND_LABELS: Record<ScoreResult["band"], { es: string; en: string }> = {
  insufficient: { es: "Insuficiente", en: "Insufficient" },
  developing: { es: "En desarrollo", en: "Developing" },
  solid: { es: "Solido", en: "Solid" },
  exemplary: { es: "Ejemplar", en: "Exemplary" },
};

export const DIMENSION_LABELS: Record<
  DimensionScore["id"],
  { es: string; en: string }
> = {
  claim_precision: { es: "Precision de la afirmacion", en: "Claim precision" },
  source_quality: { es: "Calidad de la fuente", en: "Source quality" },
  record_crosscheck: { es: "Contraste del registro", en: "Record cross-check" },
  epistemic_honesty: { es: "Honestidad sobre los limites", en: "Honesty about limits" },
  classification_care: { es: "Prudencia al clasificar", en: "Care when classifying" },
};

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

function finalize(
  id: DimensionScore["id"],
  step: number,
  signals: Signal[],
  max: number
): DimensionScore {
  const earned = clamp(signals.reduce((sum, s) => sum + s.points, 0), 0, max);
  return { id, step, earned, max, signals };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/** Exige ISO 8601 real y una fecha construible. "ayer" o "2026" no pasan. */
function isIsoDate(value: string | undefined | null): boolean {
  const v = (value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Expediente vacio, para inicializar formularios. */
export function emptyEvidenceFile(): EvidenceFile {
  return {
    claim: { text: "", channel: "", region: "", topic: "" },
    source: { title: "", url: "", issuer: "", publishedAt: "", declaredKind: "unknown" },
    crossCheck: { issuer: "", dataDate: "", period: "", unit: "", scope: "", statement: "" },
    limits: { gaps: "", pendingSources: "", whatWouldChange: "" },
    classification: "review",
  };
}

export type { Classification, EvidenceFile, ScoreResult };
