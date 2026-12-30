# Architettura

> Estratto da `docs/master-prompt-v2.md` (§3, §4, §5), versione del 17/11/2026. I rimandi "§N" indicano le
> sezioni del master prompt: l'indice in `CLAUDE.md` dice in quale file di `docs/` si trova ognuna.

## 3. Il seme: l'EGM di Google

- Repo: `github.com/google/elephant-goldfish-model`, licenza Apache 2.0. Funziona come plugin in Claude Code, Codex,
  Antigravity e altri ambienti.
- Meccanismo: un agente "elefante" con tutto il contesto scrive un design document; revisori "goldfish" in contesti nuovi,
  senza la conversazione precedente, lo criticano; un umano decide. La review di un goldfish non sostituisce test e
  giudizio umano (lo dice lo stesso README).
- **Cosa prendiamo:** il principio dell'isolamento dei revisori e, se adatto, il meccanismo con cui l'EGM avvia contesti
  nuovi.
- **Cosa cambiamo:** l'EGM lavora prima del codice (rivede un design); Manoscritto lavora sul codice esistente:
  ricostruisce il design dal codice e lo confronta con l'intento. Dai nostri dati: le passate sul codice dell'applicazione analizzata hanno
  trovato difetti nelle stesse famiglie che l'EGM aveva già segnalato sul disegno. Correggere il disegno non garantisce il
  codice.
- **Cosa aggiungiamo:** intento con regole ferree, manoscritto ancorato e verificato, lenti specializzate e misurate,
  prove con test, confronto con il backlog, memoria che impara (immunità, skill duali), budget a due passate.
- **Regole di dipendenza:**
  - Niente fork. Si fissa una versione (commit o tag) dell'EGM e la si annota in `docs/decisioni.md`.
  - Lo si usa solo attraverso un **adattatore** (un file o modulo nostro) che espone una funzione del tipo
    "avvia un revisore a contesto vuoto con questi input". Se Google cambia il plugin, cambia solo l'adattatore.
  - Se l'EGM non è adatto o non è installabile, l'adattatore usa i subagenti di Claude Code con la stessa regola di
    isolamento. La scelta si fa al traguardo T0.
  - Una volta al mese si controllano le novità del repo EGM e si annotano nel registro.

## 4. Architettura generale

### 4.1 Il flusso di una scansione

```
 [Intento]            intervista al founder → intento.md (regole ferree, marcatura, backlog)
     ↓
 [Elefante]           legge il repo (filtrato) → funzionalita/<nome>.md con ancore file:riga
     ↓
 [Verifica fatti]     script sulle ancore + modello piccolo sulle frasi → manoscritto verificato   (M3 base)
     ↓
 [M1 Omologia]        domini attesi per la famiglia → domini mancanti                            (Fase 4)
     ↓
 [M2 Attivazione]     contesto a livelli per ogni lente                                           (Fase 3)
     ↓
 [Goldfish × lenti]   passata di triage (modello piccolo) → passata profonda (modello grande)
     ↓
 [Filtri]             impronta, deduplica, gravità da marcatura, confronto con backlog, M4 immunità (Fase 2)
     ↓
 [M5 Prova]           test che fallisce oggi, o stato "da misurare" con la misura proposta
     ↓
 [Founder]            conferma / rifiuta / accetta il rischio · chiude con il prompt di correzione
     ↓
 [M6 Skill duali]     gli esiti aggiornano SKILL e ANTISKILL, che armano i goldfish della volta dopo (Fase 2)
```

Nella Fase 1 si costruiscono: intento, elefante, verifica dei fatti, goldfish con le 7 lenti, filtri senza M4, M5, i file
di output. Gli altri moduli entrano nelle fasi successive (§17).

### 4.2 Principio di costo

Risposta "innata" economica e automatica su tutto; risposta "adattiva" costosa solo dove ci sono soldi, dati o accessi.
Dove basta una regola deterministica (hash, diff, grep, filtro) non si chiama un LLM.

## 5. I moduli in dettaglio

Per ogni modulo: scopo, parallelo accademico, input, procedura, output, costo, fase, criteri di qualità.

### 5.1 Intento (Fase 1)
- **Scopo:** fissare cosa deve fare l'app e cosa non deve mai succedere. Senza intento, i goldfish non sanno distinguere un
  buco da una scelta voluta.
- **Input:** il repo (README, CLAUDE.md, documenti di design se esistono) e un'intervista al founder.
- **Procedura:**
  1. L'elefante legge README e documenti e prepara una bozza di scopo e di marcatura (tabelle, rotte, function che
     toccano soldi, dati personali, accessi).
  2. Intervista: al massimo 10 domande, a scelta multipla dove possibile, ognuna con la bozza come risposta proposta.
     Temi obbligatori: scopo in due righe; utenti e ruoli; cosa costa di più se va storto; regole ferree; dov'è il
     backlog; cosa è fuori perimetro.
  3. Ogni regola ferrea viene riscritta come affermazione verificabile ("un utente non può leggere le prenotazioni di un
     altro utente"). Se non si riesce a renderla verificabile, scende a principio.
- **Output:** `intento.md` (formato in §7.1).
- **Costo:** una sessione con l'elefante; si rifà solo quando il founder lo chiede o cambia lo scopo.
- **Qualità:** al massimo 10 regole ferree; ognuna ha almeno un'idea di test; la marcatura copre tutte le tabelle e
  function che toccano pagamenti.

### 5.2 Elefante e manoscritto (Fase 1)
- **Scopo:** descrivere cosa fa davvero il codice, una funzionalità alla volta.
- **Input:** intento, repo filtrato dallo script dei segreti, eventuale grafo.
- **Procedura:**
  1. Individua l'elenco delle funzionalità (proposta da confermare con il founder la prima volta) e le scrive in
     `grafo.json`.
  2. Per ogni funzionalità richiesta scrive `funzionalita/<nome>.md` (formato in §7.2): scopo, punti di ingresso, flusso
     passo per passo, dati letti e scritti, stati e transizioni, chiamate esterne, casi gestiti, chiamanti, decisioni e
     promesse trovate in disegni e commenti.
  3. Ogni frase che afferma qualcosa sul codice porta un'ancora `percorso:riga` (o `percorso:riga-riga`) e il simbolo
     citato tra backtick.
  4. Descrive ciò che il codice fa, non ciò che dovrebbe fare. Ciò che dovrebbe fare sta nell'intento.
- **Output:** il manoscritto della funzionalità.
- **Qualità:** nessuna frase sul codice senza ancora; nessun giudizio ("è sbagliato", "andrebbe") nel manoscritto.

### 5.3 Verifica dei fatti — M3 base (Fase 1)
- **Scopo:** il manoscritto non deve mentire. Nella Fase 0 la famiglia di errori più frequente era proprio "il disegno
  descrive male il codice esistente" (106 bug veri).
- **Procedura:**
  1. Script `verifica-ancore` (deterministico): per ogni ancora controlla che il file esista, che le righe esistano e che
     il simbolo citato compaia in quelle righe (con una tolleranza di qualche riga, proposta ±3). Esito per frase:
     `ancora-ok`, `ancora-spostata` (simbolo trovato poco lontano: si corregge la riga), `ancora-rotta`.
  2. Un modello piccolo verifica, solo per le frasi con `ancora-ok`, se la frase descrive correttamente quelle righe.
     Esito: `vera`, `falsa`, `non verificabile`.
  3. Le frasi `falsa` o `ancora-rotta` tornano all'elefante, che le corregge. Si ripete al massimo 2 volte; poi restano
     marcate `non verificato`.
- **Output:** il manoscritto con una marcatura per frase e un riepilogo in testa al file (frasi totali, vere, corrette,
  non verificate).
- **Qualità:** almeno il 95% delle ancore `ancora-ok` dopo la correzione (proposta).
- **Fase 3 (M3 completo):** il goldfish legge solo il manoscritto e prevede cosa farà il codice in scenari concreti; un
  altro agente verifica sul codice. Dove previsione e realtà divergono c'è un comportamento non dichiarato.

### 5.4 Goldfish e lenti (Fase 1)
- **Scopo:** trovare i buchi con occhi che non sanno cosa l'autore intendeva.
- **Input per ogni goldfish:** le regole ferree e i principi pertinenti; la marcatura; il manoscritto della funzionalità; i
  file citati dalle ancore (solo le parti citate più un margine); la definizione della sua lente. Mai la conversazione
  dell'elefante.
- **Procedura:** due passate (§9). Ogni rilievo segue lo schema in §6.3.
- **Qualità:** nessun rilievo senza ancora; nessun rilievo di forma; ogni rilievo che dipende dal mondo esterno è
  formulato come "da misurare" con la misura proposta.

### 5.5 Filtri (Fase 1, senza M4)
Tutti deterministici:
1. **Impronta** (§8.3) e **deduplica**: rilievi con la stessa impronta diventano un buco solo, con l'elenco delle lenti che
   lo hanno trovato.
2. **Gravità da marcatura** (§8.6): il livello lo decide ciò che il codice tocca; l'LLM può alzarlo di un solo livello
   con una motivazione scritta.
3. **Zona grigia**: i rilievi senza conseguenza concreta per l'utente finale vanno in `zona-grigia.md`, non tra i buchi.
4. **Confronto con il backlog** (§8.5): `tracciato`, `in-lotto` (presente in un ramo non rilasciato), `nuovo`. Si mostrano
   solo i nuovi; i noti compaiono in fondo con il riferimento alla loro voce.

### 5.6 M5 — Prova con mutation testing (Fase 1)
- **Parallelo:** il sistema ACH di Meta genera guasti specifici per un tema e i test che li intercettano.
- **Scopo:** dimostrare che un buco esiste e, dopo la correzione, che è chiuso.
- **Procedura per ogni buco nuovo di gravità alta o media:**
  1. Scrive un test nel framework del repo, in `tests/manoscritto/<impronta>.test.<ext>`, che descrive il comportamento
     atteso (dall'intento o confermato dal founder).
  2. Lo esegue sul codice di oggi. Deve fallire. Se passa, il buco probabilmente non esiste: il rilievo scende a
     `non confermato` e la lente prende un punto negativo.
  3. Simula solo ai confini (database, pagamenti, email): niente avvio completo dell'app.
  4. Se il test non si può eseguire (ambiente mancante), resta come prova media. Se il buco dipende da un servizio esterno
     o da righe vive, stato `da misurare` con la misura scritta (es. "sonda Stripe in test mode: crea un rimborso su un
     account Connect revocato e leggi l'esito").
  5. Dopo la correzione dell'utente, lo stesso test deve passare: solo allora il buco è `chiuso`.
- **Uso secondario (Fase 3):** inserire in una copia del repo bug noti (proposta: 10) e misurare quanti ne trovano i
  goldfish. È il voto di affidabilità della review.
- **Qualità:** un test che passa anche senza la correzione non è una prova. Verificalo togliendo la correzione o con un
  mutante.

### 5.7 M4 — Immunità (Fase 2)
- **Parallelo:** sistema immunitario adattivo: selezione negativa, selezione clonale, memoria.
- **Procedura:**
  - Ogni lente ha un punteggio: buchi confermati, falsi positivi, non confermati.
  - **Selezione negativa:** i rilievi che il founder segna "non è un bug" su codice confermato sano abbassano il punteggio
    della lente e diventano voci di anti-skill della lente stessa ("non segnalare X, perché Y").
  - **Selezione clonale:** una lente che trova bug veri in una sotto-famiglia genera una variante specializzata (es. da
    "pagamenti" a "rimborsi parziali con coupon").
  - **Memoria:** ogni bug confermato diventa un anticorpo in `immunita/anticorpi.md` (pattern + esempio + prova).
  - Il silenzio del founder non allena nulla. "Rischio accettato" conta come vero per il punteggio, ma il buco non viene
    riproposto finché i file non cambiano.
- **Output:** `immunita/lenti.json`, `immunita/anticorpi.md`.

### 5.8 M6 — Skill duali (Fase 2)
- **Parallelo:** filosofia della negazione. Spinoza e Hegel: ogni determinazione è negazione (una skill è definita anche
  da dove smette di valere). Popper: si impara dalla smentita. Hegel: la negazione determinata produce una sintesi
  migliore, non solo una cancellazione.
- **Procedura:**
  - Fonti delle voci: bug confermati, falsi positivi scartati, mutanti sfuggiti, errori di predizione, proposte rifiutate
    dal founder con il motivo.
  - Ogni voce di anti-skill è scritta in coppia: caso, scelta peggiore, perché è sbagliata, scelta migliore, prova.
  - Le anti-skill vanno ai goldfish (chi controlla); le skill all'elefante e a chi scrive codice (si possono collegare al
    `CLAUDE.md` del repo utente).
  - **Sintesi periodica:** quando l'anti-skill di una famiglia supera una soglia (proposta: 20 voci), un passaggio la
    assorbe nella skill e la riscrive più corta.
  - **Oblio:** una voce che non scatta per 5 scansioni va in archivio.
  - **Livelli:** repo (automatico), famiglia (conferme da almeno 3 repo diversi), globale (solo dopo revisione umana).
- **Output:** `skill/<famiglia>/SKILL.md`, `ANTISKILL.md`, `coppie.jsonl`.

### 5.9 M2 — Attivazione (Fase 3)
- **Parallelo:** attivazione diffusa (Collins e Loftus; SYNAPSE).
- **Procedura:** il piano (es. "aggiungo i rimborsi parziali") accende i nodi del grafo; l'energia si propaga lungo i
  collegamenti (codice, entità condivise, file modificati insieme in git) e decade a ogni passo. Livello 0: regole ferree,
  sempre. Livello 1: nodi diretti, caricati per intero. Livello 2: vicini, caricati come riassunto. Livello 3: frammenti,
  una riga e un riferimento.
- **Inibizione laterale:** i nodi collegati a tutto (utente, database) vengono smorzati, altrimenti accendono l'intero
  repo.
- **I livelli profondi si comprimono, non si tagliano.** Un goldfish "periferia" legge ciò che M2 ha scartato, solo sulle
  funzionalità di gravità alta.

### 5.10 M1 — Omologia (Fase 4)
- **Parallelo:** annotazione funzionale per domini conservati (Pfam, InterPro).
- **Procedura:** una libreria di famiglie di funzionalità, costruita da molti repo open source (solo domini astratti, mai
  codice); ogni famiglia ha i suoi domini conservati. M1 allinea la funzionalità alla sua famiglia e segnala i domini
  mancanti come buchi probabili, da passare ai goldfish.
- **Ordine:** M1 lavora su un indice compresso (una riga per funzionalità) prima che M2 riduca il contesto.

### 5.11 Confronto con il backlog (Fase 1)
- **Scopo:** non riproporre ciò che il founder sa già. Nella Fase 0, 35 dei 64 bug aperti erano già annotati.
- **Procedura:** script `backlog-match` (§8.5), più un modello piccolo solo per i casi ambigui.
