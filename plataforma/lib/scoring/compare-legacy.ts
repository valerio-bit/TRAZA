/**
 * Comparativa antes/despues del sistema de puntuacion.
 *
 * No es una prueba: es evidencia reproducible para la auditoria. Ejecuta la
 * heuristica antigua y el motor nuevo sobre los mismos cuatro casos y muestra
 * la inversion del incentivo.
 *
 * Ejecutar:  node lib/scoring/compare-legacy.ts
 */

import { score } from "./score.ts";
import { emptyEvidenceFile } from "./score.ts";
import type { Classification, EvidenceFile } from "./types.ts";

// --- Heuristica antigua, copiada literalmente de app/traza-app.tsx:233-242 ---
type LegacyForm = {
  claim: string; sourceTitle: string; sourceUrl: string;
  officialSource: boolean; evidence: string; uncertainty: string;
};
function safeScore(form: LegacyForm): number {
  let s = 20;
  if (form.claim.trim().length >= 20) s += 14;
  if (form.sourceTitle.trim()) s += 12;
  if (form.sourceUrl.trim().startsWith("http")) s += 16;
  if (form.officialSource) s += 14;
  if (form.evidence.trim().length >= 80) s += 14;
  if (form.uncertainty.trim().length >= 35) s += 10;
  return Math.min(s, 100);
}

type Caso = { nombre: string; legacy: LegacyForm; nuevo: EvidenceFile };

const build = (p: Partial<EvidenceFile>): EvidenceFile => ({ ...emptyEvidenceFile(), ...p });

const CASOS: Caso[] = [
  {
    nombre: "Basura que cumple los minimos de longitud",
    legacy: {
      claim: "a".repeat(20), sourceTitle: "x", sourceUrl: "http",
      officialSource: true, evidence: "b".repeat(80), uncertainty: "c".repeat(35),
    },
    nuevo: build({
      claim: { text: "a".repeat(20), channel: "x", region: "x", topic: "x" },
      source: { title: "x", url: "http", issuer: "x", publishedAt: "x", declaredKind: "primary_official" },
      crossCheck: { issuer: "x", dataDate: "x", period: "x", unit: "x", scope: "x", statement: "b".repeat(80) },
      limits: { gaps: "c".repeat(35), pendingSources: "c".repeat(35), whatWouldChange: "c".repeat(35) },
      classification: "verified" as Classification,
    }),
  },
  {
    nombre: "Investigacion real con fuente oficial del MEF",
    legacy: {
      claim: "El presupuesto de mantenimiento vial en Cajamarca aumento 12% en 2026.",
      sourceTitle: "Consulta Amigable — ejecucion presupuestal 2026",
      sourceUrl: "https://apps5.mineco.gob.pe/transparencia/Navegador/",
      officialSource: true,
      evidence: "El portal muestra un presupuesto modificado superior al inicial.",
      uncertainty: "No verifique si es la misma etapa.",
    },
    nuevo: build({
      claim: { text: "El presupuesto de mantenimiento vial en Cajamarca aumento 12% en 2026.", channel: "Red social", region: "Cajamarca", topic: "Gasto publico" },
      source: { title: "Consulta Amigable — ejecucion presupuestal 2026", url: "https://apps5.mineco.gob.pe/transparencia/Navegador/", issuer: "Ministerio de Economia y Finanzas", publishedAt: "2026-06-30", declaredKind: "primary_official" },
      crossCheck: { issuer: "Ministerio de Economia y Finanzas", dataDate: "2026-06-30", period: "Ejercicio fiscal 2026", unit: "Soles corrientes", scope: "Gobierno Regional de Cajamarca", statement: "El portal muestra un presupuesto modificado para mantenimiento vial en Cajamarca superior al inicial." },
      limits: { gaps: "No cubre si el aumento corresponde a la misma etapa de obra.", pendingSources: "Falta el expediente de contratacion en el SEACE.", whatWouldChange: "Si el expediente muestra un cambio de alcance, el aumento no seria comparable." },
      classification: "partial" as Classification,
    }),
  },
  {
    nombre: "Caso honesto: no se pudo establecer",
    legacy: {
      claim: "Una publicacion viral afirma que el costo de la obra vial se duplico en 2026.",
      sourceTitle: "", sourceUrl: "", officialSource: false,
      evidence: "Busque en el SEACE y en el portal del gobierno regional sin encontrar el expediente publicado.",
      uncertainty: "No existe expediente publicado. Falta solicitar por Ley 27806.",
    },
    nuevo: build({
      claim: { text: "Una publicacion viral afirma que el costo de la obra vial se duplico en 2026.", channel: "WhatsApp", region: "Cajamarca", topic: "Gasto publico" },
      crossCheck: { issuer: "", dataDate: "", period: "", unit: "", scope: "", statement: "Busque en el SEACE y en el portal del gobierno regional sin encontrar el expediente publicado." },
      limits: { gaps: "No existe expediente de contratacion publicado para esta obra en el SEACE.", pendingSources: "Solicitud de acceso a la informacion al Gobierno Regional bajo la Ley N.º 27806.", whatWouldChange: "El expediente de contratacion con el monto adjudicado y sus adendas resolveria la afirmacion." },
      classification: "review" as Classification,
    }),
  },
  {
    nombre: "Acusacion sin ninguna evidencia, clasificada como verificada",
    legacy: {
      claim: "El alcalde desvio 3 millones de soles del presupuesto municipal en 2026.",
      sourceTitle: "", sourceUrl: "", officialSource: false,
      evidence: "", uncertainty: "No pude confirmarlo.",
    },
    nuevo: build({
      claim: { text: "El alcalde desvio 3 millones de soles del presupuesto municipal en 2026.", channel: "Red social", region: "Lima", topic: "Corrupcion" },
      limits: { gaps: "No pude confirmarlo.", pendingSources: "", whatWouldChange: "" },
      classification: "verified" as Classification,
    }),
  },
];

const pad = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s.padEnd(n));

console.log("");
console.log("  ANTES  DESPUES   RIGOR  EVIDEN   BANDA           CASO");
console.log("  ─────  ───────   ─────  ──────   ─────────────   " + "─".repeat(46));
for (const c of CASOS) {
  const antes = safeScore(c.legacy);
  const r = score(c.nuevo);
  const flecha = r.total > antes ? "↑" : r.total < antes ? "↓" : "=";
  console.log(
    `  ${String(antes).padStart(5)}  ${String(r.total).padStart(5)} ${flecha}   ` +
    `${String(r.methodRigor).padStart(4)}%  ${String(r.evidenceStrength).padStart(5)}%   ` +
    `${pad(r.band, 13)}   ${c.nombre}`
  );
}
console.log("");
console.log("  RIGOR  = como aplico el metodo (pasos 1, 4 y 5: afirmacion, limites, prudencia)");
console.log("  EVIDEN = cuanta evidencia verificable reunio (pasos 2 y 3: fuente y registro)");

console.log("");
console.log("  Techos aplicados por el motor nuevo:");
for (const c of CASOS) {
  const r = score(c.nuevo);
  if (r.caps.length) {
    console.log(`   · ${c.nombre}`);
    for (const cap of r.caps) console.log(`       ${cap.id} → tope ${cap.ceiling}`);
  }
}

console.log("");
console.log("  Desglose por dimension del caso honesto (el que antes sacaba 58):");
const honesto = score(CASOS[2]!.nuevo);
for (const d of honesto.dimensions) {
  const barra = "█".repeat(Math.round((d.earned / d.max) * 16)).padEnd(16, "·");
  console.log(`   paso ${d.step}  ${barra}  ${String(d.earned).padStart(2)}/${String(d.max).padEnd(2)}  ${d.id}`);
}
console.log(`   TOTAL ${honesto.total}/100 · banda "${honesto.band}" · revision humana: ${honesto.requiresHumanReview}`);
console.log("");
console.log(`   Rigor metodologico ....... ${honesto.methodRigor}/100  (pasos 1, 4 y 5 completos)`);
console.log(`   Fuerza de la evidencia ... ${honesto.evidenceStrength}/100  (pasos 2 y 3: el registro no existe)`);
console.log("");
console.log("   Lectura: los 50 puntos que faltan son EVIDENCIA AUSENTE, no honestidad");
console.log("   penalizada. El paso 4 obtuvo 20/20 y el paso 5, 12/12.");
console.log("");
