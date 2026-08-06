/**
 * Modelo de datos del expediente de evidencia TRAZA.
 *
 * Cada bloque corresponde a un paso del protocolo. El paso 3 pasa de ser un
 * campo de texto libre a campos estructurados, porque "contrastar el registro
 * oficial" exige poder comprobar emisor, fecha, periodo, unidad, alcance y
 * contexto por separado. Un solo textarea no permite evaluar eso, solo contarlo.
 */

export type Language = "es" | "en";

/** Las cuatro clasificaciones del protocolo. No se anaden ni se quitan. */
export type Classification = "verified" | "partial" | "false" | "review";

/**
 * Naturaleza de la fuente, declarada por la persona y CONTRASTADA por el motor
 * contra el dominio real de la URL. La autodeclaracion nunca puntua por si sola.
 */
export type SourceKind =
  | "primary_official"     // registro emitido por la entidad responsable del dato
  | "primary_nonofficial"  // documento primario no estatal (acta, informe propio)
  | "secondary"            // prensa, agregadores, terceros que citan a otro
  | "unknown";             // sin determinar

/** Paso 2 — Llegar a la fuente primaria. */
export type SourceRecord = {
  title: string;
  url: string;
  /** Entidad que emite el documento. */
  issuer: string;
  /** Fecha de publicacion de la fuente, ISO 8601 (YYYY-MM-DD) o vacio. */
  publishedAt: string;
  /** Naturaleza declarada por la persona. Se contrasta, no se cree. */
  declaredKind: SourceKind;
};

/**
 * Paso 3 — Contrastar el registro oficial.
 * Seis campos separados: sin ellos no se puede evaluar si la evidencia
 * respalda la afirmacion o solo la acompana.
 */
export type CrossCheck = {
  /** Quien emite el dato concreto (puede diferir del emisor del documento). */
  issuer: string;
  /** Fecha a la que corresponde el dato, no la de publicacion. */
  dataDate: string;
  /** Periodo que cubre el dato: "2026", "enero-marzo 2026", "acumulado 2024-2026". */
  period: string;
  /** Unidad de medida: "soles corrientes", "personas", "% del total". */
  unit: string;
  /** Alcance geografico o poblacional: "distrito de Chota", "nacional". */
  scope: string;
  /** Que demuestra exactamente la fuente, en prosa. */
  statement: string;
};

/**
 * Paso 4 — Declarar limites.
 * Tres campos separados para que "declarar limites" no se satisfaga
 * escribiendo "no se" en un textarea.
 */
export type Limits = {
  /** Vacios concretos: que no cubre la evidencia. */
  gaps: string;
  /** Fuentes pendientes de consultar o solicitar. */
  pendingSources: string;
  /** Que hallazgo cambiaria la conclusion. */
  whatWouldChange: string;
};

/** Paso 1 — Aislar la afirmacion. */
export type ClaimBlock = {
  /** La proposicion concreta y verificable. */
  text: string;
  /** Donde circulaba. */
  channel: string;
  region: string;
  topic: string;
};

/** Expediente completo: la unidad que se puntua y que se somete a moderacion. */
export type EvidenceFile = {
  claim: ClaimBlock;
  source: SourceRecord;
  crossCheck: CrossCheck;
  limits: Limits;
  /** Paso 5 — la categoria mas prudente que la evidencia permita. */
  classification: Classification;
};

// ---------------------------------------------------------------------------
// Resultado de la puntuacion
// ---------------------------------------------------------------------------

/** Identificadores estables de las cinco dimensiones, alineadas con los pasos. */
export type DimensionId =
  | "claim_precision"      // paso 1
  | "source_quality"       // paso 2
  | "record_crosscheck"    // paso 3
  | "epistemic_honesty"    // paso 4
  | "classification_care"; // paso 5

/**
 * Una senal individual dentro de una dimension. Se muestra a la persona para
 * que entienda POR QUE obtuvo su puntaje: el requisito de explicabilidad no se
 * cumple con un numero.
 */
export type Signal = {
  id: string;
  /** true = suma, false = no se cumplio, "penalty" = resta. */
  outcome: "met" | "unmet" | "penalty";
  points: number;
  /** Explicacion bilingue, dirigida a la persona, en segunda persona. */
  labelEs: string;
  labelEn: string;
};

export type DimensionScore = {
  id: DimensionId;
  /** Paso del protocolo al que corresponde (1-5). */
  step: number;
  earned: number;
  max: number;
  signals: Signal[];
};

/**
 * Motivo por el que el puntaje total quedo limitado por un techo.
 * El techo es la pieza que impide que la ausencia de evidencia verificable
 * se compense con prolijidad en el resto del expediente.
 */
export type Cap = {
  id: string;
  ceiling: number;
  reasonEs: string;
  reasonEn: string;
};

export type ScoreResult = {
  /** 0-100. Puntua el METODO, nunca el veredicto ni la popularidad. */
  total: number;
  /** Suma de dimensiones antes de aplicar techos. */
  rawTotal: number;
  /**
   * RIGOR METODOLOGICO (0-100). Mide lo que depende del criterio de la persona:
   * precision al aislar la afirmacion (paso 1), honestidad al declarar limites
   * (paso 4) y prudencia al clasificar (paso 5).
   *
   * Se informa por separado de `evidenceStrength` porque son cosas distintas y
   * confundirlas es lo que hacia injusta la heuristica anterior: alguien que
   * aplica el metodo impecablemente y descubre que el registro no existe tiene
   * rigor alto y evidencia nula. Ese expediente NO es un mal trabajo; es un
   * trabajo completo con un hallazgo negativo.
   */
  methodRigor: number;
  /**
   * FUERZA DE LA EVIDENCIA (0-100). Mide cuanta evidencia verificable se logro
   * reunir: calidad de la fuente (paso 2) y contraste del registro (paso 3).
   * Depende de que el dato exista y sea accesible, no solo del esfuerzo.
   */
  evidenceStrength: number;
  dimensions: DimensionScore[];
  /** Techos aplicados, si los hubo. */
  caps: Cap[];
  /**
   * Banda cualitativa. Deliberadamente NO se llama "nivel" ni se acompana de
   * medallas: no es un ranking entre personas, es una lectura del expediente.
   */
  band: "insufficient" | "developing" | "solid" | "exemplary";
  /**
   * SIEMPRE true. El motor no publica, no clasifica y no decide verdad.
   * Se emite como parte del resultado para que ninguna ruta de codigo pueda
   * consumir un puntaje sin recibir tambien este recordatorio.
   */
  requiresHumanReview: true;
};
