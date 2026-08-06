# TRAZA — Evidence you can follow

TRAZA is a bilingual (Spanish/English), mobile-first prototype for youth-led
media and information literacy. It turns claim verification into a shared,
guided practice: isolate a claim, reach the primary source, cross-check the
official record, declare the limits of the evidence, and classify only what
that evidence supports.

**This is a working prototype, not a live fact-checking service.** There is
no server, no authentication, and no independent editorial review yet.
Records created in the app stay in your browser's local storage.

TRAZA is an independent project. It is not an official UNESCO product and has
no UNESCO endorsement, approval, or affiliation.

## The protocol

1. **Isolate the claim** — a concrete, checkable proposition, not an opinion.
2. **Reach the primary source** — title, URL, issuer, date.
3. **Cross-check the official record** — issuer, date, period, unit, scope.
4. **Declare limits** — gaps, pending sources, what would change the conclusion.
5. **Classify with evidence** — the most cautious category the evidence supports.

Four classifications: verified, partially verified, false, under review.
"Under review" is a legitimate, methodologically strong outcome — declaring
that something could not be established is treated as a result, not a
failure.

## What is scored

The scoring engine measures the *method*, never the verdict and never
popularity. It reports two figures separately: **methodological rigour**
(how well the protocol was applied) and **strength of evidence** (how much
verifiable evidence was actually found), plus a breakdown across the five
steps above. A well-reasoned "could not be established" can score as high in
rigour as a fully sourced claim — it simply scores lower in evidence, and the
interface says so explicitly.

## AI boundaries

An AI assistant may suggest searches, suggest which official source or
transparency portal to check, explain bureaucratic language, translate, and
flag incomplete or inconsistent fields. It cannot decide the truth, assign a
classification, invent or complete a source, or publish on its own. Every AI
suggestion is labelled, rejectable, and logged. With no AI provider
configured, the app works completely without degrading.

## Run locally

Requirements: Node.js ≥ 22.18.

```bash
cd plataforma
npm ci
npm run dev
```

Open `http://localhost:3000`.

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Team

- Marcelo Valeri Quispe Cruz — [LinkedIn](https://www.linkedin.com/in/marcelo-valeri-iatencion)
- Alcántara Mondragón José Manuel — [LinkedIn](https://www.linkedin.com/in/enermik)

## Status

Active development. Some functional blocks (the international country-pack
directory, full bilingual parity, and the local moderation walkthrough) are
still being completed. See the code and its tests for the current state —
this README will not claim a feature is finished before its tests do.

## License

MIT — see [LICENSE](LICENSE).
