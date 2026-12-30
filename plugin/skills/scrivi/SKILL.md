---
name: scrivi
description: >-
  Scrive il manoscritto di una funzionalità (cosa fa davvero il codice, frase per frase, con file:riga) e ne
  verifica i fatti: ancore controllate da uno script, frasi controllate da un modello piccolo, correzioni.
disable-model-invocation: true
argument-hint: "<funzionalità>"
---

# /manoscritto:scrivi

Scrivi e verifica `.manoscritto/funzionalita/<funzionalità>.md`. Funzionalità richiesta: `$ARGUMENTS`

Tu orchestri. A scrivere sono dei subagenti; a verificare sono processi separati lanciati da uno script. Il costo di
ogni passo si misura.
Con `S` si intende `node "${CLAUDE_PLUGIN_ROOT}/scripts`.

## Regole

- Scrivi solo dentro `.manoscritto/`. Nessun commit, nessun cambio di ramo, nessuno script del repo.
- Servono `.manoscritto/intento.md` e `.manoscritto/grafo.json`, e la funzionalità deve essere nel grafo.
- Una funzionalità alla volta.
- Dopo ogni subagente registra il costo che la sua notifica di fine lavoro riporta:
  `S/telemetria.mjs" registra --repo . --fase <scrittura|verifica|correzione> --funzionalita <id> --token <n> --chiamate <n> --durata-ms <n> --modello <m>`

## Passo 1 — Specchio filtrato

```bash
S/filtro-segreti.mjs" specchio --repo . <file e cartelle della funzionalità presi da grafo.json> <cartella delle migration> <documenti di decisione>
```

## Passo 2 — Scrittura

Avvia un subagente `manoscritto:scrittore` per ogni parte della funzionalità (uno solo se non ha parti), in
parallelo. A ognuno dai, e nient'altro:

- i file della sua parte e il codice condiviso della funzionalità (da `grafo.json`);
- il percorso dello specchio e di `intento.md`;
- il file da scrivere: `.manoscritto/.cache/scrittura/<funzionalità>/<parte>.md`, che comincia da `## Scopo`.

Poi componi il manoscritto:

```bash
S/unisci-parti.mjs" <funzionalità> --repo .
```

## Passo 3 — Ancore (nessun modello)

```bash
S/verifica-ancore.mjs" .manoscritto/funzionalita/<funzionalità>.md --repo . --correggi
```

Le ancore spostate si correggono da sole. Quelle rotte e le frasi senza ancora passano al passo 5.

## Passo 4 — Frasi (modello piccolo, processi separati)

```bash
S/verifica-frasi.mjs" verifica .manoscritto/funzionalita/<funzionalità>.md --repo .
```

Un comando solo: prepara i pacchetti, lancia un verificatore per pacchetto come processo separato di Claude Code
(senza strumenti, in una cartella vuota), raccoglie i verdetti, registra token e costo, e stampa il quadro con le
frasi da correggere. Non avviare tu dei subagenti per questo passo.

## Passo 5 — Correzioni (al massimo 2 giri)

`applica` elenca le frasi da correggere, ognuna con il motivo. Passale a un subagente `manoscritto:scrittore`
insieme allo specchio, e fatti restituire un file `correzioni.json`: `[{"id":"…","testo":"<frase corretta con le sue ancore>"}]`.
Una frase che non si riesce a provare va riscritta in modo più stretto, non difesa.

```bash
S/verifica-frasi.mjs" correggi .manoscritto/funzionalita/<funzionalità>.md --repo . correzioni.json
```

Poi ripeti i passi 3 e 4: il passo 4 riprende da solo le sole frasi senza verdetto. Dopo due correzioni una frase resta `non verificato`.

## Passo 6 — Chiusura

```bash
S/verifica-frasi.mjs" chiudi .manoscritto/funzionalita/<funzionalità>.md --repo .
S/verifica-ancore.mjs" .manoscritto/funzionalita/<funzionalità>.md --repo .
S/matrice-controlli.mjs" <funzionalità> --repo .
S/telemetria.mjs" riepiloga --repo . --funzionalita <funzionalità>
```

`matrice-controlli` legge la sezione "Controlli in ingresso" e scrive `.manoscritto/controlli/<funzionalità>.md`: per
ogni controllo, in quali punti di ingresso c'è e in quali manca. È un documento per il founder, non un elenco di
buchi: un'assenza può essere voluta. Indicaglielo e digli quante celle "assente" contiene.

`chiudi` scrive `[vera]`, `[corretta]` o `[non verificato]` in fondo a ogni frase e il riepilogo in testa.
Riferisci al founder: frasi totali, vere, corrette, non verificate; quota di ancore valide (obiettivo: almeno 95%);
token e tempo per fase; cosa gli scrittori non hanno trovato. Prossimo comando: `/manoscritto:scansiona <funzionalità>`.
