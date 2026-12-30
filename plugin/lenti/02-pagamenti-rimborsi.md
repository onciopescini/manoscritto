---
id: pagamenti-rimborsi
nome: Pagamenti e rimborsi
versione: 1
origine: lenti-iniziali.md della Fase 0 (applicazione reale di produzione), resa generica il 18/11/2026
sezioni: Flusso, Dati letti e scritti, Chiamate esterne, Casi gestiti
gravita_tipica: alta
prova_tipica: test
tipi_difetto: importo-divergente, doppia-esecuzione, input-non-validato, errore-silenzioso
---

# Lente 2 — Pagamenti e rimborsi

**Domanda chiave.** Per ogni euro che entra o esce: chi lo scrive, chi lo rilegge, e coincide al centesimo su ogni
ramo?

**Cosa cercare.** Ogni importo che viene calcolato, scritto o riletto. Chi è la fonte di verità? Lo stesso numero è
calcolato in due posti? Torna al centesimo su tutti i rami: rimborso parziale, crediti, coupon, sconto del venditore,
valuta, imposte fisse, carrello, pagamento di gruppo? Segnala ogni ramo in cui due numeri che dovrebbero coincidere
divergono, e ogni ramo in cui un rimborso o un pagamento al venditore può partire due volte o per l'importo sbagliato.

**Esempio vero.** Con un coupon, il passo che registra il pagamento ricalcolava la commissione della piattaforma
dall'importo pieno: la riga diceva 12,20 € dove il fornitore dei pagamenti aveva trattenuto 6,10 €, e la fattura
sarebbe dipesa dal metodo di pagamento. Altro caso della stessa famiglia: un "ritenta" che stornava il venditore due
volte; una catena di rimborsi parziali che arrivava a 120 su 100.

**Falso positivo da non segnalare.** "Lo storno da un account del venditore revocato fallirà": una prova nell'ambiente
di test del fornitore ha mostrato che riesce. **Alternativa corretta:** quando il rilievo dipende da come risponde il
fornitore dei pagamenti, scrivilo come `misura`, con la prova in ambiente di test che lo deciderebbe, non come difetto.
