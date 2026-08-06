/**
 * Validacion estructural de fuentes.
 *
 * Sustituye a `sourceUrl.trim().startsWith("http")`, que otorgaba 16 puntos a
 * la cadena literal "http". Aqui una URL solo cuenta si el motor puede
 * construirla, si el protocolo es http(s), si tiene un host con punto y un TLD
 * plausible, y si no es una direccion local o de pruebas.
 *
 * El registro de dominios oficiales es DATO, no codigo: cada entrada declara su
 * fuente. No se anaden dominios "de memoria"; si no esta verificado, no entra.
 */

export type UrlVerdict = {
  valid: boolean;
  /** Motivo del rechazo, para explicarselo a la persona. */
  reason?:
    | "empty"
    | "malformed"
    | "bad_protocol"
    | "no_tld"
    | "local_or_reserved";
  https: boolean;
  host: string;
  /** Host sin "www." y en minusculas. */
  normalizedHost: string;
};

const RESERVED_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "example.com",
  "example.org",
  "example.net",
  "test.com",
]);

export function inspectUrl(raw: string): UrlVerdict {
  const empty: UrlVerdict = { valid: false, https: false, host: "", normalizedHost: "" };
  const value = (raw ?? "").trim();
  if (!value) return { ...empty, reason: "empty" };

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { ...empty, reason: "malformed" };
  }

  const https = parsed.protocol === "https:";
  const host = parsed.hostname.toLowerCase();
  const normalizedHost = host.startsWith("www.") ? host.slice(4) : host;
  const base = { https, host, normalizedHost };

  // Solo http(s). Descarta javascript:, data:, file:, ftp:, mailto:.
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { valid: false, reason: "bad_protocol", ...base };
  }

  // Un host sin punto no es un dominio publico ("http" solo, o "http://foo").
  if (!host.includes(".")) {
    return { valid: false, reason: "no_tld", ...base };
  }

  // TLD de al menos dos letras. Descarta "foo.1" y hosts terminados en digito.
  const tld = host.slice(host.lastIndexOf(".") + 1);
  if (!/^[a-z]{2,}$/.test(tld)) {
    return { valid: false, reason: "no_tld", ...base };
  }

  if (RESERVED_HOSTS.has(host) || RESERVED_HOSTS.has(normalizedHost)) {
    return { valid: false, reason: "local_or_reserved", ...base };
  }

  return { valid: true, ...base };
}

// ---------------------------------------------------------------------------
// Registro de dominios oficiales
// ---------------------------------------------------------------------------

export type OfficialDomain = {
  /** Sufijo de dominio. Coincide con el host o con cualquier subdominio suyo. */
  suffix: string;
  labelEs: string;
  labelEn: string;
  /** De donde sale esta entrada. Ninguna entrada sin procedencia. */
  provenance: string;
};

/**
 * Dominios cuya oficialidad es estructural (el TLD la garantiza) o que estan
 * declarados en los documentos de referencia del proyecto.
 *
 * PENDIENTE DE VALIDACION POR PROFESIONAL PERUANO: la lista de entidades
 * obligadas bajo la Ley N.º 27806 es mucho mas amplia. Este registro cubre lo
 * verificable a partir del material del proyecto; se amplia en el paquete-pais,
 * no en el motor.
 */
export const OFFICIAL_DOMAINS: OfficialDomain[] = [
  {
    suffix: "gob.pe",
    labelEs: "Estado peruano",
    labelEn: "Peruvian State",
    provenance: "TLD de segundo nivel reservado al sector publico peruano; usado en country-packs/peru.json",
  },
  {
    suffix: "congreso.gob.pe",
    labelEs: "Congreso de la Republica",
    labelEn: "Congress of Peru",
    provenance: "Dominio del texto de la Ley N.º 27806 citado en country-packs/peru.json y en la propuesta EN",
  },
  {
    suffix: "unesco.org",
    labelEs: "UNESCO",
    labelEn: "UNESCO",
    provenance: "Convocatoria oficial citada en README de la plataforma y en la propuesta EN",
  },
  {
    suffix: "un.org",
    labelEs: "Naciones Unidas",
    labelEn: "United Nations",
    provenance: "Organismo del sistema de Naciones Unidas al que pertenece UNESCO",
  },
  {
    suffix: "gov",
    labelEs: "Entidad publica (TLD .gov)",
    labelEn: "Public entity (.gov TLD)",
    provenance: "TLD restringido a entidades gubernamentales",
  },
  {
    suffix: "edu.pe",
    labelEs: "Universidad peruana",
    labelEn: "Peruvian university",
    provenance: "TLD de segundo nivel reservado a instituciones educativas peruanas",
  },
];

export type OfficialMatch = { official: boolean; entry?: OfficialDomain };

/**
 * Comprueba si el host pertenece a un dominio oficial registrado.
 * Coincide por sufijo de etiqueta completa: "midominio-gob.pe" NO coincide con
 * "gob.pe", y "www.transparencia.gob.pe" si.
 */
export function matchOfficialDomain(normalizedHost: string): OfficialMatch {
  const host = (normalizedHost ?? "").toLowerCase();
  if (!host) return { official: false };

  for (const entry of OFFICIAL_DOMAINS) {
    if (host === entry.suffix || host.endsWith("." + entry.suffix)) {
      return { official: true, entry };
    }
  }
  return { official: false };
}

/**
 * Comprueba si la URL guarda relacion tematica con la afirmacion.
 *
 * Requisito: "una URL valida pero irrelevante no debe sumar como evidencia".
 * Sin acceso a la red no se puede leer el documento, asi que se aplica una
 * heuristica CONSERVADORA y se declara como tal: se buscan terminos
 * significativos compartidos entre la afirmacion y los textos que la persona
 * escribio sobre la fuente. La deteccion de irrelevancia es una senal de aviso
 * para el moderador humano, nunca un veredicto automatico.
 */
export function sharesSubstantiveTerms(claim: string, ...haystacks: string[]): boolean {
  const terms = significantTerms(claim);
  if (terms.size === 0) return false;

  const hay = significantTerms(haystacks.join(" "));
  for (const t of terms) {
    if (hay.has(t)) return true;
  }
  return false;
}

/** Palabras vacias ES/EN. No se consideran significativas para el solapamiento. */
const STOPWORDS = new Set([
  "para","con","por","que","del","las","los","una","uno","unos","unas","sobre","entre","como",
  "desde","hasta","este","esta","estos","estas","ese","esa","aunque","porque","cuando","donde",
  "the","and","for","with","from","that","this","these","those","have","has","was","were","are",
  "but","not","you","your","its","it's","been","being","into","than","then","they","them","their",
  "solo","solamente","muy","mas","menos","todo","todos","toda","todas","segun","tras","ante",
  "cada","otro","otra","otros","otras","mismo","misma","tambien","asi","ahora","aqui","alli",
]);

function significantTerms(text: string): Set<string> {
  const out = new Set<string>();
  const normalized = (text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // quita tildes: "Cajamarca" == "cajamarcá"
    .replace(/[^a-z0-9\s]/g, " ");

  for (const word of normalized.split(/\s+/)) {
    if (word.length < 4) continue;      // descarta particulas
    if (STOPWORDS.has(word)) continue;
    if (/^\d+$/.test(word) && word.length < 4) continue;
    out.add(word);
  }
  return out;
}

/**
 * Detecta relleno: texto sin contenido informativo real.
 * Requisito: "texto basura y repetitivo debe obtener un puntaje muy bajo" y
 * "cambiar unicamente la cantidad de texto no debe mejorar el resultado".
 */
export function looksLikeFiller(text: string | undefined | null): boolean {
  const value = (text ?? "").trim();
  if (!value) return true;

  const letters = value.replace(/[^a-zA-ZáéíóúñÁÉÍÓÚÑ]/g, "");

  // Un unico caracter repetido: "aaaaaaaa...".
  if (letters.length >= 6 && new Set(letters.toLowerCase()).size <= 2) return true;

  const words = value.split(/\s+/).filter(Boolean);

  // Muy pocas palabras distintas respecto al total: "hola hola hola hola".
  if (words.length >= 5) {
    const unique = new Set(words.map((w) => w.toLowerCase()));
    if (unique.size / words.length < 0.35) return true;
  }

  // Sin ninguna palabra de longitud razonable: no hay contenido lexico.
  if (!words.some((w) => w.replace(/[^a-zA-ZáéíóúñÁÉÍÓÚÑ]/g, "").length >= 4)) return true;

  return false;
}
