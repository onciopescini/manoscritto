# Formati dei file

> Estratto da `docs/master-prompt-v2.md` (§7), versione del 17/11/2026. I rimandi "§N" indicano le
> sezioni del master prompt: l'indice in `CLAUDE.md` dice in quale file di `docs/` si trova ognuna.

## 7. Formati dei file nel repo dell'utente

Tutto vive in `.manoscritto/`, tranne i test generati.

```
.manoscritto/
  intento.md
  grafo.json
  funzionalita/<nome>.md
  buchi.md
  zona-grigia.md
  domande.md
  scansioni/<AAAA-MM-GG-HHMM>.md
  immunita/lenti.json          (Fase 2)
  immunita/anticorpi.md        (Fase 2)
  skill/<famiglia>/SKILL.md     (Fase 2)
  skill/<famiglia>/ANTISKILL.md (Fase 2)
  skill/<famiglia>/coppie.jsonl (Fase 2)
  .cache/                       (artefatti intermedi, ignorabili)
tests/manoscritto/<impronta>.test.<ext>
```

### 7.1 `intento.md`

```markdown
# Intento — <nome app>
Aggiornato: <data> · confermato da: <founder>

## Scopo
<due-tre righe>

## Utenti e ruoli
- <ruolo>: <cosa può fare>

## Regole ferree (livello 0, massimo 10)
- RF-1: <affermazione verificabile> · idea di test: <una riga>

## Principi (livello 1)
- P-1: <regola non verificabile con un test>

## Marcatura
| Elemento | Tipo | Marcatura |
|---|---|---|
| payments | tabella | soldi |
| profiles | tabella | dati |
| verify-admin | function | accessi |

## Backlog
- <percorso file>: <come sono scritte le voci>

## Fuori perimetro
- <cosa non va segnalato>
```

### 7.2 `funzionalita/<nome>.md`

```markdown
# <Nome funzionalità>
Famiglia: <prenotazione | checkout | …> · marcatura: <soldi/dati/accessi> · scritta: <data> · commit: <hash>
Verifica fatti: <n> frasi · <n> vere · <n> corrette · <n> non verificate

## Scopo
## Punti di ingresso
- `percorso:riga` `simbolo` — <chi lo chiama>
## Flusso
1. <passo> — `percorso:riga` `simbolo`  [vera]
## Dati letti e scritti
## Stati e transizioni
## Chiamate esterne
## Casi gestiti
## Decisioni e promesse trovate
- <promessa> — fonte: `docs/…:riga` — nel codice: sì/no
```

### 7.3 `buchi.md`

Una tabella, ordinata per gravità e poi per data. Colonne:

| impronta | funzionalità | lenti | titolo | gravità | prova | stato | backlog | test | prompt |
|---|---|---|---|---|---|---|---|---|---|

- `prova`: `forte` / `media` / `debole` / `da misurare: <misura>`.
- `stato`: `aperto`, `da-misurare`, `confermato`, `rischio-accettato (scade <data>)`, `chiuso`, `riaperto`,
  `non-confermato`.
- `backlog`: `nuovo` oppure il riferimento alla voce.
- `prompt`: link a una sezione in fondo al file con il prompt di correzione, pronto da incollare in Claude Code.

### 7.4 `domande.md`

Una domanda per buco, nel formato:

```markdown
### <impronta> — <titolo> (gravità)
Cosa succede: <una riga>
Domanda: <precisa>
A) è un bug, lo correggo   B) è un bug, accetto il rischio   C) non è un bug, perché: ___   D) altro: ___
Comportamento atteso proposto: <una riga> → confermi? sì / no, invece: ___
```

Tetto: tutte le domande di gravità alta più al massimo 5 delle altre. Le restanti passano alla scansione successiva.

### 7.5 `scansioni/<data>.md`

Funzionalità scansionate, commit del repo, versione delle lenti, rilievi per lente e per passata, buchi nuovi, noti,
zona grigia, test generati e loro esito, **token per passata e per funzionalità**, tempo, errori.

### 7.6 `grafo.json`

```json
{
  "versione": 1,
  "commit": "<hash>",
  "funzionalita": [
    { "id": "rimborso", "famiglia": "rimborso", "marcatura": ["soldi"], "file": ["…"], "manoscritto": "funzionalita/rimborso.md" }
  ],
  "collegamenti": [
    { "da": "rimborso", "a": "payout", "tipo": "chiamata | entita | co-modifica", "peso": 0.8 }
  ]
}
```

### 7.7 Fase 2: `immunita/lenti.json`, `anticorpi.md`, skill

```json
{ "lenti": [ { "id": "pagamenti-rimborsi", "versione": 3, "origine": "lenti-iniziali.md",
  "confermati": 12, "falsi_positivi": 1, "non_confermati": 2, "rischio_accettato": 1, "varianti": [] } ] }
```

`coppie.jsonl`, una riga per caso:

```json
{"famiglia":"rimborso","caso":"…","peggiore":"…","perche":"…","migliore":"…","prova":"commit o test","fonte":"buco <impronta>","livello":"repo"}
```
