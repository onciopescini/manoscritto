---
id: strade-parallele
nome: Strade parallele
versione: 1
origine: nata il 18/11/2026 dalla misura di richiamo su un'applicazione reale di produzione (i controlli presenti su una strada e assenti sulla gemella erano quasi tutti sfuggiti alle altre lenti)
sezioni: Punti di ingresso, Controlli in ingresso, Flusso
confronto: sì
agente: goldfish-grande
rilievi_massimi: 20
gravita_tipica: alta
prova_tipica: test sulle due strade
tipi_difetto: controllo-asimmetrico
---

# Lente 8 — Strade parallele

**Domanda chiave.** Due strade che fanno la stessa cosa applicano gli stessi controlli? Cosa ottiene chi prende la
strada che ne ha di meno?

**Cosa cercare.** Trova i punti di ingresso che arrivano allo stesso effetto: annullare, rimborsare, pagare, approvare,
cambiare uno stato. Per ogni gruppo metti i controlli fianco a fianco: chi può chiamare; da quali stati si può partire;
limiti di importo; finestre di tempo; soglie oltre le quali serve un'approvazione; contestazioni o rimborsi già aperti;
somme già versate a un'altra parte; chiave contro i doppi invii. Segnala ogni controllo che una strada applica e la
strada gemella no, quando quella assenza permette a qualcuno di ottenere ciò che l'altra strada gli rifiuterebbe.
Conta anche la strada "diretta": la stessa function chiamata senza passare dall'interfaccia, se il controllo sta solo
nella pagina.

**Esempio vero.** La cancellazione fatta dall'app rifiutava una prenotazione con il soggiorno già iniziato. Una
seconda function che annulla anch'essa le prenotazioni, usata da un altro percorso, non aveva quel rifiuto: da lì un
soggiorno in corso veniva annullato. Altro caso: il rimborso deciso dall'amministratore aspettava un'approvazione
sopra una soglia, quello chiesto dal venditore partiva subito per qualunque importo.

**Falso positivo da non segnalare.** "La strada B non controlla il ruolo come la strada A": la strada B è raggiungibile
solo con la chiave del server, e quel vincolo è il suo controllo. Oppure: l'assenza è dichiarata come voluta nel
codice o in un test che la asserisce. **Alternativa corretta:** cita la riga che mostra chi può arrivare alla strada
più debole; se il materiale non lo dice, scrivi il rilievo come `misura`, con la chiamata che lo deciderebbe. Qui hai
solo i passi che controllano, rifiutano o limitano: se un controllo non compare, guarda le righe di codice prima di
dire che manca, e se non bastano dillo.

Nelle ancore metti entrambe le strade: la riga dove il controllo c'è e la riga della strada dove dovrebbe esserci.
