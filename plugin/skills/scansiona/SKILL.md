---
name: scansiona
description: >-
  Scansiona una funzionalità: tutte le lenti in triage, filtri, passata profonda sui rilievi che la meritano, poi
  buchi.md, domande.md e zona-grigia.md. Serve il manoscritto della funzionalità già scritto e verificato.
disable-model-invocation: true
argument-hint: "<funzionalità> [tetto in dollari]"
---

# /manoscritto:scansiona

Argomenti ricevuti: `$ARGUMENTS`

La scansione la fa uno script: tu la lanci, leggi il risultato e lo riferisci. Non avviare subagenti e non fare tu
la revisione: i revisori sono processi separati, senza strumenti, che ricevono solo il pacchetto preparato dallo script.
Con `S` si intende `node "${CLAUDE_PLUGIN_ROOT}/scripts`.

## Regole

- Si scrive solo in `.manoscritto/` e in `tests/manoscritto/`. Nessun commit, nessun cambio di ramo.
- Servono `intento.md`, `grafo.json` e `funzionalita/<funzionalità>.md` con il riepilogo della verifica in testa.
  Se manca qualcosa rimanda al comando giusto (`intento`, `mappa`, `scrivi`).
- Prima di partire controlla che i revisori siano davvero isolati: `S/esegui-agente.mjs" --prova-isolamento`.
  Se non risponde `ISOLATO`, fermati e riferiscilo: una revisione non isolata non è una revisione.
- Dichiara il tetto di spesa al founder prima di lanciare (predefinito: 3 dollari per funzionalità).

## Passo 1 — Scansione

```bash
S/scansiona.mjs" <funzionalità> --repo . --tetto-usd <tetto>
```

Fa tutto: pacchetti per lente (divisi perché restino piccoli), triage sul modello piccolo, controllo dei rilievi,
deduplica per impronta, gravità dalla marcatura, confronto con il backlog (i casi ambigui li decide il modello
piccolo), passata profonda sul modello grande solo per i buchi nuovi di gravità alta, o con confidenza alta, o visti
da almeno due lenti. Il tetto ferma i lanci nuovi; i processi già partiti finiscono.

Scrive `buchi.json` (il registro), `buchi.md`, `domande.md`, `zona-grigia.md`, `scansioni/<data>.md`.

## Passo 2 — Prove

Per i buchi nuovi con stato `aperto` e gravità alta o media, uno alla volta, dal più grave:

```bash
S/prova.mjs" genera <impronta> --repo .
```

Scrive `tests/manoscritto/<impronta>.test.<ext>` e lo esegue (un file solo, senza rete). Tre esiti:

- **fallisce**: prova forte. Il buco è dimostrato.
- **passa**: il buco probabilmente non esiste. Lo stato diventa `non-confermato`.
- **non eseguibile**: rilancia `genera` una volta (riceve l'errore e corregge il test). Se resta così, è prova media.

Serve `.manoscritto/prove.json` con i comandi dei test. Se manca, ricavali dal repo (come si lancia un singolo file
di test, senza rete e senza avviare l'app), proponili al founder e scrivili solo dopo il suo sì.
I buchi `da-misurare` non hanno un test: hanno la misura scritta nel registro.

## Passo 3 — Riferire

Cinque righe: buchi nuovi per gravità; quanti dimostrati da un test; quanti già nel backlog; quanti da misurare;
costo e tempo. Poi indica `domande.md`: il founder risponde lì, e `/manoscritto:esiti` aggiorna gli stati.
Indica anche `controlli/<funzionalità>.md`, la matrice dei controlli scritta da `/manoscritto:scrivi`: le assenze
stanno lì, come documento unico da scorrere, e non diventano domande.
Il silenzio non cambia nulla.
