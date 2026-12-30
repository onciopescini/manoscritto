# Script deterministici

> Estratto da `docs/master-prompt-v2.md` (§8), versione del 17/11/2026. I rimandi "§N" indicano le
> sezioni del master prompt: l'indice in `CLAUDE.md` dice in quale file di `docs/` si trova ognuna.

## 8. Script deterministici

Tutti in `scripts/` nel repo di Manoscritto, scritti in Node (`.mjs`), con test propri. Ognuno legge e scrive file,
non chiama LLM.

| Script | Cosa fa |
|---|---|
| `filtro-segreti` | Prima di ogni lettura da parte di un agente: esclude `.env*`, file di chiavi, cartelle di segreti; maschera nel testo stringhe che sembrano chiavi API, token, password (pattern noti + entropia). Registra cosa ha escluso. |
| `verifica-ancore` | §5.3: per ogni ancora controlla file, righe e simbolo; esiti `ancora-ok`, `ancora-spostata`, `ancora-rotta`. |
| `impronta` | §8.3. |
| `deduplica` | Unisce i rilievi con la stessa impronta; se l'impronta manca, confronto per somiglianza solo come ultimo passo. |
| `backlog-match` | §8.5. |
| `gravita` | §8.6. |
| `stati` | Applica le transizioni del ciclo di vita (§8.7) leggendo esiti dei test, diff e risposte del founder. |
| `diff-incrementale` | Dal diff tra due commit trova le funzionalità toccate e i vicini diretti nel grafo. |
| `telemetria` | Raccoglie token, tempi ed esiti per passata e funzionalità e li scrive in `scansioni/`. |
| `report` | Genera `buchi.md`, `domande.md` e il riepilogo finale. |

### 8.3 Impronta
`sha256(funzionalità + "|" + tipo_difetto + "|" + simbolo)` tagliato a 12 caratteri. Non usa i numeri di riga, che si
spostano. Due rilievi con la stessa impronta sono lo stesso buco.

### 8.5 Confronto con il backlog
1. Legge i file di backlog indicati in `intento.md`.
2. Cerca per ogni buco: simbolo, nome del file, identificativi citati (es. codici di voce), parole chiave del titolo.
3. Esito: `tracciato` (voce trovata, con riferimento), `in-lotto` (simbolo o correzione presente in un ramo non rilasciato,
   letto con `git grep <ramo>` senza cambiare ramo), `nuovo`.
4. Solo i casi con corrispondenze deboli passano a un modello piccolo, che risponde sì/no con il riferimento.

### 8.6 Gravità
1. Se le ancore toccano un elemento marcato `soldi`, `dati` o `accessi` → `alta`.
2. Se il difetto rompe un flusso dell'utente finale → `media`.
3. Testi, aspetto, messaggi → `bassa`.
4. L'LLM può proporre un livello in più, con motivazione; mai più di uno. Il founder può correggere.

### 8.7 Ciclo di vita
```
nuovo rilievo → (filtri) → aperto | da-misurare | zona-grigia
aperto → confermato (founder A) | rischio-accettato (founder B) | non-confermato (founder C, o test che passa)
da-misurare → aperto (misura conferma) | non-confermato (misura smentisce)
confermato → chiuso (il test passa dopo la correzione)
chiuso → riaperto (lo stesso test torna a fallire)
rischio-accettato → aperto (scadenza di 90 giorni, o cambiano i file coinvolti)
```
Il silenzio del founder lascia lo stato com'è e non allena nulla.
