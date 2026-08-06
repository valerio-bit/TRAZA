# TRAZA

**Evidence you can follow.**

TRAZA is a bilingual, mobile-first working prototype prepared as a base for the
UNESCO Youth Hackathon 2026. It turns media and information literacy into a
guided, collective practice: users isolate a verifiable claim, reach a primary
source, check the official record, declare uncertainty, and classify only what
the evidence supports.

This repository contains:

- a Spanish/English interactive prototype;
- a five-step evidence lab;
- a local evidence record with marked demonstration cases;
- device-local persistence and JSON export;
- a monitoring dashboard that separates actual demo data from proposed pilot
  targets;
- the Peru country-pack concept and AI governance safeguards;
- an application-readiness section aligned with the official form.

## Important status

This is a **working application prototype**, not a live fact-checking service.
User-created records stay in the browser and are not independently reviewed.
The demonstration cases are visibly marked. Production use would require
authentication, a moderated publishing workflow, privacy review, incident
response, and durable storage.

## Run locally

Requirements: Node.js 22.13 or newer.

```text
npm install
npm run dev
```

Open `http://localhost:3000`.

## Quality checks

```text
npm run build
node --test tests/rendered-html.test.mjs
```

## Data model

The prototype intentionally uses browser local storage. It sends no case data
to a server. Use the Monitoring view to export a JSON backup or reset the local
demo. See `country-packs/peru.json` for the first country localization layer.

## Official programme references

- UNESCO call: <https://www.unesco.org/en/articles/unesco-youth-hackathon-2026>
- Official submission form: <https://tally.so/r/MePkYk>
- Submission deadline: 16 August 2026, 23:59 Paris time (16:59 Lima time)

TRAZA is an independent project and is not an official UNESCO product.
