---
id: verifica-test
nome: Verifica e test
versione: 1
origine: lenti-iniziali.md della Fase 0 (applicazione reale di produzione), resa generica il 18/11/2026
sezioni: Casi gestiti, Stati e transizioni
test: sì
gravita_tipica: media
prova_tipica: mutante
tipi_difetto: test-che-non-fallisce
---

# Lente 4 — Verifica e test

**Domanda chiave.** Questo test diventa rosso se tolgo il comportamento che dice di coprire? Con quale modifica?

**Cosa cercare.** Per ogni caso che il codice gestisce e per ogni regola dell'app: c'è un test che lo copre, e quel
test può fallire? Guarda l'elenco dei test esistenti: un test il cui titolo promette un caso ma che non può
distinguere il codice giusto da quello rotto; un finto servizio che risponde sempre bene e non sa riprodurre errori,
stati o campi reali; una regola dell'app o un ramo che tocca soldi senza nessun test con quel nome.

**Esempio vero.** Il test di una funzione che decide se i crediti bastano a pagare non poteva fallire: passava un
valore che la funzione non leggeva. Con il coupon il credito regalato non doveva pagare nulla, e nessun test lo
avrebbe notato. Altro caso: un test end-to-end già verde prima della correzione che doveva dimostrare.

**Falso positivo da non segnalare.** Pretendere a tavolino l'elenco di tutti i test che cambieranno: se ne
prevedevano 13, alla prova ne sono diventati rossi 2. **Alternativa corretta:** chiedi il controllo che misura
(lanciare i test con la modifica e leggere i rossi) come `misura`, invece di affermare quali falliranno.
