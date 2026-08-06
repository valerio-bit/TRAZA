"use client";

import { useEffect, useMemo, useState } from "react";

import {
  BLANK_FORM,
  applyReview,
  computeMetrics,
  createCaseRecord,
  demoRecords,
  formToEvidenceFile,
  legacyRecords,
  publishedRecords,
  pendingRecords,
  scoreOf,
  submitForReview,
  type CaseRecord,
  type LabForm,
  type ReviewState,
} from "../lib/cases/case-record.ts";
import {
  V1_KEY,
  V2_KEY,
  backupFilename,
  describeMigration,
  migrateFromV1,
  type MigrationReport,
} from "../lib/cases/migrate.ts";
import { score } from "../lib/scoring/score.ts";
import { ScorePanel } from "./score-panel.tsx";
import type { Classification, Language } from "../lib/scoring/types.ts";

type View = "inicio" | "laboratorio" | "registro" | "monitoreo" | "metodo" | "postulacion";

const UNESCO_URL =
  "https://www.unesco.org/en/articles/unesco-youth-hackathon-2026";
const SUBMISSION_URL = "https://tally.so/r/MePkYk";
const LAW_URL =
  "https://www2.congreso.gob.pe/sicr/cendocbib/con6_uibd.nsf/9C7FAE0885FDDB8F05258ADE005C090F/%24FILE/ley_27806.pdf";

const copy = {
  es: {
    prototype: "Prototipo funcional · datos locales",
    language: "EN",
    nav: {
      inicio: "Inicio",
      laboratorio: "Laboratorio",
      registro: "Registro",
      monitoreo: "Monitoreo",
      metodo: "Método",
      postulacion: "Postulación",
    },
    heroKicker: "UNESCO Youth Hackathon 2026 · AI + MIL · Perú",
    heroTitleA: "Sigue la evidencia.",
    heroTitleB: "No la viralidad.",
    heroBody:
      "TRAZA convierte la verificación en una práctica juvenil compartida: guía el método, documenta las fuentes y hace visible la incertidumbre. La verdad no se decide por mayoría.",
    start: "Iniciar una verificación",
    seeRecord: "Explorar el registro",
    localNote: "Esta versión guarda tus casos solo en este dispositivo. No envía datos.",
    liveMethod: "Protocolo TRAZA",
    methodCaption: "Cinco decisiones antes de publicar",
    methodSteps: [
      "Aislar la afirmación",
      "Llegar a la fuente primaria",
      "Contrastar el registro oficial",
      "Declarar límites",
      "Clasificar con evidencia",
    ],
    principleTitle: "Lo que cambia el modelo",
    principles: [
      ["01", "Método, no popularidad", "Se puntúa la calidad de la investigación, no cuántas personas coinciden."],
      ["02", "Producir evidencia", "La juventud aprende a usar fuentes primarias y herramientas de transparencia."],
      ["03", "IA con límites", "La IA reduce fricción; nunca dictamina qué es verdad."],
    ],
    caseCount: "casos en este dispositivo",
    avgScore: "rigor promedio",
    officialRate: "con fuente oficial",
    currentDeadline: "Cierre oficial",
    deadlineValue: "16 ago · 16:59 Lima",
  },
  en: {
    prototype: "Working prototype · local data",
    language: "ES",
    nav: {
      inicio: "Home",
      laboratorio: "Lab",
      registro: "Record",
      monitoreo: "Monitoring",
      metodo: "Method",
      postulacion: "Application",
    },
    heroKicker: "UNESCO Youth Hackathon 2026 · AI + MIL · Peru",
    heroTitleA: "Follow the evidence.",
    heroTitleB: "Not the virality.",
    heroBody:
      "TRAZA turns verification into a shared youth practice: it guides the method, documents sources, and makes uncertainty visible. Truth is not decided by majority.",
    start: "Start a verification",
    seeRecord: "Explore the record",
    localNote: "This version stores your cases on this device only. No data is sent.",
    liveMethod: "TRAZA protocol",
    methodCaption: "Five decisions before publishing",
    methodSteps: [
      "Isolate the claim",
      "Reach the primary source",
      "Check the official record",
      "Declare limitations",
      "Classify with evidence",
    ],
    principleTitle: "What changes the model",
    principles: [
      ["01", "Method, not popularity", "Research quality is scored—not how many people agree."],
      ["02", "Produce evidence", "Young people learn to use primary sources and transparency tools."],
      ["03", "Bounded AI", "AI lowers friction; it never rules on truth."],
    ],
    caseCount: "cases on this device",
    avgScore: "average rigour",
    officialRate: "with official source",
    currentDeadline: "Official deadline",
    deadlineValue: "16 Aug · 16:59 Lima",
  },
};

const classLabels: Record<Language, Record<Classification, string>> = {
  es: {
    verified: "Verificada",
    partial: "Parcialmente verificada",
    false: "Falsa",
    review: "En investigación",
  },
  en: {
    verified: "Verified",
    partial: "Partially verified",
    false: "False",
    review: "Under review",
  },
};

/**
 * Validacion en ejecucion de un registro leido de localStorage.
 *
 * Sustituye a `JSON.parse(x) as EvidenceCase[]`. Esa asercion de TypeScript se
 * borra al compilar, de modo que cualquier contenido almacenado entraba directo
 * al estado: JSON valido con forma incorrecta rompia el renderizado sin aviso.
 * Aqui un registro invalido se descarta y el resto sobrevive.
 */
function isCaseRecord(value: unknown): value is CaseRecord {
  if (typeof value !== "object" || value === null) return false;
  const r = value as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.createdAt !== "string") return false;
  if (typeof r.isDemo !== "boolean") return false;
  if (r.lang !== "es" && r.lang !== "en") return false;

  const f = r.file as Record<string, unknown> | undefined;
  if (!f || typeof f !== "object") return false;
  for (const parte of ["claim", "source", "crossCheck", "limits"]) {
    if (typeof f[parte] !== "object" || f[parte] === null) return false;
  }
  if (!["verified", "partial", "false", "review"].includes(f.classification as string)) return false;

  const rev = r.review as Record<string, unknown> | undefined;
  if (!rev || typeof rev !== "object" || !Array.isArray(rev.log)) return false;
  const estados = ["draft", "pending_review", "changes_requested", "approved", "rejected"];
  return estados.includes(rev.state as string);
}

function formatDate(date: string, lang: Language) {
  return new Intl.DateTimeFormat(lang === "es" ? "es-PE" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(date));
}

export function TrazaApp() {
  const [lang, setLang] = useState<Language>("es");
  const [view, setView] = useState<View>("inicio");
  const [cases, setCases] = useState<CaseRecord[]>(() => demoRecords("es"));
  const [labStep, setLabStep] = useState(1);
  const [form, setForm] = useState<LabForm>(BLANK_FORM);
  const [notice, setNotice] = useState("");
  const [resetConfirm, setResetConfirm] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  /** Informe de la migracion v1 -> v2, para poder ofrecer respaldo y rollback. */
  const [migration, setMigration] = useState<MigrationReport | null>(null);
  const t = copy[lang];

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const storedLang = window.localStorage.getItem("traza-lang");
        if (storedLang === "es" || storedLang === "en") setLang(storedLang);

        // Validado, no aseverado: `as CaseRecord[]` seria una asercion de
        // TypeScript que desaparece al compilar y dejaria entrar cualquier
        // cosa al estado.
        const storedV2 = window.localStorage.getItem(V2_KEY);
        let actuales: CaseRecord[] = [];
        if (storedV2) {
          const parsed: unknown = JSON.parse(storedV2);
          actuales = Array.isArray(parsed) ? parsed.filter(isCaseRecord) : [];
        }

        // Migracion desde v1. Lee, no escribe: la clave v1 permanece intacta
        // como via de vuelta, y los puntajes antiguos no viajan — se recalculan.
        const rawV1 = window.localStorage.getItem(V1_KEY);
        const informe = migrateFromV1(rawV1, actuales, new Date().toISOString());
        setMigration(informe);
        const total = [...informe.migrated, ...actuales];

        if (total.length > 0) setCases(total);
        if (informe.migrated.length > 0) {
          setNotice(describeMigration(informe, storedLang === "en" ? "en" : "es"));
        }
      } catch {
        setNotice(
          "No se pudo leer el almacenamiento local; la demo continúa sin persistencia.",
        );
      } finally {
        setHydrated(true);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  /*
    El documento declaraba `lang="es"` de forma literal en layout.tsx y nunca
    cambiaba, aunque la interfaz conmutara al ingles. Un lector de pantalla leia
    ingles con fonemas espanoles. Criterios 3.1.1 (A) y 3.1.2 (AA).
  */
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem("traza-cases-v2", JSON.stringify(cases));
      window.localStorage.setItem("traza-lang", lang);
    } catch {
      // The interface remains usable when storage is blocked.
    }
  }, [cases, lang, hydrated]);

  // Metricas del panel. Excluyen los casos de demostracion: el computo anterior
  // los incluia y rotulaba "real" un promedio que procedia de contenido de
  // ejemplo y de una rubrica ya reemplazada.
  const metrics = useMemo(() => computeMetrics(cases), [cases]);

  /** Registro publico: solo lo aprobado. Es la compuerta de moderacion. */
  const published = useMemo(() => publishedRecords(cases), [cases]);
  /** Cola de revision local. */
  const pending = useMemo(() => pendingRecords(cases), [cases]);
  /** Casos traidos de una version anterior, que nadie reviso nunca. */
  const legacy = useMemo(() => legacyRecords(cases), [cases]);

  /** Puntaje en vivo del formulario, calculado con el motor vigente. */
  const draftResult = useMemo(() => score(formToEvidenceFile(form)), [form]);

  const navigate = (next: View) => {
    setView(next);
    setNotice("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleLanguage = () => {
    setLang((current) => (current === "es" ? "en" : "es"));
  };

  const updateForm = <K extends keyof LabForm>(key: K, value: LabForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const nextStep = () => {
    setLabStep((current) => Math.min(5, current + 1));
  };

  const previousStep = () => {
    setLabStep((current) => Math.max(1, current - 1));
  };

  const saveCase = () => {
    // El caso se guarda con el idioma en que fue escrito. NO se copia el texto
    // al otro idioma: presentar un duplicado como traduccion seria afirmar algo
    // falso sobre el propio registro.
    const entry = createCaseRecord(form, lang, new Date().toISOString());
    setCases((current) => [entry, ...current]);
    setForm(BLANK_FORM);
    setLabStep(1);
    setNotice(
      lang === "es"
        ? "Caso enviado a revisión. No aparecerá en el registro público hasta que se apruebe."
        : "Case submitted for review. It will not appear in the public record until approved.",
    );
    setView("registro");
  };

  /**
   * Descarga el contenido literal de v1 antes de que nadie lo toque.
   * Es la via de vuelta: la clave v1 nunca se sobrescribe ni se borra.
   */
  const exportBackupV1 = () => {
    if (!migration?.backup) return;
    // El respaldo contiene lo que la persona escribio, que puede incluir datos
    // personales o contenido sensible. La descarga solo ocurre tras confirmar.
    const aviso =
      lang === "es"
        ? "Este respaldo contiene los casos que escribiste y puede incluir datos personales o contenido sensible.\n\n· Guárdalo en un lugar privado.\n· No lo subas a Git, a servicios de IA ni a repositorios públicos.\n\n¿Descargar?"
        : "This backup contains the cases you wrote and may include personal data or sensitive content.\n\n· Store it privately.\n· Do not upload it to Git, AI services or public repositories.\n\nDownload?";
    if (!window.confirm(aviso)) return;

    const blob = new Blob([migration.backup], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = backupFilename(new Date().toISOString());
    a.click();
    URL.revokeObjectURL(url);
    setNotice(
      lang === "es"
        ? "Respaldo de la versión anterior descargado."
        : "Backup of the previous version downloaded.",
    );
  };

  /** Decision de revision local. Simulada: no hay moderación independiente. */
  const reviewCase = (id: string, state: ReviewState, reason: string) => {
    setCases((current) =>
      current.map((c) =>
        c.id === id ? applyReview(c, state, reason, new Date().toISOString()) : c,
      ),
    );
  };

  const exportData = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      application: "TRAZA prototype",
      notice:
        "Demo export. User-generated records have not been independently reviewed.",
      cases,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `traza-evidence-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setNotice(
      lang === "es"
        ? "Exportación JSON creada."
        : "JSON export created.",
    );
  };

  const resetData = () => {
    setCases(demoRecords(lang));
    setResetConfirm(false);
    setNotice(
      lang === "es"
        ? "Se eliminaron los casos locales y se restauraron los ejemplos."
        : "Local cases were removed and the examples restored.",
    );
  };

  const copyBrief = async () => {
    const brief =
      "TRAZA is a youth-led platform that turns media and information literacy into collective, evidence-based practice. Users investigate circulating claims through a guided protocol: isolate the verifiable statement, reach a primary source, consult official records or transparency tools, distinguish fact from interpretation, and disclose uncertainty. AI assists with claim detection, source discovery, and plain-language explanation, but never decides what is true. The pilot starts in Peru and uses modular country packs so youth organizations can localize the legal and institutional layer elsewhere. TRAZA rewards methodological rigour—not popularity—and publishes reusable evidence trails for communities, educators, and journalists.";
    try {
      await navigator.clipboard.writeText(brief);
      setNotice(
        lang === "es"
          ? "Resumen en inglés copiado."
          : "English summary copied.",
      );
    } catch {
      setNotice(
        lang === "es"
          ? "No se pudo copiar automáticamente; selecciona el texto manualmente."
          : "Automatic copy failed; select the text manually.",
      );
    }
  };

  const navItems: Array<{ id: View; label: string; short: string }> = [
    { id: "inicio", label: t.nav.inicio, short: "01" },
    { id: "laboratorio", label: t.nav.laboratorio, short: "02" },
    { id: "registro", label: t.nav.registro, short: "03" },
    { id: "monitoreo", label: t.nav.monitoreo, short: "04" },
    { id: "metodo", label: t.nav.metodo, short: "05" },
    { id: "postulacion", label: t.nav.postulacion, short: "06" },
  ];

  return (
    <div className="site-shell">
      <header className="topbar">
        <button className="brand" onClick={() => navigate("inicio")} aria-label="TRAZA home">
          <span>TRAZA</span>
          <i aria-hidden="true" />
        </button>
        <div className="topbar-center">
          <span className="status-dot" aria-hidden="true" />
          {t.prototype}
        </div>
        <div className="topbar-actions">
          <a href={UNESCO_URL} target="_blank" rel="noreferrer" className="text-link">
            UNESCO 2026 <span aria-hidden="true">↗</span>
          </a>
          {/*
            El nombre accesible era solo la cadena "EN": no decia que hacia el
            boton. Ahora el aria-label es explicito y el glifo visible lleva su
            propio lang para que el lector de pantalla lo pronuncie bien.
          */}
          <button
            className="language-button"
            onClick={toggleLanguage}
            lang={lang}
            aria-label={
              lang === "es" ? "Cambiar idioma a inglés" : "Switch language to Spanish"
            }
          >
            <span lang={lang === "es" ? "en" : "es"} aria-hidden="true">
              {t.language}
            </span>
          </button>
        </div>
      </header>

      {/*
        Aviso de independencia, persistente y en todas las vistas.

        La cabecera de la aplicacion cita "UNESCO Youth Hackathon 2026", de modo
        que sin este aviso un visitante podria inferir respaldo institucional.
        Estaba solo en el manual y en el pie: ahora acompana a la mencion.
      */}
      <p className="independence-banner" role="note">
        {lang === "es"
          ? "TRAZA es un proyecto independiente. No es un producto oficial de UNESCO ni cuenta con su respaldo, aprobación o afiliación."
          : "TRAZA is an independent project. It is not an official UNESCO product and has no UNESCO endorsement, approval or affiliation."}
      </p>

      <nav className="section-nav" aria-label={lang === "es" ? "Navegación principal" : "Main navigation"}>
        <div className="section-nav-inner">
          {navItems.map((item) => (
            <button
              key={item.id}
              className={view === item.id ? "active" : ""}
              onClick={() => navigate(item.id)}
              aria-current={view === item.id ? "page" : undefined}
            >
              <span>{item.short}</span>
              {item.label}
            </button>
          ))}
        </div>
      </nav>

      {notice && (
        <div className="notice" role="status">
          <span>{notice}</span>
          <button onClick={() => setNotice("")} aria-label={lang === "es" ? "Cerrar aviso" : "Dismiss notice"}>
            ×
          </button>
        </div>
      )}

      <main>
        {view === "inicio" && (
          <>
            <section className="hero">
              <div className="hero-copy">
                <p className="eyebrow">{t.heroKicker}</p>
                <h1>
                  {t.heroTitleA}
                  <span>{t.heroTitleB}</span>
                </h1>
                <p className="hero-body">{t.heroBody}</p>
                <div className="hero-actions">
                  <button className="primary-button" onClick={() => navigate("laboratorio")}>
                    {t.start} <span aria-hidden="true">→</span>
                  </button>
                  <button className="secondary-button" onClick={() => navigate("registro")}>
                    {t.seeRecord}
                  </button>
                </div>
                <p className="privacy-note">
                  <span aria-hidden="true">◉</span> {t.localNote}
                </p>
              </div>

              <div className="hero-protocol" aria-label={t.liveMethod}>
                <div className="protocol-head">
                  <div>
                    <p>{t.liveMethod}</p>
                    <strong>{t.methodCaption}</strong>
                  </div>
                  <span className="protocol-badge">MIL / 05</span>
                </div>
                <ol className="protocol-list">
                  {t.methodSteps.map((step, index) => (
                    <li key={step}>
                      <span>{String(index + 1).padStart(2, "0")}</span>
                      <p>{step}</p>
                      <i aria-hidden="true">{index < 2 ? "✓" : "○"}</i>
                    </li>
                  ))}
                </ol>
                <div className="protocol-foot">
                  <span>{lang === "es" ? "La IA asiste" : "AI assists"}</span>
                  <span>{lang === "es" ? "El protocolo decide" : "The protocol decides"}</span>
                </div>
              </div>
            </section>

            <section className="metric-strip" aria-label={lang === "es" ? "Resumen" : "Summary"}>
              <article>
                <strong>{metrics.observedCount}</strong>
                <span>{t.caseCount}</span>
              </article>
              <article>
                <strong>{metrics.averageMethodRigor ?? "—"}{metrics.averageMethodRigor !== null && "%"}</strong>
                <span>{lang === "es" ? "rigor metodológico" : "methodological rigour"}</span>
              </article>
              <article>
                <strong>{metrics.averageEvidenceStrength ?? "—"}{metrics.averageEvidenceStrength !== null && "%"}</strong>
                <span>{lang === "es" ? "fuerza de la evidencia" : "strength of evidence"}</span>
              </article>
              <article className="deadline">
                <strong>{t.deadlineValue}</strong>
                <span>{t.currentDeadline}</span>
              </article>
            </section>

            <section className="principles section-wrap">
              <div className="section-heading">
                <p className="eyebrow">{lang === "es" ? "La inversión central" : "The central inversion"}</p>
                <h2>{t.principleTitle}</h2>
              </div>
              <div className="principle-grid">
                {t.principles.map(([number, title, body]) => (
                  <article key={number}>
                    <span>{number}</span>
                    <h3>{title}</h3>
                    <p>{body}</p>
                  </article>
                ))}
              </div>
            </section>

            <section className="featured-record section-wrap">
              <div className="section-heading inline-heading">
                <div>
                  <p className="eyebrow">{lang === "es" ? "Registro público" : "Public record"}</p>
                  <h2>{lang === "es" ? "La evidencia deja rastro" : "Evidence leaves a trail"}</h2>
                </div>
                <button className="text-button" onClick={() => navigate("registro")}>
                  {lang === "es" ? "Ver todos los casos" : "See every case"} →
                </button>
              </div>
              <CaseCard item={cases[0]} lang={lang} />
            </section>
          </>
        )}

        {view === "laboratorio" && (
          <section className="workspace section-wrap">
            <div className="workspace-head">
              <div>
                <p className="eyebrow">{lang === "es" ? "Laboratorio de evidencia" : "Evidence lab"}</p>
                <h1>{lang === "es" ? "Investiga una afirmación" : "Investigate a claim"}</h1>
                <p>
                  {lang === "es"
                    ? "Completa el protocolo. La plataforma evalúa la calidad del método, no tu opinión."
                    : "Complete the protocol. The platform evaluates the quality of the method—not your opinion."}
                </p>
              </div>
              <div className="step-counter">
                <strong>{String(labStep).padStart(2, "0")}</strong>
                <span>/ 05</span>
              </div>
            </div>

            <div className="lab-layout">
              <aside className="lab-steps" aria-label={lang === "es" ? "Pasos del protocolo" : "Protocol steps"}>
                {t.methodSteps.map((step, index) => {
                  const number = index + 1;
                  return (
                    <button
                      key={step}
                      className={labStep === number ? "active" : labStep > number ? "complete" : ""}
                      onClick={() => setLabStep(number)}
                    >
                      <span>{String(number).padStart(2, "0")}</span>
                      <p>{step}</p>
                      <i aria-hidden="true">{labStep > number ? "✓" : "→"}</i>
                    </button>
                  );
                })}
                {/*
                  Aqui vivia un medidor que subia mientras se escribia. Se
                  retiro a proposito: convertia el protocolo en un juego de
                  maximizar el numero antes de leer una linea de metodo. El
                  desglose completo aparece al terminar, cuando el trabajo ya
                  esta hecho.
                */}
                <p className="lab-aside-note">
                  {lang === "es"
                    ? "El desglose de tu método aparece al terminar los cinco pasos."
                    : "The breakdown of your method appears once the five steps are complete."}
                </p>
              </aside>

              <div className="lab-panel">
                {labStep === 1 && (
                  <div className="form-step">
                    <span className="step-label">01 · {lang === "es" ? "Afirmación" : "Claim"}</span>
                    <h2>{lang === "es" ? "¿Qué se puede comprobar?" : "What can be checked?"}</h2>
                    <p>
                      {lang === "es"
                        ? "Escribe una sola afirmación concreta. Evita opiniones, predicciones o acusaciones generales."
                        : "Write one concrete claim. Avoid opinions, predictions, or broad accusations."}
                    </p>
                    <label>
                      {lang === "es" ? "Afirmación verificable" : "Verifiable claim"}
                      <textarea
                        value={form.claim}
                        onChange={(event) => updateForm("claim", event.target.value)}
                        placeholder={
                          lang === "es"
                            ? "Ej.: La entidad X destinó…"
                            : "Example: Public body X allocated…"
                        }
                        rows={5}
                      />
                      <small>{form.claim.length} / 500</small>
                    </label>
                    <div className="field-grid">
                      <label>
                        {lang === "es" ? "Canal donde circula" : "Circulation channel"}
                        <select value={form.channel} onChange={(event) => updateForm("channel", event.target.value)}>
                          <option>Social media</option>
                          <option>Messaging app</option>
                          <option>News website</option>
                          <option>Public speech</option>
                          <option>Other</option>
                        </select>
                      </label>
                      <label>
                        {lang === "es" ? "Región / ámbito" : "Region / scope"}
                        <select value={form.region} onChange={(event) => updateForm("region", event.target.value)}>
                          <option>Perú</option>
                          <option>Cajamarca</option>
                          <option>Junín</option>
                          <option>Ica</option>
                          <option>Lima</option>
                          <option>Arequipa</option>
                          <option>Huánuco</option>
                          <option>Áncash</option>
                          <option>Moquegua</option>
                          <option>Global</option>
                        </select>
                      </label>
                    </div>
                  </div>
                )}

                {labStep === 2 && (
                  <div className="form-step">
                    <span className="step-label">02 · {lang === "es" ? "Fuente primaria" : "Primary source"}</span>
                    <h2>{lang === "es" ? "Ve aguas arriba" : "Go upstream"}</h2>
                    <p>
                      {lang === "es"
                        ? "Busca el documento, registro, base oficial o testimonio directo que pueda sostener la afirmación."
                        : "Find the document, record, official dataset, or direct testimony that can support the claim."}
                    </p>
                    <label>
                      {lang === "es" ? "Título de la fuente" : "Source title"}
                      <input
                        value={form.sourceTitle}
                        onChange={(event) => updateForm("sourceTitle", event.target.value)}
                        placeholder={lang === "es" ? "Nombre del documento o portal" : "Document or portal name"}
                      />
                    </label>
                    <label>
                      URL
                      <input
                        type="url"
                        value={form.sourceUrl}
                        onChange={(event) => updateForm("sourceUrl", event.target.value)}
                        placeholder="https://"
                      />
                    </label>
                    <label className="check-label">
                      <input
                        type="checkbox"
                        checked={form.declaredKind === "primary_official"}
                        onChange={(event) =>
                          updateForm("declaredKind", event.target.checked ? "primary_official" : "unknown")
                        }
                        aria-describedby="declared-kind-help"
                      />
                      <span>
                        <strong>{lang === "es" ? "Es una fuente primaria u oficial" : "This is a primary or official source"}</strong>
                        <small id="declared-kind-help">
                          {lang === "es"
                            ? "Se contrastará con el dominio de la URL. Marcarlo no otorga puntos por sí solo."
                            : "This will be checked against the URL's domain. Ticking it does not award points on its own."}
                        </small>
                      </span>
                    </label>
                    <div className="source-suggestion">
                      <span aria-hidden="true">AI</span>
                      <p>
                        <strong>{lang === "es" ? "Asistencia sugerida" : "Suggested assistance"}</strong>
                        {lang === "es"
                          ? " Si el dato está en poder de una entidad peruana y no está publicado, considera una solicitud bajo la Ley N.º 27806."
                          : " If a Peruvian public body holds the data and it is not published, consider a request under Law No. 27806."}
                      </p>
                    </div>
                  </div>
                )}

                {labStep === 3 && (
                  <div className="form-step">
                    <span className="step-label">03 · {lang === "es" ? "Contraste" : "Cross-check"}</span>
                    <h2>{lang === "es" ? "¿Qué demuestra la evidencia?" : "What does the evidence show?"}</h2>
                    <p>
                      {lang === "es"
                        ? "Explica la relación entre la fuente y la afirmación. Separa el dato de tu interpretación."
                        : "Explain the relationship between the source and the claim. Separate the record from your interpretation."}
                    </p>
                    <label>
                      {lang === "es" ? "Síntesis de evidencia" : "Evidence summary"}
                      <textarea
                        value={form.evidence}
                        onChange={(event) => updateForm("evidence", event.target.value)}
                        placeholder={
                          lang === "es"
                            ? "La fuente establece…, para el periodo…, con esta unidad de medida…"
                            : "The source states…, for the period…, using this unit of measure…"
                        }
                        rows={8}
                      />
                      <small>{form.evidence.length} / 1,200</small>
                    </label>
                    <div className="writing-prompts">
                      <span>{lang === "es" ? "Emisor" : "Issuer"}</span>
                      <span>{lang === "es" ? "Fecha" : "Date"}</span>
                      <span>{lang === "es" ? "Periodo" : "Period"}</span>
                      <span>{lang === "es" ? "Unidad" : "Unit"}</span>
                      <span>{lang === "es" ? "Contexto" : "Context"}</span>
                    </div>
                  </div>
                )}

                {labStep === 4 && (
                  <div className="form-step">
                    <span className="step-label">04 · {lang === "es" ? "Límites" : "Limitations"}</span>
                    <h2>{lang === "es" ? "La incertidumbre también es evidencia" : "Uncertainty is evidence too"}</h2>
                    <p>
                      {lang === "es"
                        ? "Declara qué no pudiste establecer, qué falta y qué podría cambiar la conclusión."
                        : "State what could not be established, what is missing, and what could change the conclusion."}
                    </p>
                    {/*
                      Tres campos separados, no un textarea unico. "Declarar
                      limites" no puede satisfacerse escribiendo "no se": cada
                      pregunta pide una respuesta distinta y se puntua aparte.
                    */}
                    <label>
                      {lang === "es" ? "¿Qué NO cubre tu evidencia?" : "What does your evidence NOT cover?"}
                      <textarea
                        value={form.limitGaps}
                        onChange={(event) => updateForm("limitGaps", event.target.value)}
                        placeholder={
                          lang === "es"
                            ? "No se pudo establecer si…"
                            : "It was not possible to establish whether…"
                        }
                        rows={3}
                      />
                    </label>
                    <label>
                      {lang === "es" ? "¿Qué fuentes quedan pendientes?" : "Which sources remain pending?"}
                      <textarea
                        value={form.limitPending}
                        onChange={(event) => updateForm("limitPending", event.target.value)}
                        placeholder={
                          lang === "es"
                            ? "Falta consultar… Solicitud bajo la ley de acceso a la información…"
                            : "Still to consult… A request under the access-to-information law…"
                        }
                        rows={3}
                      />
                    </label>
                    <label>
                      {lang === "es"
                        ? "¿Qué hallazgo cambiaría tu conclusión?"
                        : "Which finding would change your conclusion?"}
                      <textarea
                        value={form.limitWhatWouldChange}
                        onChange={(event) => updateForm("limitWhatWouldChange", event.target.value)}
                        placeholder={
                          lang === "es"
                            ? "La conclusión cambiaría si…"
                            : "The conclusion would change if…"
                        }
                        rows={3}
                      />
                    </label>
                    <blockquote>
                      {lang === "es"
                        ? "Admitir lo que no sabemos no reduce el rigor; lo demuestra."
                        : "Admitting what we do not know does not reduce rigour; it demonstrates it."}
                    </blockquote>
                  </div>
                )}

                {labStep === 5 && (
                  <div className="form-step">
                    <span className="step-label">05 · {lang === "es" ? "Clasificación" : "Classification"}</span>
                    <h2>{lang === "es" ? "Concluye sin exceder la evidencia" : "Conclude without exceeding the evidence"}</h2>
                    <p>
                      {lang === "es"
                        ? "La clasificación queda acompañada por el rastro completo. En producción, pasaría a revisión humana."
                        : "The classification stays attached to the full trail. In production, it would move to human review."}
                    </p>
                    <div className="classification-grid">
                      {(["verified", "partial", "false", "review"] as Classification[]).map((classification) => (
                        <label
                          key={classification}
                          className={`classification-option ${form.classification === classification ? "selected" : ""}`}
                        >
                          <input
                            type="radio"
                            name="classification"
                            value={classification}
                            checked={form.classification === classification}
                            onChange={() => updateForm("classification", classification)}
                          />
                          <span className={`class-dot ${classification}`} />
                          <strong>{classLabels[lang][classification]}</strong>
                        </label>
                      ))}
                    </div>
                    {/*
                      Desglose completo, ya clasificado. Sustituye a una tarjeta
                      que mostraba un unico numero producido por la heuristica
                      antigua y cuatro casillas medidas por longitud de texto.
                    */}
                    <ScorePanel result={draftResult} lang={lang} />
                  </div>
                )}

                <div className="lab-actions">
                  <button className="secondary-button" onClick={previousStep} disabled={labStep === 1}>
                    ← {lang === "es" ? "Anterior" : "Back"}
                  </button>
                  {labStep < 5 ? (
                    <button className="primary-button" onClick={nextStep}>
                      {lang === "es" ? "Continuar" : "Continue"} →
                    </button>
                  ) : (
                    <button className="primary-button" onClick={saveCase} disabled={!form.claim.trim()}>
                      {lang === "es" ? "Guardar en el registro" : "Save to record"} →
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {view === "registro" && (
          <section className="workspace section-wrap">
            <div className="workspace-head record-heading">
              <div>
                <p className="eyebrow">{lang === "es" ? "Bien público reutilizable" : "Reusable public good"}</p>
                <h1>{lang === "es" ? "Registro de evidencia" : "Evidence record"}</h1>
                <p>
                  {lang === "es"
                    ? "Cada conclusión conserva fuentes, razonamiento y límites. Los ejemplos están claramente marcados."
                    : "Every conclusion keeps its sources, reasoning, and limitations. Examples are clearly marked."}
                </p>
              </div>
              <button className="primary-button" onClick={() => navigate("laboratorio")}>
                + {lang === "es" ? "Nuevo caso" : "New case"}
              </button>
            </div>

            <div className="record-toolbar">
              <span>{published.length} {lang === "es" ? "registros publicados" : "published records"}</span>
              <div className="legend">
                <i className="verified" /> {classLabels[lang].verified}
                <i className="partial" /> {classLabels[lang].partial}
                <i className="false" /> {classLabels[lang].false}
                <i className="review" /> {classLabels[lang].review}
              </div>
            </div>

            {/*
              Cola de revision local. Un caso guardado NO llega al registro
              publicado: espera aqui una decision. Es una simulacion, y la
              interfaz lo dice sin rodeos.
            */}
            {pending.length > 0 && (
              <section className="review-queue" aria-labelledby="review-queue-title">
                <h2 id="review-queue-title">
                  {lang === "es" ? "En revisión" : "Under review"} ({pending.length})
                </h2>
                <p className="review-queue-warning">
                  {lang === "es"
                    ? "Simulación local: en este prototipo tú mismo actúas como autor y revisor. No existe revisión editorial independiente."
                    : "Local simulation: in this prototype you act as both author and reviewer. There is no independent editorial review."}
                </p>
                <ul className="review-queue-list">
                  {pending.map((item) => (
                    <li key={item.id}>
                      <p lang={item.lang}>{item.file.claim.text}</p>
                      <p className="review-queue-state">
                        {item.review.state === "changes_requested"
                          ? lang === "es" ? "Cambios solicitados" : "Changes requested"
                          : lang === "es" ? "Pendiente de revisión" : "Pending review"}
                      </p>
                      <div className="review-actions">
                        <button
                          type="button"
                          onClick={() =>
                            reviewCase(item.id, "approved", lang === "es" ? "Cumple el protocolo" : "Meets the protocol")
                          }
                        >
                          {lang === "es" ? "Aprobar" : "Approve"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            reviewCase(item.id, "changes_requested", lang === "es" ? "Falta contrastar la fuente" : "Source needs cross-checking")
                          }
                        >
                          {lang === "es" ? "Solicitar cambios" : "Request changes"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            reviewCase(item.id, "rejected", lang === "es" ? "No cumple el protocolo" : "Does not meet the protocol")
                          }
                        >
                          {lang === "es" ? "Rechazar" : "Reject"}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/*
              Casos importados de una version anterior. Nadie los reviso nunca,
              asi que no estan publicados ni cuentan como moderados. Su autor
              decide si los envia a revision.
            */}
            {legacy.length > 0 && (
              <section className="legacy-section" aria-labelledby="legacy-title">
                <h2 id="legacy-title">
                  {lang === "es" ? "Casos importados" : "Imported cases"} ({legacy.length})
                </h2>
                <p className="legacy-warning">
                  {lang === "es"
                    ? "Importados de una versión anterior; pendientes de revisión. No aparecen en el registro publicado y no cuentan en las métricas."
                    : "Imported from an earlier version; pending review. They do not appear in the published record and are not counted in the metrics."}
                </p>
                <ul className="legacy-list">
                  {legacy.map((item) => (
                    <li key={item.id}>
                      <p lang={item.lang === "und" ? undefined : item.lang}>{item.file.claim.text}</p>
                      {item.lang === "und" && (
                        <p className="legacy-lang-note">
                          {lang === "es"
                            ? "Idioma sin determinar: la versión anterior guardaba el mismo texto en ambos campos."
                            : "Undetermined language: the earlier version stored the same text in both fields."}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setCases((current) =>
                            current.map((c) =>
                              c.id === item.id ? submitForReview(c, new Date().toISOString()) : c,
                            ),
                          )
                        }
                      >
                        {lang === "es" ? "Enviar a revisión" : "Submit for review"}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="record-list">
              {published.map((item) => (
                <CaseCard key={item.id} item={item} lang={lang} />
              ))}
            </div>
          </section>
        )}

        {view === "monitoreo" && (
          <section className="workspace section-wrap">
            <div className="workspace-head">
              <div>
                <p className="eyebrow">{lang === "es" ? "Métricas transparentes" : "Transparent metrics"}</p>
                <h1>{lang === "es" ? "Monitoreo del piloto" : "Pilot monitoring"}</h1>
                <p>
                  {lang === "es"
                    ? "Este tablero separa los datos reales del dispositivo de las metas propuestas para un piloto de 12 semanas."
                    : "This dashboard separates actual device data from proposed targets for a 12-week pilot."}
                </p>
              </div>
              <span className="data-scope">{lang === "es" ? "Ámbito: este dispositivo" : "Scope: this device"}</span>
            </div>

            <div className="dashboard-grid">
              <article className="dashboard-metric coral">
                <span>{lang === "es" ? "Casos propios aprobados" : "Own approved cases"}</span>
                <strong>{metrics.byState.approved}</strong>
                <small>
                  {lang === "es"
                    ? `excluye ${metrics.demoCount} ejemplos · ${metrics.byState.pending_review} en revisión`
                    : `excludes ${metrics.demoCount} examples · ${metrics.byState.pending_review} under review`}
                </small>
              </article>
              <article className="dashboard-metric mint">
                <span>{lang === "es" ? "Rigor metodológico" : "Methodological rigour"}</span>
                <strong>{metrics.averageMethodRigor ?? "—"}</strong>
                <small>{metrics.averageMethodRigor === null ? (lang === "es" ? "sin casos propios" : "no own cases") : "%"}</small>
              </article>
              <article className="dashboard-metric yellow">
                <span>{lang === "es" ? "Fuerza de la evidencia" : "Strength of evidence"}</span>
                <strong>{metrics.averageEvidenceStrength ?? "—"}</strong>
                <small>{metrics.averageEvidenceStrength === null ? (lang === "es" ? "sin casos propios" : "no own cases") : "%"}</small>
              </article>
            </div>

            <div className="monitoring-layout">
              <article className="chart-card">
                <div className="card-heading">
                  <div>
                    <span>{lang === "es" ? "Distribución" : "Distribution"}</span>
                    <h2>{lang === "es" ? "Estado de los casos" : "Case status"}</h2>
                  </div>
                  <span className="mini-badge">{lang === "es" ? "REAL" : "ACTUAL"}</span>
                </div>
                <div className="bar-chart">
                  {(["verified", "partial", "false", "review"] as Classification[]).map((key) => {
                    const value = metrics.byClassification[key];
                    const totalAprobados = metrics.byState.approved;
                    const width = totalAprobados ? (value / totalAprobados) * 100 : 0;
                    return (
                      <div className="bar-row" key={key}>
                        <span>{classLabels[lang][key]}</span>
                        <div><i className={key} style={{ width: `${width}%` }} /></div>
                        <strong>{value}</strong>
                      </div>
                    );
                  })}
                </div>
              </article>

              <article className="target-card">
                <div className="card-heading">
                  <div>
                    <span>{lang === "es" ? "Piloto · 12 semanas" : "Pilot · 12 weeks"}</span>
                    <h2>{lang === "es" ? "Metas propuestas" : "Proposed targets"}</h2>
                  </div>
                  <span className="mini-badge target">{lang === "es" ? "NO SON RESULTADOS" : "NOT RESULTS"}</span>
                </div>
                <ul className="target-list">
                  <li><strong>120</strong><span>{lang === "es" ? "jóvenes reclutados en 8 regiones" : "young people recruited in 8 regions"}</span></li>
                  <li><strong>60</strong><span>{lang === "es" ? "expedientes publicados tras revisión" : "evidence files published after review"}</span></li>
                  <li><strong>70%</strong><span>{lang === "es" ? "con al menos una fuente primaria" : "with at least one primary source"}</span></li>
                  <li><strong>30</strong><span>{lang === "es" ? "solicitudes de información iniciadas" : "information requests initiated"}</span></li>
                  <li><strong>+20%</strong><span>{lang === "es" ? "mejora media en evaluación MIL pre/post" : "average gain in pre/post MIL assessment"}</span></li>
                </ul>
              </article>
            </div>

            <article className="monitoring-plan">
              <div className="card-heading">
                <div>
                  <span>{lang === "es" ? "Marco de resultados" : "Results framework"}</span>
                  <h2>{lang === "es" ? "Qué medimos y por qué" : "What we measure and why"}</h2>
                </div>
              </div>
              <div className="measure-grid">
                {[
                  [
                    lang === "es" ? "Acceso" : "Reach",
                    lang === "es" ? "Participantes, regiones y finalización del protocolo." : "Participants, regions, and protocol completion.",
                    lang === "es" ? "Registro + analítica mínima" : "Registration + minimal analytics",
                  ],
                  [
                    lang === "es" ? "Aprendizaje" : "Learning",
                    lang === "es" ? "Cambio pre/post en una prueba MIL de 10 ítems." : "Pre/post change on a 10-item MIL assessment.",
                    lang === "es" ? "Línea base y salida" : "Baseline and exit",
                  ],
                  [
                    lang === "es" ? "Calidad" : "Quality",
                    lang === "es" ? "Fuentes primarias, trazabilidad y límites declarados." : "Primary sources, traceability, and stated limitations.",
                    lang === "es" ? "Rúbrica + revisión humana" : "Rubric + human review",
                  ],
                  [
                    lang === "es" ? "Uso cívico" : "Civic use",
                    lang === "es" ? "Solicitudes de información y respuestas obtenidas." : "Information requests and responses received.",
                    lang === "es" ? "Seguimiento de expedientes" : "Case tracking",
                  ],
                ].map(([title, body, source]) => (
                  <div key={title}>
                    <span>{title}</span>
                    <p>{body}</p>
                    <small>{source}</small>
                  </div>
                ))}
              </div>
            </article>

            <div className="data-actions">
              <div>
                <h2>{lang === "es" ? "Control de tus datos" : "Control your data"}</h2>
                <p>
                  {lang === "es"
                    ? "Exporta los registros o elimina solo los datos creados en este navegador."
                    : "Export the records or remove only the data created in this browser."}
                </p>
              </div>
              <div>
                <button className="secondary-button" onClick={exportData}>
                  {lang === "es" ? "Exportar JSON" : "Export JSON"} ↓
                </button>
                {/*
                  Respaldo de la version anterior. Solo aparece si existe: la
                  clave v1 no se borra nunca, asi que siempre hay via de vuelta.
                */}
                {migration?.backup && (
                  <button className="secondary-button" onClick={exportBackupV1}>
                    {lang === "es" ? "Respaldo versión anterior" : "Previous version backup"} ↓
                  </button>
                )}
                <button className="danger-button" onClick={() => setResetConfirm(true)}>
                  {lang === "es" ? "Restablecer demo" : "Reset demo"}
                </button>
              </div>
            </div>
            {resetConfirm && (
              <div className="reset-confirm" role="alertdialog" aria-modal="true">
                <div>
                  <strong>{lang === "es" ? "¿Eliminar los casos locales?" : "Remove local cases?"}</strong>
                  <p>
                    {lang === "es"
                      ? "Se conservarán únicamente los tres ejemplos iniciales."
                      : "Only the three original examples will remain."}
                  </p>
                </div>
                <button className="secondary-button" onClick={() => setResetConfirm(false)}>
                  {lang === "es" ? "Cancelar" : "Cancel"}
                </button>
                <button className="danger-button solid" onClick={resetData}>
                  {lang === "es" ? "Sí, restablecer" : "Yes, reset"}
                </button>
              </div>
            )}
          </section>
        )}

        {view === "metodo" && (
          <section className="workspace section-wrap">
            <div className="method-hero">
              <div>
                <p className="eyebrow">{lang === "es" ? "Alfabetización como práctica" : "Literacy as practice"}</p>
                <h1>{lang === "es" ? "El protocolo es el producto" : "The protocol is the product"}</h1>
              </div>
              <p>
                {lang === "es"
                  ? "TRAZA no compite por dictar más veredictos. Compite por enseñar un método transferible que convierte a la juventud en productora de evidencia."
                  : "TRAZA does not compete to issue more verdicts. It teaches a transferable method that turns young people into producers of evidence."}
              </p>
            </div>

            <div className="method-sequence">
              {t.methodSteps.map((step, index) => {
                const bodiesEs = [
                  "Reescribe el contenido como una afirmación concreta, con sujeto, acción, periodo y medida.",
                  "Rastrea el origen hasta un documento, base de datos, registro o testimonio directo.",
                  "Comprueba contexto, fecha, alcance y unidad; usa transparencia pública cuando el dato no está publicado.",
                  "Anota vacíos, fuentes pendientes y condiciones que podrían cambiar la conclusión.",
                  "Usa la categoría más prudente que permita la evidencia y publica el rastro completo.",
                ];
                const bodiesEn = [
                  "Rewrite the content as a concrete statement with subject, action, period, and measure.",
                  "Trace the origin to a document, dataset, record, or direct testimony.",
                  "Check context, date, scope, and unit; use public transparency when the record is not published.",
                  "Record gaps, pending sources, and conditions that could change the conclusion.",
                  "Use the most cautious category supported by evidence and publish the full trail.",
                ];
                return (
                  <article key={step}>
                    <span>{String(index + 1).padStart(2, "0")}</span>
                    <div>
                      <h2>{step}</h2>
                      <p>{lang === "es" ? bodiesEs[index] : bodiesEn[index]}</p>
                    </div>
                  </article>
                );
              })}
            </div>

            <div className="boundary-section">
              <div className="section-heading">
                <p className="eyebrow">{lang === "es" ? "Gobernanza de IA" : "AI governance"}</p>
                <h2>{lang === "es" ? "Asistir no es decidir" : "Assisting is not deciding"}</h2>
              </div>
              <div className="boundary-grid">
                <article className="can">
                  <span>{lang === "es" ? "LA IA PUEDE" : "AI CAN"}</span>
                  <ul>
                    <li>{lang === "es" ? "Detectar afirmaciones verificables" : "Detect verifiable claims"}</li>
                    <li>{lang === "es" ? "Sugerir tipos de fuentes" : "Suggest source types"}</li>
                    <li>{lang === "es" ? "Explicar lenguaje burocrático" : "Explain bureaucratic language"}</li>
                    <li>{lang === "es" ? "Revisar campos incompletos" : "Check incomplete fields"}</li>
                  </ul>
                </article>
                <article className="cannot">
                  <span>{lang === "es" ? "LA IA NO PUEDE" : "AI CANNOT"}</span>
                  <ul>
                    <li>{lang === "es" ? "Dictaminar la verdad" : "Rule on truth"}</li>
                    <li>{lang === "es" ? "Inventar fuentes o citas" : "Invent sources or citations"}</li>
                    <li>{lang === "es" ? "Publicar sin revisión humana" : "Publish without human review"}</li>
                    <li>{lang === "es" ? "Sustituir el juicio contextual" : "Replace contextual judgment"}</li>
                  </ul>
                </article>
              </div>
            </div>

            <div className="country-pack">
              <div className="country-head">
                <span>COUNTRY PACK / 001</span>
                <strong>PERÚ</strong>
              </div>
              <div className="country-content">
                <div>
                  <p className="eyebrow">{lang === "es" ? "Capa local modular" : "Modular local layer"}</p>
                  <h2>{lang === "es" ? "La ley vuelve operativa la verificación" : "Law makes verification actionable"}</h2>
                  <p>
                    {lang === "es"
                      ? "El motor es universal; la normativa, directorios, plantillas y plazos viven en un paquete-país mantenido por una organización juvenil local."
                      : "The engine is universal; legislation, directories, templates, and deadlines live in a country pack maintained by a local youth organization."}
                  </p>
                </div>
                <dl>
                  <div><dt>{lang === "es" ? "Marco" : "Framework"}</dt><dd>Ley N.º 27806</dd></div>
                  <div><dt>{lang === "es" ? "Plazo general" : "General term"}</dt><dd>{lang === "es" ? "10 días hábiles" : "10 business days"}</dd></div>
                  <div><dt>{lang === "es" ? "Herramientas" : "Tools"}</dt><dd>PTE · Facilita · Portales institucionales</dd></div>
                  <div><dt>{lang === "es" ? "Alcance piloto" : "Pilot reach"}</dt><dd>{lang === "es" ? "8 regiones" : "8 regions"}</dd></div>
                </dl>
              </div>
              <a href={LAW_URL} target="_blank" rel="noreferrer">
                {lang === "es" ? "Consultar texto legal actualizado" : "Read the updated legal text"} ↗
              </a>
            </div>

            <div className="safeguards">
              <div className="section-heading">
                <p className="eyebrow">{lang === "es" ? "Diseño responsable" : "Responsible design"}</p>
                <h2>{lang === "es" ? "Salvaguardas desde el piloto" : "Safeguards from the pilot"}</h2>
              </div>
              <div className="safeguard-grid">
                {[
                  [
                    lang === "es" ? "No partidismo" : "Non-partisanship",
                    lang === "es" ? "Misma rúbrica, sin importar quién formule la afirmación." : "The same rubric regardless of who makes the claim.",
                  ],
                  [
                    lang === "es" ? "Privacidad mínima" : "Data minimization",
                    lang === "es" ? "No publicar datos personales innecesarios ni documentos sensibles." : "Do not publish unnecessary personal data or sensitive documents.",
                  ],
                  [
                    lang === "es" ? "Revisión humana" : "Human review",
                    lang === "es" ? "Toda ficha pública pasa por moderación y permite correcciones." : "Every public record is moderated and supports corrections.",
                  ],
                  [
                    lang === "es" ? "Derecho de respuesta" : "Right of reply",
                    lang === "es" ? "Canal claro para aportar nueva evidencia o cuestionar un expediente." : "A clear channel to add evidence or challenge a record.",
                  ],
                ].map(([title, body]) => (
                  <article key={title}><h3>{title}</h3><p>{body}</p></article>
                ))}
              </div>
            </div>
          </section>
        )}

        {view === "postulacion" && (
          <section className="workspace section-wrap">
            <div className="workspace-head application-head">
              <div>
                <p className="eyebrow">UNESCO Youth Hackathon 2026</p>
                <h1>{lang === "es" ? "Paquete de postulación" : "Application pack"}</h1>
                <p>
                  {lang === "es"
                    ? "Campos, argumentos y verificación final alineados con la convocatoria oficial."
                    : "Fields, arguments, and final checks aligned with the official call."}
                </p>
              </div>
              <div className="deadline-card">
                <span>{lang === "es" ? "FECHA LÍMITE OFICIAL" : "OFFICIAL DEADLINE"}</span>
                <strong>16 AUG 2026</strong>
                <p>23:59 Paris · 16:59 Lima</p>
              </div>
            </div>

            <div className="application-grid">
              <article className="application-card fit-card">
                <div className="card-heading">
                  <div><span>{lang === "es" ? "Matriz de evaluación" : "Evaluation matrix"}</span><h2>{lang === "es" ? "Cómo compite TRAZA" : "How TRAZA competes"}</h2></div>
                  <span className="mini-badge">5 / 5</span>
                </div>
                <ul>
                  <li><span>01</span><div><strong>{lang === "es" ? "Alineación MIL" : "MIL alignment"}</strong><p>{lang === "es" ? "Convierte pensamiento crítico, acceso a información y uso responsable de IA en práctica guiada." : "Turns critical thinking, access to information, and responsible AI use into guided practice."}</p></div></li>
                  <li><span>02</span><div><strong>{lang === "es" ? "Claridad" : "Clarity"}</strong><p>{lang === "es" ? "Un flujo de cinco pasos, una clasificación y un rastro público." : "One five-step flow, one classification, and one public trail."}</p></div></li>
                  <li><span>03</span><div><strong>{lang === "es" ? "Innovación" : "Innovation"}</strong><p>{lang === "es" ? "Premia el método y activa herramientas de transparencia; la IA asiste sin decidir." : "Rewards method and activates transparency tools; AI assists without deciding."}</p></div></li>
                  <li><span>04</span><div><strong>{lang === "es" ? "Viabilidad" : "Feasibility"}</strong><p>{lang === "es" ? "MVP acotado, tecnología web abierta, capacidades técnicas y jurídicas complementarias." : "Disciplined MVP, open web technology, and complementary technical and legal capacity."}</p></div></li>
                  <li><span>05</span><div><strong>{lang === "es" ? "Impacto e inclusión" : "Impact & inclusion"}</strong><p>{lang === "es" ? "Piloto móvil, de bajo ancho de banda y con distribución en ocho regiones." : "Mobile, low-bandwidth pilot with distribution across eight regions."}</p></div></li>
                </ul>
              </article>

              <article className="application-card form-card">
                <div className="card-heading">
                  <div><span>{lang === "es" ? "Formulario oficial" : "Official form"}</span><h2>{lang === "es" ? "Datos que debes completar" : "Details to complete"}</h2></div>
                </div>
                <div className="checklist">
                  {[
                    lang === "es" ? "Confirmar quién será Team Leader" : "Confirm the Team Leader",
                    lang === "es" ? "Correo y confirmación de correo de cada integrante" : "Email and email confirmation for every member",
                    lang === "es" ? "País, género y fecha de nacimiento" : "Country, gender, and date of birth",
                    lang === "es" ? "Ocupación e institución, si aplica" : "Occupation and institution, if applicable",
                    lang === "es" ? "Asignar los roles técnico y jurídico/política pública" : "Assign technical and legal/public-policy roles",
                    lang === "es" ? "Subir Word o PDF menor de 10 MB" : "Upload Word or PDF under 10 MB",
                    lang === "es" ? "Publicar video de máximo 3 minutos sin pedir acceso" : "Publish a max. 3-minute video with no access request",
                  ].map((item, index) => (
                    <label key={item}><input type="checkbox" /><span><i>{String(index + 1).padStart(2, "0")}</i>{item}</span></label>
                  ))}
                </div>
              </article>
            </div>

            <article className="application-card brief-card">
              <div className="card-heading">
                <div>
                  <span>BRIEF INTRODUCTION · ENGLISH</span>
                  <h2>{lang === "es" ? "Texto listo para el formulario" : "Form-ready text"}</h2>
                </div>
                <button className="secondary-button small" onClick={copyBrief}>
                  {lang === "es" ? "Copiar" : "Copy"}
                </button>
              </div>
              <p className="copy-ready">
                TRAZA is a youth-led platform that turns media and information literacy into collective, evidence-based practice. Users investigate circulating claims through a guided protocol: isolate the verifiable statement, reach a primary source, consult official records or transparency tools, distinguish fact from interpretation, and disclose uncertainty. AI assists with claim detection, source discovery, and plain-language explanation, but never decides what is true. The pilot starts in Peru and uses modular country packs so youth organizations can localize the legal and institutional layer elsewhere. TRAZA rewards methodological rigour—not popularity—and publishes reusable evidence trails for communities, educators, and journalists.
              </p>
            </article>

            <div className="submission-timeline">
              <div className="section-heading">
                <p className="eyebrow">{lang === "es" ? "Ruta de entrega" : "Submission path"}</p>
                <h2>{lang === "es" ? "De este prototipo a Tally" : "From this prototype to Tally"}</h2>
              </div>
              <ol>
                <li><span>01</span><div><strong>{lang === "es" ? "Personalizar" : "Customize"}</strong><p>{lang === "es" ? "Completar datos del equipo, roles y enlaces definitivos." : "Complete team details, roles, and final links."}</p></div></li>
                <li><span>02</span><div><strong>{lang === "es" ? "Ensayar" : "Rehearse"}</strong><p>{lang === "es" ? "Grabar el pitch con demostración visible del flujo." : "Record the pitch with a visible flow demonstration."}</p></div></li>
                <li><span>03</span><div><strong>{lang === "es" ? "Verificar" : "Verify"}</strong><p>{lang === "es" ? "Abrir el video en incógnito y comprobar Word/PDF menor de 10 MB." : "Open the video in incognito and confirm Word/PDF is under 10 MB."}</p></div></li>
                <li><span>04</span><div><strong>{lang === "es" ? "Enviar" : "Submit"}</strong><p>{lang === "es" ? "Hacer un único envío final por el Team Leader y guardar evidencia." : "Make one final Team Leader submission and retain proof."}</p></div></li>
              </ol>
              <div className="submission-actions">
                <a href={SUBMISSION_URL} target="_blank" rel="noreferrer" className="primary-button">
                  {lang === "es" ? "Abrir formulario oficial" : "Open official form"} ↗
                </a>
                <a href={UNESCO_URL} target="_blank" rel="noreferrer" className="secondary-button">
                  {lang === "es" ? "Ver convocatoria" : "View call"} ↗
                </a>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer>
        <div className="footer-brand">
          <strong>TRAZA</strong>
          <p>{lang === "es" ? "Evidencia que se puede seguir." : "Evidence you can follow."}</p>
        </div>
        <div>
          <span>{lang === "es" ? "Prototipo de candidatura" : "Application prototype"}</span>
          <span>UNESCO Youth Hackathon 2026</span>
        </div>
        <p>
          {lang === "es"
            ? "Proyecto independiente. No es un producto oficial de UNESCO."
            : "Independent project. Not an official UNESCO product."}
        </p>
      </footer>
    </div>
  );
}

function CaseCard({ item, lang }: { item: CaseRecord; lang: Language }) {
  const [expanded, setExpanded] = useState(false);
  const result = scoreOf(item);
  const f = item.file;
  /** El contenido se muestra en el idioma en que se escribio, sin fingir traduccion. */
  const untranslated = item.lang !== lang && !item.isDemo;

  return (
    <article className="case-card">
      <div className="case-meta">
        <span className={`classification-pill ${f.classification}`}>
          <i aria-hidden="true" /> {classLabels[lang][f.classification]}
        </span>
        {item.isDemo && (
          <span className="demo-label">{lang === "es" ? "EJEMPLO DEMOSTRATIVO" : "ILLUSTRATIVE DEMO"}</span>
        )}
        <span>{formatDate(item.createdAt, lang)}</span>
      </div>

      {untranslated && (
        <p className="untranslated-note" lang={item.lang}>
          {lang === "es"
            ? `Contenido en su idioma original (${item.lang.toUpperCase()}); traducción no disponible.`
            : `Content in its original language (${item.lang.toUpperCase()}); translation not available.`}
        </p>
      )}

      <div className="case-main">
        <div className="case-copy" lang={item.lang}>
          <p className="case-topic">{f.claim.region} · {f.claim.topic}</p>
          <h3>{f.claim.text}</h3>
          <p>{f.crossCheck.statement}</p>
        </div>
        {/*
          El numero nunca aparece solo: junto a el van las dos medidas que lo
          componen. Un 56 aislado hace parecer deficiente a un trabajo honesto.
        */}
        <div className="rigour-score">
          <span>{lang === "es" ? "Método" : "Method"}</span>
          <strong>{result.total}</strong>
          <small>/ 100</small>
          <p className="rigour-split">
            {lang === "es" ? "Rigor" : "Rigour"} {result.methodRigor}% ·{" "}
            {lang === "es" ? "Evidencia" : "Evidence"} {result.evidenceStrength}%
          </p>
        </div>
      </div>

      <div className="evidence-source">
        <span>{lang === "es" ? "Fuente" : "Source"}</span>
        {f.source.url ? (
          <a href={f.source.url} target="_blank" rel="noreferrer">{f.source.title} ↗</a>
        ) : (
          <p>{lang === "es" ? "Sin fuente localizable" : "No source located"}</p>
        )}
      </div>

      {/*
        Los limites declarados salen del acordeon. La jerarquia anterior decia
        que la nota importa y la honestidad es un detalle opcional.
      */}
      <div className="case-limits">
        <strong>{lang === "es" ? "Límites declarados" : "Stated limitations"}</strong>
        <p lang={item.lang}>{f.limits.gaps || (lang === "es" ? "No se declararon límites." : "No limitations were declared.")}</p>
      </div>

      {expanded && (
        <div className="case-detail">
          <dl>
            <dt>{lang === "es" ? "Fuentes pendientes" : "Pending sources"}</dt>
            <dd lang={item.lang}>{f.limits.pendingSources || "—"}</dd>
            <dt>{lang === "es" ? "Qué cambiaría la conclusión" : "What would change the conclusion"}</dt>
            <dd lang={item.lang}>{f.limits.whatWouldChange || "—"}</dd>
            <dt>{lang === "es" ? "Emisor del dato" : "Data issuer"}</dt>
            <dd lang={item.lang}>{f.crossCheck.issuer || "—"}</dd>
            <dt>{lang === "es" ? "Periodo y unidad" : "Period and unit"}</dt>
            <dd lang={item.lang}>
              {[f.crossCheck.period, f.crossCheck.unit].filter(Boolean).join(" · ") || "—"}
            </dd>
          </dl>
          <small>
            {item.isDemo
              ? lang === "es"
                ? "Este registro demuestra el formato del producto; no sustituye una revisión editorial independiente."
                : "This record demonstrates the product format; it does not replace independent editorial review."
              : lang === "es"
                ? "Registro creado localmente; la revisión es una simulación local, sin revisión editorial independiente."
                : "Locally created record; review is a local simulation, without independent editorial review."}
          </small>
        </div>
      )}
      <button className="expand-button" onClick={() => setExpanded((current) => !current)}>
        {expanded
          ? lang === "es" ? "Cerrar detalle" : "Close detail"
          : lang === "es" ? "Ver rastro completo" : "View full trail"}
        <span aria-hidden="true">{expanded ? "↑" : "↓"}</span>
      </button>
    </article>
  );
}
