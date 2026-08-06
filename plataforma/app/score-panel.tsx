"use client";

/**
 * Presentacion del puntaje.
 *
 * Regla de diseno que gobierna este componente: un unico numero grande miente.
 * Un expediente honesto que no hallo el registro obtiene 56/100, y leido solo
 * ese numero parece un trabajo deficiente. Por eso el total NUNCA aparece solo:
 * va siempre acompanado de las dos medidas que lo componen —rigor metodologico
 * y fuerza de la evidencia— y del desglose de los cinco pasos.
 *
 * Tampoco se muestra un medidor que suba mientras se escribe: eso convertiria
 * el protocolo en un juego de maximizar el numero antes de leer el metodo.
 * El desglose aparece cuando el trabajo ya esta hecho.
 */

import { BAND_LABELS, DIMENSION_LABELS } from "../lib/scoring/score.ts";
import type { Language, ScoreResult } from "../lib/scoring/types.ts";

const COPY = {
  es: {
    total: "Puntaje del método",
    rigor: "Rigor metodológico",
    evidence: "Fuerza de la evidencia",
    rigorHelp: "Cómo aplicaste el método: aislar la afirmación, declarar límites y clasificar con prudencia.",
    evidenceHelp: "Cuánta evidencia verificable lograste reunir: la fuente y el contraste del registro.",
    notVeracity: "Esto mide tu método, no si la afirmación es verdadera. Solo una persona decide eso.",
    breakdown: "Desglose por paso",
    earned: "obtenidos",
    caps: "Límites aplicados",
    obtained: "Lo que sumaste",
    missing: "Lo que falta",
    penalty: "Descuento",
    humanReview: "Revisión humana obligatoria antes de publicar",
    steps: [
      "1 · Aislar la afirmación",
      "2 · Llegar a la fuente primaria",
      "3 · Contrastar el registro oficial",
      "4 · Declarar límites",
      "5 · Clasificar con evidencia",
    ],
  },
  en: {
    total: "Method score",
    rigor: "Methodological rigour",
    evidence: "Strength of evidence",
    rigorHelp: "How you applied the method: isolating the claim, declaring limits and classifying cautiously.",
    evidenceHelp: "How much verifiable evidence you gathered: the source and the record cross-check.",
    notVeracity: "This measures your method, not whether the claim is true. Only a person decides that.",
    breakdown: "Breakdown by step",
    earned: "earned",
    caps: "Limits applied",
    obtained: "What you earned",
    missing: "What is missing",
    penalty: "Deduction",
    humanReview: "Human review required before publishing",
    steps: [
      "1 · Isolate the claim",
      "2 · Reach the primary source",
      "3 · Check the official record",
      "4 · Declare limitations",
      "5 · Classify with evidence",
    ],
  },
} as const;

export function ScorePanel({ result, lang }: { result: ScoreResult; lang: Language }) {
  const c = COPY[lang];

  return (
    <section className="score-panel" aria-labelledby="score-panel-title">
      <h3 id="score-panel-title" className="score-panel-title">
        {c.total}
      </h3>

      {/* Las tres cifras juntas. El total nunca aparece aislado. */}
      <div className="score-figures">
        <p className="score-total">
          <strong>{result.total}</strong>
          <span aria-hidden="true">/100</span>
          <em>{BAND_LABELS[result.band][lang]}</em>
        </p>

        <dl className="score-split">
          <div>
            <dt>{c.rigor}</dt>
            <dd>
              <strong>{result.methodRigor}%</strong>
              <Meter value={result.methodRigor} label={c.rigor} />
            </dd>
            <p>{c.rigorHelp}</p>
          </div>
          <div>
            <dt>{c.evidence}</dt>
            <dd>
              <strong>{result.evidenceStrength}%</strong>
              <Meter value={result.evidenceStrength} label={c.evidence} />
            </dd>
            <p>{c.evidenceHelp}</p>
          </div>
        </dl>
      </div>

      <p className="score-disclaimer">{c.notVeracity}</p>

      <h4 className="score-breakdown-title">{c.breakdown}</h4>
      <ol className="score-dimensions">
        {result.dimensions.map((d) => {
          const obtenidas = d.signals.filter((s) => s.outcome === "met");
          const faltantes = d.signals.filter((s) => s.outcome === "unmet");
          const descuentos = d.signals.filter((s) => s.outcome === "penalty");
          return (
            <li key={d.id} className="score-dimension">
              <p className="score-dimension-head">
                <span className="score-dimension-name">{c.steps[d.step - 1]}</span>
                <span className="score-dimension-value">
                  {d.earned}/{d.max} {c.earned}
                </span>
              </p>
              <Meter value={(d.earned / d.max) * 100} label={DIMENSION_LABELS[d.id][lang]} />

              {obtenidas.length > 0 && (
                <>
                  <p className="score-signal-group">{c.obtained}</p>
                  <ul className="score-signals met">
                    {obtenidas.map((s) => (
                      <li key={s.id}>
                        <span aria-hidden="true">✓</span> {lang === "es" ? s.labelEs : s.labelEn}
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {faltantes.length > 0 && (
                <>
                  <p className="score-signal-group">{c.missing}</p>
                  <ul className="score-signals unmet">
                    {faltantes.map((s) => (
                      <li key={s.id}>
                        <span aria-hidden="true">·</span> {lang === "es" ? s.labelEs : s.labelEn}
                      </li>
                    ))}
                  </ul>
                </>
              )}

              {descuentos.length > 0 && (
                <>
                  <p className="score-signal-group">{c.penalty}</p>
                  <ul className="score-signals penalty">
                    {descuentos.map((s) => (
                      <li key={s.id}>
                        <span aria-hidden="true">−</span> {lang === "es" ? s.labelEs : s.labelEn}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </li>
          );
        })}
      </ol>

      {result.caps.length > 0 && (
        <>
          <h4 className="score-breakdown-title">{c.caps}</h4>
          <ul className="score-caps">
            {result.caps.map((cap) => (
              <li key={cap.id}>
                <strong>{cap.ceiling}/100</strong>{" "}
                {lang === "es" ? cap.reasonEs : cap.reasonEn}
              </li>
            ))}
          </ul>
        </>
      )}

      <p className="score-human-review">{c.humanReview}</p>
    </section>
  );
}

/**
 * Barra de progreso accesible. `role="img"` con `aria-label` en vez de
 * `progressbar`: no representa una tarea en curso, sino un valor ya obtenido.
 */
function Meter({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <span className="score-meter" role="img" aria-label={`${label}: ${pct}%`}>
      <span className="score-meter-fill" style={{ width: `${pct}%` }} />
    </span>
  );
}
