# Glossario

> Estratto da `docs/master-prompt-v2.md` (§2), versione del 17/11/2026. I rimandi "§N" indicano le
> sezioni del master prompt: l'indice in `CLAUDE.md` dice in quale file di `docs/` si trova ognuna.

## 2. Glossario

| Termine | Significato |
|---|---|
| Funzionalità | Un'unità di comportamento che l'utente finale riconosce (prenotazione, rimborso, login). Può toccare molti file. |
| Manoscritto | L'insieme dei file `funzionalita/<nome>.md`: cosa fa davvero il codice, frase per frase, con file:riga. |
| Ancora | Il riferimento file:riga (più il simbolo citato) che lega una frase del manoscritto al codice. |
| Intento | `intento.md`: scopo dell'app, regole ferree, principi, marcatura soldi/dati/accessi, percorso del backlog. |
| Regola ferrea | Una regola che non deve mai essere violata e che si può verificare con un test. Al massimo 10. Livello 0 del contesto. |
| Principio | Una regola importante ma non verificabile con un test. Livello 1. |
| Rilievo | Una segnalazione grezza di un goldfish. Può essere vero o falso. |
| Buco | Un rilievo che ha superato i filtri: contraddice intento, regola ferrea o dominio conservato, e ha una prova. |
| Lente | La specializzazione di un goldfish (es. "pagamenti e rimborsi"), scritta in formato duale. |
| Elefante | L'agente con il contesto completo: legge il repo, intervista il founder, scrive il manoscritto. |
| Goldfish | Revisore a contesto vuoto: riceve solo ciò che gli viene passato esplicitamente. |
| Passata | Un giro di revisione. La v1 ne ha due: triage (economica) e profonda (costosa). |
| Prova | Ciò che dimostra un buco: test eseguito che fallisce (forte), test scritto non eseguibile (media), ragionamento (debole). |
| Misura | Un'azione che decide un rilievo dipendente dal mondo esterno (una sonda in test mode, una query di conteggio). |
| Impronta | Hash stabile che identifica un buco tra scansioni e lenti diverse. |
| Backlog | Le liste di lavoro che il founder ha già (per applicazione analizzata: `STATO_CORRENTE.md`, `DORMIENTI.md`). |
| Zona grigia | Casi non gestiti senza conseguenze concrete: si archiviano, non si mostrano tra i buchi. |
| Canale forma | Rilievi su stile, perimetro, chiarezza. Le lenti di prodotto non li generano. |
| Anticorpo | Un pattern di bug confermato, riusabile per riconoscere lo stesso errore altrove. |
| Skill / anti-skill | Casi migliori / casi peggiori di una famiglia, sempre in coppia con l'alternativa giusta. |
| Famiglia | Un tipo di funzionalità comune a molte app (prenotazione, checkout, abbonamento, autenticazione). |
| Dominio conservato | Un caso che quasi tutte le funzionalità di una famiglia gestiscono (es. per la prenotazione: doppia prenotazione). |
| Scansione | Un'esecuzione completa su una o più funzionalità, con il suo registro in `scansioni/`. |
