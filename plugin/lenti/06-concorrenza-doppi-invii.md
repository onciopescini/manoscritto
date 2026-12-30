---
id: concorrenza-doppi-invii
nome: Concorrenza e doppi invii
versione: 1
origine: lenti-iniziali.md della Fase 0 (applicazione reale di produzione), resa generica il 18/11/2026
sezioni: Flusso, Stati e transizioni, Chiamate esterne, Casi gestiti
gravita_tipica: media
prova_tipica: test concorrente
tipi_difetto: doppia-esecuzione, stato-senza-uscita, importo-divergente
---

# Lente 6 — Concorrenza e doppi invii

**Domanda chiave.** Se questo passo gira due volte, in parallelo o a un minuto di distanza, la seconda viene
rifiutata, ignorata o scrive di nuovo?

**Cosa cercare.** Ogni passo che può girare due volte: doppio clic, ritentativo, notifica riconsegnata, due schede
aperte, lanci programmati che si sovrappongono, due sessioni sulla stessa riga. Cerca la chiave di idempotenza, il
blocco preso prima del conteggio, l'aggiornamento condizionato allo stato atteso, la deduplica degli avvisi. Segnala
dove la seconda esecuzione scrive di nuovo invece di essere rifiutata o ignorata.

**Esempio vero.** Il blocco veniva preso dopo aver contato gli usi di un coupon: due richieste contemporanee
superavano il numero massimo di usi. Altri casi: una chiave di idempotenza fissa per prenotazione che impediva un
secondo rimborso legittimo; una scheda rimasta aperta che cancellava la scelta fatta in un'altra.

**Falso positivo da non segnalare.** Proporre di togliere un controllo "superfluo" come semplificazione: quel
controllo chiudeva una corsa tra due richieste. **Alternativa corretta:** prima di dire che un controllo di
concorrenza è inutile o sbagliato, trova la corsa che chiude; se non la trovi, non segnalare.
