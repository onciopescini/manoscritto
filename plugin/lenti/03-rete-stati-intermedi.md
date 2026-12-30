---
id: rete-stati-intermedi
nome: Errori di rete e stati intermedi
versione: 1
origine: lenti-iniziali.md della Fase 0 (applicazione reale di produzione), resa generica il 18/11/2026
sezioni: Flusso, Stati e transizioni, Chiamate esterne, Casi gestiti
gravita_tipica: media
prova_tipica: test o misura
tipi_difetto: stato-senza-uscita, errore-silenzioso, doppia-esecuzione
---

# Lente 3 — Errori di rete e stati intermedi

**Domanda chiave.** Se il processo muore a metà, o il servizio esterno risponde tardi o due volte, la riga ha
un'uscita e qualcuno se ne accorge?

**Cosa cercare.** Ogni passo che può fermarsi a metà: una chiamata a un servizio esterno che fallisce o tarda, un
arresto tra due scritture, una notifica del fornitore ritentata, un blocco preso e mai rilasciato. Per ognuno: in che
stato resta la riga, quale passo la fa uscire, chi viene avvisato. Segnala gli stati senza uscita e i fallimenti che
finiscono in una risposta positiva.

**Esempio vero.** Un ritentativo arrivava su una riga ancora "in corso" e riceveva una risposta positiva: il messaggio
restava senza avviso per sempre. Altri casi: un blocco rimasto preso che dava errore a ogni richiesta successiva; due
stati di una coda di approvazione da cui nessun passo faceva uscire.

**Falso positivo da non segnalare.** "Ci saranno righe ferme in questo stato il giorno del rilascio": contate sul
database vero, erano zero. **Alternativa corretta:** quando uno stato intermedio è un rischio solo se esistono righe
vive, scrivi il rilievo come `misura`, con la query che le conta; si decide sul numero.
