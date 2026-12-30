# Tipi di difetto

Versione 2 · 18/11/2026 · vocabolario chiuso (master prompt v2, §6.3)
Dalla versione 1: aggiunto `controllo-asimmetrico`, con la lente 8.

Ogni rilievo dichiara uno di questi tipi, scritto esattamente così. Il tipo entra nell'impronta del buco, quindi due
revisori che vedono lo stesso difetto devono arrivare allo stesso tipo. Un rilievo che non rientra in nessun tipo non è
un difetto di comportamento: non si segnala. Per aggiungere un tipo si alza la versione di questo file.

| Tipo | Quando si usa |
|---|---|
| `importo-divergente` | Due numeri che dovrebbero coincidere non coincidono, o un importo è calcolato sulla base sbagliata. |
| `doppia-esecuzione` | Un passo che gira due volte produce due effetti (due rimborsi, due bonifici, due righe, due avvisi). |
| `stato-senza-uscita` | Una riga può restare in uno stato da cui nessun passo la fa uscire, o da cui esce solo a mano. |
| `errore-silenzioso` | Un fallimento non arriva a nessuno: risposta positiva che nasconde un no, errore ignorato, nessun allarme. |
| `controllo-solo-client` | Il controllo esiste solo nell'interfaccia; il server accetta la stessa richiesta fatta direttamente. |
| `accesso-eccessivo` | Qualcuno può leggere, scrivere o chiamare ciò che il suo ruolo non dovrebbe permettere. |
| `dato-personale-esposto` | Un dato personale finisce dove non deve: risposta, log, email, tabella leggibile da altri. |
| `test-che-non-fallisce` | Un test o un controllo resterebbe verde anche se il comportamento che dice di coprire fosse rotto. |
| `fatto-falso` | Un documento, un commento o un nome afferma sul codice una cosa non vera, e qualcosa ci fa affidamento. |
| `promessa-non-costruita` | Una decisione o promessa scritta non esiste nel codice. |
| `data-fuso-orario` | Un calcolo su date, orari, scadenze o fusi dà il risultato sbagliato in un caso concreto. |
| `input-non-validato` | Un valore scelto dal chiamante viene usato senza controllo e cambia un esito che non dovrebbe poter cambiare. |
| `controllo-asimmetrico` | Un controllo che una strada applica manca su un'altra strada che arriva allo stesso effetto. |
