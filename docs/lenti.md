# Lenti

> Estratto da `docs/master-prompt-v2.md` (§6), versione del 17/11/2026. I rimandi "§N" indicano le
> sezioni del master prompt: l'indice in `CLAUDE.md` dice in quale file di `docs/` si trova ognuna.
> Le lenti complete, in formato duale, andranno in `lenti/` al traguardo T3.

## 6. Le lenti

### 6.1 Le 7 lenti della v1

Le lenti 1-6 sono già scritte, con esempi veri e falsi positivi presi da applicazione analizzata, in
`<percorso-repo>/.manoscritto/fase0\lenti-iniziali.md`. Copiale in `lenti/` nel repo di Manoscritto, rendendo gli esempi
generici (senza dettagli che identificano applicazione analizzata) e tenendo un riferimento all'originale.

| # | Lente | Domanda chiave | Gravità tipica | Prova tipica |
|---|---|---|---|---|
| 1 | Fatti del codice esistente | Questa frase sul codice è vera alla riga citata, e cosa si rompe se è falsa? | media | lettura del codice |
| 2 | Pagamenti e rimborsi | Per ogni euro che entra o esce: chi lo scrive, chi lo rilegge, e coincide al centesimo su ogni ramo? | alta | test |
| 3 | Errori di rete e stati intermedi | Se il processo muore a metà o il servizio esterno risponde tardi o due volte, la riga ha un'uscita e qualcuno se ne accorge? | media | test o misura |
| 4 | Verifica e test | Questo test diventa rosso se tolgo la correzione? Con quale mutante? | media | mutante |
| 5 | Permessi e autorizzazioni | Chi, con quale chiave e quali argomenti, può chiamare questo, e il controllo sta nel server o solo a schermo? | alta | test con chiavi diverse |
| 6 | Concorrenza e doppi invii | Se questo passo gira due volte, la seconda viene rifiutata, ignorata o scrive di nuovo? | media | test concorrente |
| 7 | Promesse non mantenute | Questa decisione o promessa scritta esiste nel codice o almeno nel backlog? | dipende da cosa tocca | lettura + backlog |

### 6.2 Lente 7 — Promesse non mantenute (nuova, scritta qui per intero)

- **Cosa cercare.** Decisioni del founder e promesse scritte nei disegni, nei documenti di decisione e nei commenti del
  codice: formule come "si dichiara", "until …", "fuori lotto", "in un terzo passo", "lo faremo", TODO legati a una
  decisione, colonne o funzioni citate come "da togliere". Per ognuna: esiste nel codice? Se no, esiste almeno una voce di
  backlog che la porta? Segnala le promesse senza codice e senza voce.
- **Esempio vero (da applicazione analizzata, E672).** Una decisione del 30/10 prevedeva un terzo passo per togliere quattro colonne di
  moderazione dalla lettura degli utenti registrati. Nel codice esistevano solo commenti "until M2c", nessuna migration e
  nessuna voce di backlog: le note di moderazione restavano leggibili con un account gratuito.
- **Falso positivo da non segnalare.** Una promessa che il disegno stesso rimanda esplicitamente a un innesco futuro
  ("alla prima revoca vera"), già scritta in una riga di backlog dei dormienti. Alternativa corretta: citare la riga di
  backlog e classificare come `tracciato`.
- **Domanda chiave.** "Questa decisione è stata costruita? Se no, chi se ne ricorda?"

### 6.3 Schema di un rilievo (output di ogni goldfish)

```json
{
  "lente": "pagamenti-rimborsi",
  "funzionalita": "rimborso",
  "titolo": "Il rimborso parziale con coupon divide la quota host sull'importo pieno",
  "descrizione": "Una frase su cosa succede e perché è sbagliato rispetto all'intento.",
  "ancore": ["supabase/functions/x/host-card-refund.ts:58-62"],
  "simbolo": "computeHostRefund",
  "tipo_difetto": "importo-divergente",
  "conseguenza": "L'host riceve 46,95 € invece di 49,65 €.",
  "regola_violata": "RF-3 oppure null",
  "gravita_proposta": "alta",
  "motivazione_gravita": "Tocca soldi dell'host (marcatura: tabella payments).",
  "prova_possibile": "test | misura | ragionamento",
  "misura_proposta": "solo se prova_possibile = misura",
  "confidenza": "alta | media | bassa"
}
```

`tipo_difetto` usa un vocabolario chiuso e versionato in `lenti/tipi-difetto.md` (proposta iniziale: importo-divergente,
doppia-esecuzione, stato-senza-uscita, errore-silenzioso, controllo-solo-client, accesso-eccessivo, dato-personale-esposto,
test-che-non-fallisce, fatto-falso, promessa-non-costruita, data-fuso-orario, input-non-validato). Serve all'impronta.
