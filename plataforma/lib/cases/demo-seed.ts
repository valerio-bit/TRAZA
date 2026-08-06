/**
 * Semilla de casos de demostracion.
 *
 * Los tres casos existian en app/traza-app.tsx con puntajes fijos —94, 91 y 58—
 * producidos por safeScore(), la funcion que se ha reemplazado. Conservarlos
 * habria hecho que la demo exhibiera exactamente el defecto que dice corregir.
 * Aqui NO se almacena ningun puntaje: se calcula con el motor vigente cada vez
 * que se pide, de modo que un cambio futuro en la rubrica no puede volver a
 * dejar puntajes huerfanos.
 *
 * BILINGUISMO REAL. Estos casos SI estan traducidos a mano, uno por uno, y por
 * eso conservan ambos idiomas. Es lo contrario de lo que hacia saveCase() con
 * los casos de usuario, que copiaba el mismo texto en claimEs y claimEn y lo
 * presentaba como traduccion. Los datos no textuales —URL, fechas, unidades—
 * son comunes a ambos idiomas por construccion, no duplicados.
 *
 * Este modulo es .ts puro y no importa React: es ejecutable por `node --test`
 * sin compilar.
 */

import { score } from "../scoring/score.ts";
import type {
  Classification,
  EvidenceFile,
  Language,
  ScoreResult,
  SourceKind,
} from "../scoring/types.ts";

/** Texto redactado en ambos idiomas por una persona, no copiado. */
export type Localized = { es: string; en: string };

export type DemoCase = {
  id: string;
  /** Marca visible e inmutable. Estos casos nunca cuentan como dato observado. */
  isDemo: true;
  createdAt: string;
  /** Idioma en que se redacto originalmente el expediente. */
  originalLang: Language;
  claim: { text: Localized; channel: Localized; region: string; topic: Localized };
  source: {
    title: Localized;
    url: string;
    issuer: Localized;
    publishedAt: string;
    declaredKind: SourceKind;
  };
  crossCheck: {
    issuer: Localized;
    dataDate: string;
    period: Localized;
    unit: Localized;
    scope: Localized;
    statement: Localized;
  };
  limits: { gaps: Localized; pendingSources: Localized; whatWouldChange: Localized };
  classification: Classification;
};

const UNESCO_URL = "https://www.unesco.org/en/articles/unesco-youth-hackathon-2026";
const LAW_URL =
  "https://www2.congreso.gob.pe/sicr/cendocbib/con6_uibd.nsf/9C7FAE0885FDDB8F05258ADE005C090F/%24FILE/ley_27806.pdf";

export const DEMO_CASES: DemoCase[] = [
  {
    id: "demo-unesco",
    isDemo: true,
    createdAt: "2026-07-30T12:00:00.000Z",
    originalLang: "es",
    claim: {
      text: {
        es: "La convocatoria UNESCO Youth Hackathon 2026 acepta aplicaciones y sitios web como categoria elegible.",
        en: "The UNESCO Youth Hackathon 2026 call accepts applications and websites as an eligible category.",
      },
      channel: { es: "Pagina oficial", en: "Official page" },
      region: "Global",
      topic: { es: "UNESCO 2026", en: "UNESCO 2026" },
    },
    source: {
      title: {
        es: "UNESCO Youth Hackathon 2026 — convocatoria oficial",
        en: "UNESCO Youth Hackathon 2026 — official call",
      },
      url: UNESCO_URL,
      issuer: { es: "UNESCO", en: "UNESCO" },
      publishedAt: "2026-06-01",
      declaredKind: "primary_official",
    },
    crossCheck: {
      issuer: { es: "UNESCO", en: "UNESCO" },
      dataDate: "2026-06-01",
      period: { es: "Edicion 2026", en: "2026 edition" },
      unit: { es: "Categoria de participacion", en: "Participation category" },
      scope: { es: "Convocatoria global", en: "Global call" },
      statement: {
        es: "La pagina oficial de la convocatoria UNESCO enumera aplicaciones y sitios web entre las categorias elegibles, y exige una propuesta escrita mas un video de hasta tres minutos.",
        en: "The official UNESCO call page lists applications and websites among the eligible categories, and requires a written proposal plus a video of up to three minutes.",
      },
    },
    limits: {
      gaps: {
        es: "La elegibilidad de la categoria no dice nada sobre los criterios de seleccion ni sobre cuantas propuestas se admiten.",
        en: "Category eligibility says nothing about selection criteria or how many proposals are admitted.",
      },
      pendingSources: {
        es: "Falta contrastar las bases completas y el reglamento de evaluacion publicados por el programa.",
        en: "The full terms and the programme's evaluation rules remain to be checked.",
      },
      whatWouldChange: {
        es: "Si las bases restringieran la categoria a equipos institucionales, la afirmacion dejaria de ser aplicable a equipos juveniles independientes.",
        en: "If the terms restricted the category to institutional teams, the claim would no longer apply to independent youth teams.",
      },
    },
    classification: "verified",
  },
  {
    id: "demo-law",
    isDemo: true,
    createdAt: "2026-07-29T12:00:00.000Z",
    originalLang: "es",
    claim: {
      text: {
        es: "En Peru, las entidades publicas deben responder solicitudes de acceso a informacion en un plazo maximo de diez dias habiles.",
        en: "In Peru, public entities must answer access-to-information requests within a maximum of ten business days.",
      },
      channel: { es: "Documento legal", en: "Legal document" },
      region: "Peru",
      topic: { es: "Transparencia", en: "Transparency" },
    },
    source: {
      title: {
        es: "Ley N.º 27806 — Ley de Transparencia y Acceso a la Informacion Publica",
        en: "Law No. 27806 — Transparency and Access to Public Information Act",
      },
      url: LAW_URL,
      issuer: { es: "Congreso de la Republica del Peru", en: "Congress of the Republic of Peru" },
      publishedAt: "2003-08-03",
      declaredKind: "primary_official",
    },
    crossCheck: {
      issuer: { es: "Congreso de la Republica del Peru", en: "Congress of the Republic of Peru" },
      dataDate: "2003-08-03",
      period: { es: "Vigente desde su promulgacion, con modificatorias", en: "In force since enactment, as amended" },
      unit: { es: "Dias habiles", en: "Business days" },
      scope: { es: "Entidades publicas peruanas obligadas", en: "Peruvian public entities under obligation" },
      statement: {
        es: "El articulo 11 establece un plazo no mayor de diez dias habiles para entregar la informacion solicitada, con reglas especificas para supuestos de prorroga.",
        en: "Article 11 sets a term of no more than ten business days to deliver the requested information, with specific rules for extension scenarios.",
      },
    },
    limits: {
      gaps: {
        es: "El plazo admite excepciones legales y prorroga; la copia consultada procede de un repositorio documental y puede no reflejar el texto vigente ni su reglamento.",
        en: "The term allows statutory exceptions and extension; the copy consulted comes from a document repository and may not reflect the current text or its regulation.",
      },
      pendingSources: {
        es: "Falta contrastar el texto unico ordenado vigente y su reglamento en el diario oficial. PENDIENTE DE VALIDACION POR PROFESIONAL PERUANO.",
        en: "The consolidated text in force and its regulation must be checked in the official gazette. PENDING VALIDATION BY A PERUVIAN LEGAL PROFESSIONAL.",
      },
      whatWouldChange: {
        es: "Una modificatoria posterior que alterara el plazo, o una excepcion aplicable al tipo de informacion pedida, cambiaria la conclusion.",
        en: "A later amendment changing the term, or an exception applicable to the type of information requested, would change the conclusion.",
      },
    },
    // Prudente a proposito: la fuente es una copia archivada, no el texto vigente
    // verificado. Afirmar "verificada" excederia lo que la evidencia sostiene.
    classification: "partial",
  },
  {
    id: "demo-road",
    isDemo: true,
    createdAt: "2026-07-28T12:00:00.000Z",
    originalLang: "es",
    claim: {
      text: {
        es: "Una publicacion viral afirma que el presupuesto de una obra vial regional se duplico durante 2026.",
        en: "A viral post claims that the budget for a regional road project doubled during 2026.",
      },
      channel: { es: "Red social", en: "Social media" },
      region: "Peru",
      topic: { es: "Gasto publico", en: "Public spending" },
    },
    // Sin fuente localizable: es el punto pedagogico del caso.
    source: {
      title: { es: "", en: "" },
      url: "",
      issuer: { es: "", en: "" },
      publishedAt: "",
      declaredKind: "unknown",
    },
    crossCheck: {
      issuer: { es: "", en: "" },
      dataDate: "",
      period: { es: "", en: "" },
      unit: { es: "", en: "" },
      scope: { es: "", en: "" },
      statement: {
        es: "Se busco el expediente de contratacion en el portal de contrataciones del Estado y en el portal de transparencia regional, sin encontrar documento publicado para esta obra.",
        en: "The procurement file was searched in the State procurement portal and in the regional transparency portal, with no published document found for this project.",
      },
    },
    limits: {
      gaps: {
        es: "No existe expediente de contratacion publicado que permita comparar el monto inicial con el vigente para la misma etapa y alcance.",
        en: "There is no published procurement file allowing a comparison of the initial and current amounts for the same phase and scope.",
      },
      pendingSources: {
        es: "Solicitud de acceso a la informacion publica dirigida a la entidad ejecutora, al amparo de la Ley N.º 27806.",
        en: "An access-to-information request addressed to the implementing entity, under Law No. 27806.",
      },
      whatWouldChange: {
        es: "El expediente de contratacion con el monto adjudicado y sus adendas permitiria establecer si el incremento corresponde a la misma etapa, alcance y periodo.",
        en: "The procurement file with the awarded amount and its addenda would establish whether the increase refers to the same phase, scope and period.",
      },
    },
    // "En investigacion" es aqui un resultado legitimo y completo, no un fracaso.
    classification: "review",
  },
];

/**
 * Proyecta un caso de demostracion al idioma pedido.
 * Los campos no textuales son identicos en ambos idiomas por construccion.
 */
export function toEvidenceFile(demo: DemoCase, lang: Language): EvidenceFile {
  const t = (v: Localized) => v[lang];
  return {
    claim: {
      text: t(demo.claim.text),
      channel: t(demo.claim.channel),
      region: demo.claim.region,
      topic: t(demo.claim.topic),
    },
    source: {
      title: t(demo.source.title),
      url: demo.source.url,
      issuer: t(demo.source.issuer),
      publishedAt: demo.source.publishedAt,
      declaredKind: demo.source.declaredKind,
    },
    crossCheck: {
      issuer: t(demo.crossCheck.issuer),
      dataDate: demo.crossCheck.dataDate,
      period: t(demo.crossCheck.period),
      unit: t(demo.crossCheck.unit),
      scope: t(demo.crossCheck.scope),
      statement: t(demo.crossCheck.statement),
    },
    limits: {
      gaps: t(demo.limits.gaps),
      pendingSources: t(demo.limits.pendingSources),
      whatWouldChange: t(demo.limits.whatWouldChange),
    },
    classification: demo.classification,
  };
}

/**
 * Puntaje vigente de un caso de demostracion.
 * Se calcula, nunca se almacena: asi no puede quedar obsoleto.
 */
export function scoreDemo(demo: DemoCase, lang: Language = "es"): ScoreResult {
  return score(toEvidenceFile(demo, lang));
}

export function findDemo(id: string): DemoCase | undefined {
  return DEMO_CASES.find((c) => c.id === id);
}
