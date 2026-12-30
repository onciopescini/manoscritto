---
name: mappa
description: >-
  Propone l'elenco delle funzionalità dell'app, lo fa confermare al founder e scrive .manoscritto/grafo.json con i
  collegamenti ricavati dal codice. È il secondo passo di Manoscritto, dopo l'intento.
disable-model-invocation: true
argument-hint: "[rifai]"
---

# /manoscritto:mappa

Scrivi `.manoscritto/grafo.json`: le funzionalità dell'app, i file di ognuna e i collegamenti tra loro.
Una funzionalità è un'unità di comportamento che l'utente finale riconosce (prenotazione, rimborso, login).

Argomento ricevuto: `$ARGUMENTS`

## Regole

- Scrivi solo dentro `.manoscritto/`. Nessun commit, nessun cambio di ramo, nessuno script del repo.
- Serve `.manoscritto/intento.md`. Se manca, fermati e rimanda a `/manoscritto:intento`.
- Se `grafo.json` esiste e l'argomento non è `rifai`, mostra il riepilogo e chiedi se aggiornarlo.

## Passo 1 — Inventario (nessun modello)

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/inventario.mjs" --repo . --indice
```

Stampa una riga per "unità" (una function, una pagina, una rotta): righe di codice, tabelle lette e scritte, funzioni
del database chiamate, servizi esterni. Sono euristiche per TypeScript/JavaScript: se l'inventario è vuoto o povero,
ricava le unità leggendo la struttura del repo dallo specchio filtrato e dillo al founder.

## Passo 2 — Proposta

Raggruppa le unità in funzionalità. Criteri:

- il nome è quello che userebbe il founder, in minuscolo con trattini;
- ogni unità sta in una sola funzionalità; nessuna resta fuori;
- la `famiglia` è il tipo generale (prenotazione, checkout, rimborso, payout, autenticazione, privacy…);
- la `marcatura` (`soldi`, `dati`, `accessi`) viene dall'intento;
- una funzionalità sopra le 5.000 righe circa si divide in `parti`: chi scriverà il manoscritto le affronterà una
  alla volta.

Scrivi la proposta in `.manoscritto/.cache/mappa.json`:

```json
{ "funzionalita": [
  { "id": "rimborsi", "famiglia": "rimborso", "marcatura": ["soldi", "accessi"],
    "parti": [ { "id": "rimborso-admin", "unita": ["function:admin-process-refund"] },
               { "id": "rimborso-host", "unita": ["function:host-process-refund"] } ] },
  { "id": "privacy", "famiglia": "privacy", "marcatura": ["dati"], "unita": ["function:generate-gdpr-export", "pagina:Privacy*"] }
] }
```

In `unita` si può usare `*`; il nome scritto per intero vince sul modello.

## Passo 3 — Grafo e controllo (nessun modello)

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/grafo.mjs" componi .manoscritto/.cache/mappa.json --repo .
node "${CLAUDE_PLUGIN_ROOT}/scripts/grafo.mjs" collegamenti --repo .
```

`componi` espande le unità in file e assegna a ogni funzionalità il codice condiviso a cui arriva solo lei.
`collegamenti` calcola i legami `chiamata` ed `entita` e controlla il risultato. Correggi la mappa finché il controllo
dice `VALIDO` con zero unità non assegnate.

## Passo 4 — Conferma del founder

La prima volta l'elenco lo conferma il founder. Mostragli i nomi con righe di codice e marcatura, e chiedi a scelta
multipla: va bene, più fine, più grossa. Se cambia, torna al passo 2.

## Passo 5 — Chiusura

Tre righe: quante funzionalità, quali toccano soldi, e il prossimo comando: `/manoscritto:scrivi <funzionalità>`,
partendo da una che tocca soldi.
