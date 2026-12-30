# <Nome funzionalità>
Famiglia: <prenotazione | checkout | …> · marcatura: <soldi/dati/accessi> · scritta: <data> · commit: <hash>
Verifica fatti: <n> frasi · <n> vere · <n> corrette · <n> non verificate

## Scopo
<due o tre righe in prosa>

## Punti di ingresso
- `percorso:riga` `simbolo` — <chi lo chiama, con quale controllo di identità>

## Controlli in ingresso
### <punto di ingresso>
- <controllo>: presente — <cosa rifiuta o limita, con il valore> — `percorso:riga` `simbolo`
- <controllo>: assente — <cosa è stato cercato e dove> — `percorso:riga-riga` `simbolo`

## Flusso
### <punto di ingresso>
1. <passo> — `percorso:riga` `simbolo`

## Dati letti e scritti
- <tabella>: <chi legge, chi scrive, quali campi> — `percorso:riga` `simbolo`

## Stati e transizioni
- <da> → <a>: <quando> — `percorso:riga` `simbolo`

## Chiamate esterne
- <servizio e chiamata>: <argomenti, chiave di idempotenza, cosa succede se fallisce> — `percorso:riga` `simbolo`

## Casi gestiti
- <caso limite> — `percorso:riga` `simbolo`

## Decisioni e promesse trovate
- "<promessa>" — fonte: `percorso:riga` — nel codice: sì/no
