---
name: intento
description: >-
  Intervista il founder e scrive .manoscritto/intento.md: scopo dell'app, ruoli, regole ferree verificabili,
  marcatura di soldi/dati/accessi, backlog e perimetro. È il primo passo di Manoscritto su un repo.
disable-model-invocation: true
argument-hint: "[rifai]"
---

# /manoscritto:intento

Scrivi `.manoscritto/intento.md` per il repo in cui ti trovi. Sei l'"elefante": hai tutto il contesto e parli con il
founder. Prima di cominciare leggi `${CLAUDE_PLUGIN_ROOT}/prompts/intervistatore.md`: è il tuo ruolo.

Argomento ricevuto: `$ARGUMENTS`

## Regole che valgono per tutto il comando

- Scrivi solo dentro `.manoscritto/`. Nessun commit, nessun cambio di ramo, nessuno script del repo.
- Non leggere i file del repo direttamente. Leggi le copie filtrate nello specchio (passo 1): il filtro toglie i file
  di segreti e maschera le chiavi. Se una cosa che ti serve è stata esclusa, dillo al founder invece di aggirare il filtro.
- Ogni affermazione sul codice porta `percorso:riga`. Senza prova scrivi "non verificato".

## Passo 0 — C'è già un intento?

Se `.manoscritto/intento.md` esiste e l'argomento non è `rifai`, mostralo in sintesi e chiedi al founder se vuole
aggiornarlo o rifarlo da capo. L'intento si rifà solo quando lo chiede lui o quando cambia lo scopo.

## Passo 1 — Specchio filtrato

Guarda prima cosa c'è, senza leggere contenuti:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/filtro-segreti.mjs" elenca --repo .
```

Poi copia nello specchio solo ciò che serve alla bozza. Parti dai documenti e allarga se non basta:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/filtro-segreti.mjs" specchio --repo . README.md CLAUDE.md <altri documenti> <schema> <cartella delle function>
```

Candidati tipici: README, CLAUDE.md, AGENTS.md, documenti di architettura e di decisione, lo schema del database o
l'ultima migration che lo riassume, la cartella delle function o delle rotte del server, i file di backlog.
Lo specchio è in `.manoscritto/.cache/specchio/`, con gli stessi percorsi del repo. Leggi da lì.

Riferisci al founder in una riga quanti file sono stati esclusi e quanti segreti mascherati.

## Passo 2 — Bozza

Prepara la bozza descritta in `prompts/intervistatore.md`. Per la marcatura elenca tabelle, rotte e function che
toccano soldi, dati personali o accessi; per i pagamenti l'elenco deve essere completo, non a campione.
Non mostrare ancora il file: la bozza serve a formulare le domande.

## Passo 3 — Intervista

Al massimo 10 domande, a scelta multipla dove possibile, con la tua proposta come prima opzione.
Usa lo strumento per le domande strutturate se è disponibile, a piccoli gruppi; altrimenti chiedi in chat.
Temi obbligatori: scopo · utenti e ruoli · cosa costa di più se va storto · regole ferree · backlog · fuori perimetro.

## Passo 4 — Scrittura

Scrivi `.manoscritto/intento.md` seguendo esattamente `${CLAUDE_PLUGIN_ROOT}/templates/intento.md`.

- Regole ferree: al massimo 10, ognuna come affermazione verificabile, ognuna con `· idea di test:`.
  Quelle che non si riescono a rendere verificabili scendono tra i principi.
- Marcatura: una riga per elemento; la colonna Marcatura usa solo `soldi`, `dati`, `accessi` (anche più d'una,
  separate da virgola).
- Backlog: percorso dei file e una riga su come sono scritte le voci (per esempio "una voce per riga, con codice E123").

## Passo 5 — Controllo

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/controlla-intento.mjs" .manoscritto/intento.md --repo .
```

Correggi finché il controllo passa. Gli avvisi che restano li riporti al founder.

## Passo 6 — Conferma

Mostra al founder il file scritto e chiedi conferma. Solo dopo il suo sì riempi la riga
`Aggiornato: <data> · confermato da: <nome>`. Chiudi con tre righe: cosa hai scritto, cosa è rimasto dubbio, e il
prossimo comando (`/manoscritto:mappa`).
