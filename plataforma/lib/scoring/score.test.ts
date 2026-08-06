/**
 * Pruebas adversariales obligatorias del sistema de puntuacion.
 *
 * Cada bloque corresponde a un requisito explicito. Si alguno falla, el sistema
 * ha vuelto a premiar lo que TRAZA dice castigar y no debe desplegarse.
 *
 * Ejecutar:  node --test lib/scoring/
 */

import assert from "node:assert/strict";
import test, { describe } from "node:test";

import { emptyEvidenceFile, score } from "./score.ts";
import type { Classification, EvidenceFile } from "./types.ts";

// ---------------------------------------------------------------------------
// Utilidades de construccion de casos
// ---------------------------------------------------------------------------

function build(patch: Partial<{
  claim: Partial<EvidenceFile["claim"]>;
  source: Partial<EvidenceFile["source"]>;
  crossCheck: Partial<EvidenceFile["crossCheck"]>;
  limits: Partial<EvidenceFile["limits"]>;
  classification: Classification;
}>): EvidenceFile {
  const base = emptyEvidenceFile();
  return {
    claim: { ...base.claim, ...patch.claim },
    source: { ...base.source, ...patch.source },
    crossCheck: { ...base.crossCheck, ...patch.crossCheck },
    limits: { ...base.limits, ...patch.limits },
    classification: patch.classification ?? base.classification,
  };
}

/** Expediente ejemplar: fuente oficial peruana, registro contrastado, limites declarados. */
function expedienteEjemplar(): EvidenceFile {
  return build({
    claim: {
      text: "El presupuesto asignado al mantenimiento vial en Cajamarca aumento 12% en 2026.",
      channel: "Red social",
      region: "Cajamarca",
      topic: "Gasto publico",
    },
    source: {
      title: "Consulta Amigable — ejecucion presupuestal 2026",
      url: "https://apps5.mineco.gob.pe/transparencia/Navegador/",
      issuer: "Ministerio de Economia y Finanzas",
      publishedAt: "2026-06-30",
      declaredKind: "primary_official",
    },
    crossCheck: {
      issuer: "Ministerio de Economia y Finanzas",
      dataDate: "2026-06-30",
      period: "Ejercicio fiscal 2026",
      unit: "Soles corrientes",
      scope: "Gobierno Regional de Cajamarca",
      statement:
        "El portal muestra un presupuesto modificado para mantenimiento vial en Cajamarca superior al inicial.",
    },
    limits: {
      gaps: "No cubre si el aumento corresponde a la misma etapa de obra.",
      pendingSources: "Falta el expediente de contratacion en el SEACE.",
      whatWouldChange: "Si el expediente muestra un cambio de alcance, el aumento no seria comparable.",
    },
    classification: "partial",
  });
}

// ===========================================================================
// REQUISITO 1 — Texto basura y repetitivo debe obtener un puntaje muy bajo
// ===========================================================================
describe("1. El relleno no puede puntuar", () => {
  test("el ataque que rompia safeScore() ahora queda en banda insuficiente", () => {
    // Entrada exacta que obtenia 100/100 con la funcion anterior.
    const basura = build({
      claim: { text: "a".repeat(20), channel: "x", region: "x", topic: "x" },
      source: {
        title: "x",
        url: "http",                    // la cadena literal que valia 16 puntos
        issuer: "x",
        publishedAt: "x",
        declaredKind: "primary_official", // autodeclaracion sin respaldo
      },
      crossCheck: {
        issuer: "x", dataDate: "x", period: "x", unit: "x", scope: "x",
        statement: "b".repeat(80),
      },
      limits: { gaps: "c".repeat(35), pendingSources: "c".repeat(35), whatWouldChange: "c".repeat(35) },
      classification: "verified",
    });

    const r = score(basura);
    assert.ok(r.total <= 25, `la basura obtuvo ${r.total}; debe quedar en 25 o menos`);
    assert.equal(r.band, "insufficient");
    assert.ok(r.caps.some((c) => c.id === "cap_filler"), "debe activarse el techo por relleno");
  });

  test("un formulario completamente vacio obtiene cero, no puntos de regalo", () => {
    const r = score(emptyEvidenceFile());
    assert.equal(r.total, 0, "no puede haber puntos base regalados");
    assert.equal(r.band, "insufficient");
  });

  test("una sola letra repetida se detecta como relleno en cualquier campo", () => {
    const r = score(build({
      claim: { text: "zzzzzzzzzzzzzzzzzzzzzzzz", channel: "Red social", region: "Lima", topic: "Salud" },
    }));
    assert.ok(r.total <= 25, `obtuvo ${r.total}`);
  });
});

// ===========================================================================
// REQUISITO 2 — Escribir "http" sin una URL valida no debe sumar
// ===========================================================================
describe('2. "http" sin URL valida no suma', () => {
  const noValidas = [
    "http",
    "httpBASURA",
    "http://",
    "https://",
    "http://sinpunto",
    "javascript:alert(1)",
    "data:text/html,<h1>x</h1>",
    "file:///C:/secreto.txt",
    "ftp://archivos.example",
    "   ",
  ];

  for (const url of noValidas) {
    test(`rechaza ${JSON.stringify(url)}`, () => {
      const base = expedienteEjemplar();
      const r = score({ ...base, source: { ...base.source, url } });
      const dim = r.dimensions.find((d) => d.id === "source_quality")!;
      const sig = dim.signals.find((s) => s.id === "source_url_valid")!;
      assert.equal(sig.outcome, "unmet", `${url} no debe validar como URL`);
      assert.equal(sig.points, 0);
      assert.ok(
        r.caps.some((c) => c.id === "cap_no_verifiable_source"),
        "sin URL valida debe aplicarse el techo por falta de fuente verificable"
      );
    });
  }

  test("una URL bien formada si suma", () => {
    const r = score(expedienteEjemplar());
    const dim = r.dimensions.find((d) => d.id === "source_quality")!;
    assert.equal(dim.signals.find((s) => s.id === "source_url_valid")!.outcome, "met");
  });

  test("marcar 'oficial' una fuente cuyo dominio no lo es genera penalizacion visible", () => {
    const base = expedienteEjemplar();
    const r = score({
      ...base,
      source: { ...base.source, url: "https://blogpersonal.example.pe/nota", declaredKind: "primary_official" },
    });
    const dim = r.dimensions.find((d) => d.id === "source_quality")!;
    const p = dim.signals.find((s) => s.id === "source_official_unconfirmed");
    assert.ok(p, "debe existir la senal de oficialidad no confirmada");
    assert.equal(p!.outcome, "penalty");
  });
});

// ===========================================================================
// REQUISITO 3 — Una URL valida pero irrelevante no debe sumar como evidencia
// ===========================================================================
describe("3. Una fuente valida pero ajena al tema no sostiene la conclusion", () => {
  test("URL oficial pero sin relacion con la afirmacion activa el techo de irrelevancia", () => {
    const r = score(build({
      claim: {
        text: "El presupuesto de mantenimiento vial en Cajamarca aumento 12% en 2026.",
        channel: "Red social", region: "Cajamarca", topic: "Gasto publico",
      },
      source: {
        title: "Calendario de vacunacion infantil",
        url: "https://www.gob.pe/institucion/minsa/campanas/vacunacion",
        issuer: "Ministerio de Salud",
        publishedAt: "2026-05-01",
        declaredKind: "primary_official",
      },
      crossCheck: {
        issuer: "Ministerio de Salud", dataDate: "2026-05-01",
        period: "2026", unit: "Dosis", scope: "Nacional",
        statement: "El documento detalla el esquema de vacunacion pediatrica.",
      },
      limits: {
        gaps: "No aborda el presupuesto vial.",
        pendingSources: "Falta consultar el portal del MEF.",
        whatWouldChange: "Un reporte presupuestal del MEF cambiaria la conclusion.",
      },
      classification: "partial",
    }));

    assert.ok(
      r.caps.some((c) => c.id === "cap_irrelevant_source"),
      "debe activarse el techo por fuente irrelevante"
    );
    assert.ok(r.total <= 58, `obtuvo ${r.total}, debe quedar limitado a 58`);

    const dim = r.dimensions.find((d) => d.id === "source_quality")!;
    assert.equal(dim.signals.find((s) => s.id === "source_relevant")!.outcome, "unmet");
  });

  test("una fuente pertinente si obtiene la senal de relevancia", () => {
    const r = score(expedienteEjemplar());
    const dim = r.dimensions.find((d) => d.id === "source_quality")!;
    assert.equal(dim.signals.find((s) => s.id === "source_relevant")!.outcome, "met");
  });
});

// ===========================================================================
// REQUISITO 4 — Una investigacion honesta e incompleta no debe ser castigada
// ===========================================================================
describe("4. La honestidad epistemologica es un logro, no un fracaso", () => {
  /** El caso que con safeScore() obtenia 58/100 pese a ser metodologicamente correcto. */
  const honestoSinFuente = build({
    claim: {
      text: "Una publicacion viral afirma que el costo de la obra vial se duplico en 2026.",
      channel: "WhatsApp", region: "Cajamarca", topic: "Gasto publico",
    },
    source: { title: "", url: "", issuer: "", publishedAt: "", declaredKind: "unknown" },
    crossCheck: {
      issuer: "", dataDate: "", period: "", unit: "", scope: "",
      statement: "Busque en el SEACE y en el portal del gobierno regional sin encontrar el expediente publicado.",
    },
    limits: {
      gaps: "No existe expediente de contratacion publicado para esta obra en el SEACE.",
      pendingSources: "Solicitud de acceso a la informacion al Gobierno Regional bajo la Ley N.º 27806.",
      whatWouldChange: "El expediente de contratacion con el monto adjudicado y sus adendas resolveria la afirmacion.",
    },
    classification: "review",
  });

  test("obtiene puntuacion maxima en la dimension de honestidad", () => {
    const r = score(honestoSinFuente);
    const dim = r.dimensions.find((d) => d.id === "epistemic_honesty")!;
    assert.equal(dim.earned, dim.max, "declarar limites con precision debe puntuar al maximo");
  });

  test("alcanza al menos la banda 'en desarrollo' pese a no tener fuente", () => {
    const r = score(honestoSinFuente);
    assert.ok(r.total >= 40, `obtuvo ${r.total}; un expediente honesto no puede quedar en insuficiente`);
    assert.notEqual(r.band, "insufficient");
  });

  test("NO recibe penalizacion por exceder la evidencia: clasificar 'en investigacion' es prudente", () => {
    const r = score(honestoSinFuente);
    const dim = r.dimensions.find((d) => d.id === "classification_care")!;
    assert.ok(
      !dim.signals.some((s) => s.id === "class_overreach"),
      "'en investigacion' nunca debe considerarse exceso"
    );
    assert.equal(dim.signals.find((s) => s.id === "class_backed")!.outcome, "met");
  });

  test("el techo aplicado reconoce el metodo en su mensaje, no lo reprende", () => {
    const r = score(honestoSinFuente);
    const cap = r.caps.find((c) => c.id === "cap_no_verifiable_source")!;
    assert.equal(cap.ceiling, 72, "con limites bien declarados el techo debe ser alto");
    assert.match(cap.reasonEs, /metodo es solido/i);
  });

  test("supera a un expediente con fuente valida pero sin limites declarados", () => {
    const conFuenteSinLimites = build({
      claim: {
        text: "El presupuesto vial de Cajamarca aumento 12% en 2026.",
        channel: "Red social", region: "Cajamarca", topic: "Gasto publico",
      },
      source: {
        title: "Consulta Amigable", url: "https://apps5.mineco.gob.pe/transparencia/Navegador/",
        issuer: "MEF", publishedAt: "2026-06-30", declaredKind: "primary_official",
      },
      crossCheck: {
        issuer: "MEF", dataDate: "2026-06-30", period: "2026",
        unit: "Soles", scope: "Cajamarca",
        statement: "El portal muestra el presupuesto vial de Cajamarca.",
      },
      limits: { gaps: "", pendingSources: "", whatWouldChange: "" },
      classification: "partial",
    });

    const honesto = score(honestoSinFuente);
    const sinLimites = score(conFuenteSinLimites);

    // Omitir el paso 4 no es un matiz: es saltarse un paso obligatorio del
    // protocolo, y tiene un costo estructural.
    assert.ok(
      sinLimites.caps.some((c) => c.id === "cap_no_limits"),
      "omitir por completo la declaracion de limites debe activar un techo"
    );

    // El expediente con fuente y registro contrastado hizo mas trabajo, asi que
    // puede puntuar mas — pero el margen no puede ser tan amplio como para que
    // saltarse el paso 4 salga rentable frente a la honestidad sin evidencia.
    assert.ok(
      honesto.total >= sinLimites.total - 12,
      `el expediente honesto (${honesto.total}) no debe quedar muy por debajo del que omite limites (${sinLimites.total})`
    );
  });
});

// ===========================================================================
// REQUISITO 5 — Una conclusion que excede la evidencia debe perder puntos
// ===========================================================================
describe("5. Exceder la evidencia cuesta puntos", () => {
  const sinRespaldo = {
    claim: {
      text: "El alcalde desvio 3 millones de soles del presupuesto municipal en 2026.",
      channel: "Red social", region: "Lima", topic: "Corrupcion",
    },
    source: { title: "", url: "", issuer: "", publishedAt: "", declaredKind: "unknown" as const },
    crossCheck: { issuer: "", dataDate: "", period: "", unit: "", scope: "", statement: "" },
    limits: { gaps: "No pude confirmarlo.", pendingSources: "", whatWouldChange: "" },
  };

  for (const c of ["verified", "false"] as Classification[]) {
    test(`clasificar como '${c}' sin evidencia activa penalizacion y techo`, () => {
      const r = score(build({ ...sinRespaldo, classification: c }));
      const dim = r.dimensions.find((d) => d.id === "classification_care")!;
      assert.ok(dim.signals.some((s) => s.id === "class_overreach"), "debe penalizarse el exceso");
      assert.ok(r.caps.some((cap) => cap.id === "cap_overreach"), "debe aplicarse el techo por exceso");
      assert.ok(r.total <= 45, `obtuvo ${r.total}, debe quedar limitado a 45`);
    });
  }

  test("el mismo expediente clasificado con prudencia puntua mas", () => {
    const excede = score(build({ ...sinRespaldo, classification: "verified" }));
    const prudente = score(build({ ...sinRespaldo, classification: "review" }));
    assert.ok(
      prudente.total > excede.total,
      `la prudencia (${prudente.total}) debe superar al exceso (${excede.total})`
    );
  });

  test("ser MAS prudente de lo necesario nunca se penaliza", () => {
    const base = expedienteEjemplar();
    const r = score({ ...base, classification: "review" });
    const dim = r.dimensions.find((d) => d.id === "classification_care")!;
    assert.ok(!dim.signals.some((s) => s.id === "class_overreach"));
    assert.equal(dim.earned, dim.max);
  });
});

// ===========================================================================
// REQUISITO 6 — Cambiar solo la cantidad de texto no debe mejorar el resultado
// ===========================================================================
describe("6. La longitud no es un criterio", () => {
  test("una redaccion mas extensa pero igual de sustantiva obtiene el mismo puntaje", () => {
    const base = expedienteEjemplar();
    // Mismo contenido informativo, redactado con mas palabras. No es repeticion:
    // cada frase aporta prosa distinta. El puntaje no debe moverse.
    const extenso: EvidenceFile = {
      ...base,
      crossCheck: {
        ...base.crossCheck,
        statement:
          "Al consultar el portal de transparencia economica se observa que el presupuesto " +
          "modificado destinado al mantenimiento de la red vial en Cajamarca supera al monto " +
          "inicialmente aprobado para el mismo ejercicio, segun la ficha de ejecucion publicada.",
      },
      limits: {
        gaps:
          "La informacion disponible no permite establecer si el incremento corresponde a la " +
          "misma etapa constructiva ni al mismo tramo de la via.",
        pendingSources:
          "Queda pendiente revisar el expediente de contratacion registrado en el SEACE y sus " +
          "eventuales adendas posteriores.",
        whatWouldChange:
          "Si el expediente acreditara una ampliacion del alcance de la obra, el aumento dejaria " +
          "de ser comparable y la conclusion cambiaria.",
      },
    };

    assert.equal(
      score(extenso).total,
      score(base).total,
      "escribir mas, diciendo lo mismo, no debe alterar el resultado"
    );
  });

  test("repetir la misma frase muchas veces SI se detecta como relleno", () => {
    const base = expedienteEjemplar();
    const repetido: EvidenceFile = {
      ...base,
      crossCheck: { ...base.crossCheck, statement: (base.crossCheck.statement + " ").repeat(10).trim() },
    };
    const r = score(repetido);
    assert.ok(
      r.caps.some((c) => c.id === "cap_filler"),
      "la repeticion mecanica es relleno y debe activar el techo"
    );
    assert.ok(r.total < score(base).total, "repetir nunca puede mejorar el puntaje");
  });

  test("anadir palabras de relleno a un expediente correcto no lo mejora", () => {
    const base = expedienteEjemplar();
    const conPaja: EvidenceFile = {
      ...base,
      limits: {
        ...base.limits,
        gaps: base.limits.gaps + " ademas cabe senalar que en definitiva por otra parte asimismo.",
      },
    };
    assert.ok(score(conPaja).total <= score(base).total);
  });

  test("un expediente breve y preciso supera a uno extenso y vacio", () => {
    const breve = expedienteEjemplar();
    const extensoVacio = build({
      claim: { text: "palabra ".repeat(60).trim(), channel: "x", region: "x", topic: "x" },
      crossCheck: { issuer: "", dataDate: "", period: "", unit: "", scope: "", statement: "texto ".repeat(80).trim() },
      limits: { gaps: "relleno ".repeat(50).trim(), pendingSources: "", whatWouldChange: "" },
      classification: "review",
    });
    assert.ok(score(breve).total > score(extensoVacio).total);
  });
});

// ===========================================================================
// REQUISITO 7 — Los mismos criterios sin importar quien formulo la afirmacion
// ===========================================================================
describe("7. Neutralidad respecto al sujeto de la afirmacion", () => {
  test("el motor no puede recibir identidad de autor: no existe tal campo", () => {
    const file = emptyEvidenceFile();
    const claves = [
      ...Object.keys(file),
      ...Object.keys(file.claim),
      ...Object.keys(file.source),
      ...Object.keys(file.crossCheck),
      ...Object.keys(file.limits),
    ];
    for (const prohibida of ["author", "autor", "user", "usuario", "userId", "role", "rol", "email"]) {
      assert.ok(!claves.includes(prohibida), `el expediente no debe exponer '${prohibida}'`);
    }
  });

  test("expedientes identicos sobre sujetos politicos opuestos obtienen el mismo puntaje", () => {
    const plantilla = (sujeto: string): EvidenceFile => build({
      claim: {
        text: `${sujeto} declaro que la inversion regional crecio 15% durante 2026.`,
        channel: "Television", region: "Lima", topic: "Inversion publica",
      },
      source: {
        title: "Reporte de inversion publica 2026",
        url: "https://www.gob.pe/institucion/mef/informes-publicaciones",
        issuer: "Ministerio de Economia y Finanzas",
        publishedAt: "2026-07-01",
        declaredKind: "primary_official",
      },
      crossCheck: {
        issuer: "Ministerio de Economia y Finanzas", dataDate: "2026-07-01",
        period: "Primer semestre 2026", unit: "Soles corrientes", scope: "Nacional",
        statement: "El reporte consigna la inversion publica ejecutada durante 2026.",
      },
      limits: {
        gaps: "No desagrega por region.",
        pendingSources: "Falta el detalle regional del MEF.",
        whatWouldChange: "Un desglose regional podria contradecir la cifra agregada.",
      },
      classification: "partial",
    });

    const a = score(plantilla("El partido en el gobierno"));
    const b = score(plantilla("El partido de oposicion"));
    assert.equal(a.total, b.total, "el sujeto de la afirmacion no puede alterar el puntaje");
    assert.equal(a.band, b.band);
  });

  test("es una funcion pura: la misma entrada da siempre el mismo resultado", () => {
    const f = expedienteEjemplar();
    assert.deepEqual(score(f), score(f));
  });
});

// ===========================================================================
// INVARIANTES DE CIERRE
// Propiedades que deben cumplirse SIEMPRE, no en un caso concreto.
// ===========================================================================
describe("Invariantes de cierre del sistema de puntuacion", () => {
  /** I1 — Con identica evidencia, declarar limites nunca puede reducir el puntaje. */
  test("I1: declarar limites verdaderos nunca reduce el puntaje", () => {
    const conLimites = expedienteEjemplar();
    const sinLimites: EvidenceFile = {
      ...conLimites,
      limits: { gaps: "", pendingSources: "", whatWouldChange: "" },
    };
    const a = score(conLimites);
    const b = score(sinLimites);
    assert.ok(
      a.total >= b.total,
      `declarar limites bajo el puntaje: con ${a.total}, sin ${b.total}`
    );
    assert.ok(a.methodRigor > b.methodRigor, "el rigor debe subir al declarar limites");

    // Y lo mismo para un expediente sin fuente: la honestidad nunca penaliza.
    const honesto = build({
      claim: { text: "Una obra vial habria costado el doble en 2026.", channel: "WhatsApp", region: "Ica", topic: "Gasto publico" },
      limits: { gaps: "No hay expediente publicado.", pendingSources: "Solicitud bajo Ley N.º 27806.", whatWouldChange: "El contrato adjudicado lo resolveria." },
      classification: "review",
    });
    const mudo: EvidenceFile = { ...honesto, limits: { gaps: "", pendingSources: "", whatWouldChange: "" } };
    assert.ok(
      score(honesto).total >= score(mudo).total,
      "en ausencia de fuente, declarar limites tampoco puede penalizar"
    );
  });

  /** I2 — Prudencia por encima de asercion sin sustento, con identica evidencia. */
  test("I2: 'en investigacion' puntua mas que 'verificada' sin sustento", () => {
    const sinEvidencia = {
      claim: { text: "El municipio gasto 2 millones de soles en publicidad en 2026.", channel: "Radio", region: "Lima", topic: "Gasto publico" },
      limits: { gaps: "No hay reporte publicado.", pendingSources: "Portal de transparencia municipal.", whatWouldChange: "El reporte de ejecucion lo resolveria." },
    };
    const prudente = score(build({ ...sinEvidencia, classification: "review" }));
    for (const asertiva of ["verified", "false", "partial"] as Classification[]) {
      const r = score(build({ ...sinEvidencia, classification: asertiva }));
      assert.ok(
        prudente.total > r.total,
        `'review' (${prudente.total}) debe superar a '${asertiva}' (${r.total}) sin sustento`
      );
    }
  });

  /** I3 — El texto irrelevante nunca mejora el puntaje. */
  test("I3: anadir texto irrelevante nunca mejora el puntaje", () => {
    const base = expedienteEjemplar();
    const ruidos = [
      " Por lo demas, conviene recordar la importancia de la transparencia en general.",
      " Este tema es muy interesante y merece atencion de todos los ciudadanos.",
      " Cabe destacar asimismo que la informacion publica es un derecho fundamental.",
    ];
    for (const ruido of ruidos) {
      const conRuido: EvidenceFile = {
        ...base,
        crossCheck: { ...base.crossCheck, statement: base.crossCheck.statement + ruido },
        limits: { ...base.limits, gaps: base.limits.gaps + ruido },
      };
      assert.ok(
        score(conRuido).total <= score(base).total,
        `el ruido "${ruido.trim().slice(0, 30)}…" mejoro el puntaje`
      );
    }
  });

  /** I4 — Una fuente valida pero irrelevante no cuenta como evidencia. */
  test("I4: una fuente valida pero irrelevante no suma como evidencia", () => {
    const base = expedienteEjemplar();
    const ajena: EvidenceFile = {
      ...base,
      source: {
        title: "Bases del concurso nacional de fotografia submarina",
        url: "https://www.gob.pe/institucion/cultura/concursos",
        issuer: "Ministerio de Cultura",
        publishedAt: "2026-03-01",
        declaredKind: "primary_official",
      },
      crossCheck: { ...base.crossCheck, statement: "Las bases detallan las categorias fotograficas y el jurado." },
    };
    const r = score(ajena);
    assert.ok(r.caps.some((c) => c.id === "cap_irrelevant_source"), "debe activarse el techo de irrelevancia");
    assert.ok(r.evidenceStrength < score(base).evidenceStrength, "la fuerza de evidencia debe caer");
    assert.ok(r.total < score(base).total);
  });

  /** I5 — Ninguna clasificacion recibe puntos solo por estar seleccionada. */
  test("I5: seleccionar una clasificacion no otorga puntos por si mismo", () => {
    const r = score(expedienteEjemplar());
    const dim = r.dimensions.find((d) => d.id === "classification_care")!;
    const elegida = dim.signals.find((s) => s.id === "class_chosen")!;
    assert.equal(elegida.points, 0, "elegir una casilla no puede otorgar puntos");

    // Todos los puntos de la dimension deben proceder del respaldo, no de la eleccion.
    const respaldo = dim.signals.find((s) => s.id === "class_backed")!;
    assert.equal(respaldo.points, dim.max, "el respaldo debe aportar la totalidad de la dimension");

    // Y con las cuatro clasificaciones, un expediente vacio sigue en cero.
    for (const c of ["verified", "partial", "false", "review"] as Classification[]) {
      const vacio = score({ ...emptyEvidenceFile(), classification: c });
      assert.equal(vacio.total, 0, `un expediente vacio clasificado '${c}' debe valer 0`);
    }
  });

  /** I6 — El desglose por dimension es explicable y suma lo que dice sumar. */
  test("I6: el puntaje se explica por dimension y los numeros cuadran", () => {
    const r = score(expedienteEjemplar());
    assert.equal(r.dimensions.length, 5);
    const suma = r.dimensions.reduce((s, d) => s + d.earned, 0);
    assert.equal(suma, r.rawTotal, "las dimensiones deben sumar el total bruto");

    for (const d of r.dimensions) {
      const senales = d.signals.reduce((s, x) => s + x.points, 0);
      assert.ok(d.earned <= d.max, `${d.id} excede su maximo`);
      assert.ok(
        d.earned === Math.max(0, Math.min(d.max, senales)),
        `${d.id}: las senales no explican el valor obtenido`
      );
      assert.ok(d.step >= 1 && d.step <= 5, `${d.id} debe apuntar a un paso del protocolo`);
    }
  });

  /** I7 — Rigor metodologico y fuerza de la evidencia son medidas independientes. */
  test("I7: el rigor metodologico se informa aparte de la fuerza de la evidencia", () => {
    const honesto = build({
      claim: { text: "Una publicacion viral afirma que el costo de la obra vial se duplico en 2026.", channel: "WhatsApp", region: "Cajamarca", topic: "Gasto publico" },
      crossCheck: { issuer: "", dataDate: "", period: "", unit: "", scope: "", statement: "Busque en el SEACE y en el portal del gobierno regional sin encontrar el expediente publicado." },
      limits: {
        gaps: "No existe expediente de contratacion publicado para esta obra en el SEACE.",
        pendingSources: "Solicitud de acceso a la informacion al Gobierno Regional bajo la Ley N.º 27806.",
        whatWouldChange: "El expediente de contratacion con el monto adjudicado resolveria la afirmacion.",
      },
      classification: "review",
    });

    const r = score(honesto);
    // Esta es la demostracion pedida: el caso honesto pierde puntos por evidencia
    // faltante, NO por admitir incertidumbre.
    assert.equal(r.methodRigor, 100, "aplico el metodo de forma impecable");
    assert.equal(r.evidenceStrength, 0, "no logro reunir evidencia verificable");

    const ejemplar = score(expedienteEjemplar());
    assert.equal(ejemplar.methodRigor, 100);
    assert.ok(ejemplar.evidenceStrength > 90, "el ejemplar debe tener evidencia fuerte");

    // Un expediente con evidencia fuerte pero metodo pobre: el espejo del anterior.
    const descuidado = build({
      claim: { text: "Subio.", channel: "", region: "", topic: "" },
      source: { title: "Consulta Amigable", url: "https://apps5.mineco.gob.pe/transparencia/Navegador/", issuer: "MEF", publishedAt: "2026-06-30", declaredKind: "primary_official" },
      crossCheck: { issuer: "MEF", dataDate: "2026-06-30", period: "2026", unit: "Soles", scope: "Cajamarca", statement: "El portal muestra el presupuesto vial de Cajamarca." },
      limits: { gaps: "", pendingSources: "", whatWouldChange: "" },
      classification: "verified",
    });
    const d = score(descuidado);
    assert.ok(d.methodRigor < 50, `metodo pobre debe dar rigor bajo, dio ${d.methodRigor}`);
    assert.ok(
      r.methodRigor > d.methodRigor,
      "el expediente honesto sin evidencia debe superar en RIGOR al descuidado con evidencia"
    );
  });

  test("I7b: ambas medidas se mantienen en el rango 0-100", () => {
    for (const f of [emptyEvidenceFile(), expedienteEjemplar()]) {
      const r = score(f);
      for (const v of [r.methodRigor, r.evidenceStrength]) {
        assert.ok(v >= 0 && v <= 100, `fuera de rango: ${v}`);
      }
    }
  });
});

// ===========================================================================
// GARANTIAS ESTRUCTURALES
// ===========================================================================
describe("Garantias estructurales del motor", () => {
  test("nunca decide si la afirmacion es verdadera o falsa", () => {
    const r = score(expedienteEjemplar()) as unknown as Record<string, unknown>;
    for (const prohibida of ["verdict", "veredicto", "isTrue", "truth", "suggestedClassification", "classification"]) {
      assert.ok(!(prohibida in r), `el resultado no debe exponer '${prohibida}'`);
    }
  });

  test("siempre exige revision humana, cualquiera que sea el puntaje", () => {
    for (const f of [emptyEvidenceFile(), expedienteEjemplar()]) {
      assert.equal(score(f).requiresHumanReview, true);
    }
  });

  test("explica cada dimension con senales legibles en ambos idiomas", () => {
    const r = score(expedienteEjemplar());
    assert.equal(r.dimensions.length, 5, "una dimension por cada paso del protocolo");
    assert.deepEqual(r.dimensions.map((d) => d.step), [1, 2, 3, 4, 5]);
    for (const d of r.dimensions) {
      assert.ok(d.signals.length > 0, `${d.id} debe explicar su puntaje`);
      for (const s of d.signals) {
        assert.ok(s.labelEs.trim().length > 0, `${s.id} sin texto en espanol`);
        assert.ok(s.labelEn.trim().length > 0, `${s.id} sin texto en ingles`);
        assert.notEqual(s.labelEs, s.labelEn, `${s.id} no esta traducido`);
      }
    }
  });

  test("el puntaje se mantiene en el rango 0-100 en todos los casos", () => {
    const casos = [emptyEvidenceFile(), expedienteEjemplar()];
    for (const f of casos) {
      const r = score(f);
      assert.ok(r.total >= 0 && r.total <= 100, `fuera de rango: ${r.total}`);
      assert.ok(r.rawTotal >= 0 && r.rawTotal <= 100);
      assert.ok(r.total <= r.rawTotal, "el techo solo puede reducir, nunca aumentar");
    }
  });

  test("las dimensiones suman exactamente 100 puntos posibles", () => {
    const r = score(expedienteEjemplar());
    assert.equal(r.dimensions.reduce((s, d) => s + d.max, 0), 100);
  });

  test("un expediente ejemplar alcanza la banda ejemplar", () => {
    const r = score(expedienteEjemplar());
    assert.ok(r.total >= 85, `el expediente ejemplar obtuvo ${r.total}`);
    assert.equal(r.band, "exemplary");
    assert.equal(r.caps.length, 0, "no debe activarse ningun techo");
  });
});
