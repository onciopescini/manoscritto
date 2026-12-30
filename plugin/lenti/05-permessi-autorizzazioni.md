---
id: permessi-autorizzazioni
nome: Permessi e autorizzazioni
versione: 1
origine: lenti-iniziali.md della Fase 0 (applicazione reale di produzione), resa generica il 18/11/2026
sezioni: Punti di ingresso, Flusso, Dati letti e scritti
gravita_tipica: alta
prova_tipica: test con chiavi diverse
tipi_difetto: accesso-eccessivo, controllo-solo-client, input-non-validato, dato-personale-esposto
---

# Lente 5 — Permessi e autorizzazioni

**Domanda chiave.** Chi, con quale chiave e con quali argomenti, può chiamare questo, e il controllo sta nel server o
solo a schermo?

**Cosa cercare.** Per ogni punto di ingresso, funzione del database o tabella: chi la può chiamare e con quale
identità (nessuna, utente collegato, amministratore, chiave del server), con quali argomenti, e dove sta il controllo:
regole di accesso del database, permessi, verifica del token, involucro del server. Segnala i controlli fatti solo
nell'interfaccia, i punti raggiungibili con la sola chiave pubblica, e gli argomenti che il chiamante non dovrebbe
poter scegliere (un importo, l'identificativo di un altro utente, un ruolo).

**Esempio vero.** In una coda di approvazione dei rimborsi, un campo modificabile dal chiamante permetteva di
approvare 500 € su una richiesta aperta per 51 €. Altri casi: funzioni che verificano il token ma accettano anche la
sola chiave pubblica; una funzione di revoca eseguibile da qualunque utente collegato.

**Falso positivo da non segnalare.** "Questa funzione è chiamabile senza login": in realtà è servita solo con la
chiave del server e il suo lancio programmato è spento. **Alternativa corretta:** prima di affermare un'esposizione
cita la riga di configurazione, di permesso o di codice che la prova; se non la vedi nel pacchetto, scrivi il rilievo
come `misura`, con la chiamata fatta con la chiave del chiamante che lo proverebbe.
