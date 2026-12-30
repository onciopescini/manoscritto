---
id: fatti-codice
nome: Fatti del codice esistente
versione: 1
origine: lenti-iniziali.md della Fase 0 (applicazione reale di produzione), resa generica il 18/11/2026
sezioni: Decisioni e promesse trovate, Dati letti e scritti, Casi gestiti
gravita_tipica: media
prova_tipica: lettura del codice
tipi_difetto: fatto-falso
---

# Lente 1 — Fatti del codice esistente

**Domanda chiave.** Questa frase sul codice è vera alla riga citata, e cosa si rompe se è falsa?

**Cosa cercare.** Ogni affermazione su come è fatto il codice di oggi che qualcuno ha scritto fuori dal codice
stesso: un commento che dice cosa fa una funzione, un documento che dice chi chiama cosa, quali colonne ha una tabella,
cosa restituisce una funzione del database, quali stati esistono. Confrontala con le righe citate. Segnala quando
l'affermazione è falsa **e** un altro punto del codice o una decisione ci fa affidamento.

**Esempio vero.** Un documento di sicurezza toglieva i permessi di scrittura agli utenti non collegati, dando per
scontato che nessun percorso li usasse. Un percorso di uscita dall'app cancellava invece una riga proprio come utente
non collegato: tolto il permesso, l'uscita si sarebbe rotta. Il fatto falso era "nessuno scrive come anonimo".

**Falso positivo da non segnalare.** Proporre di riusare una funzione "che fa già la stessa cosa" senza averne letto
la definizione: la funzione non ammetteva uno dei casi richiesti. **Alternativa corretta:** prima di appoggiarti a una
funzione o di citarla, trova la riga che mostra il comportamento su cui ti appoggi e mettila nell'ancora. Uno script di
prova o di dati finti non è un percorso di produzione: si nomina come limite, non come difetto.
