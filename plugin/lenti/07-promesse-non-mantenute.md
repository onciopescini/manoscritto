---
id: promesse-non-mantenute
nome: Promesse non mantenute
versione: 1
origine: master prompt v2, §6.2 (lente nata dalla Fase 0), resa generica il 18/11/2026
sezioni: Decisioni e promesse trovate
gravita_tipica: dipende da cosa tocca
prova_tipica: lettura + backlog
tipi_difetto: promessa-non-costruita
---

# Lente 7 — Promesse non mantenute

**Domanda chiave.** Questa decisione è stata costruita? Se no, chi se ne ricorda?

**Cosa cercare.** Decisioni del founder e promesse scritte nei documenti e nei commenti del codice: formule come "si
dichiara", "until …", "fuori da questo rilascio", "in un terzo passo", "lo faremo", un TODO legato a una decisione,
colonne o funzioni citate come "da togliere". Per ognuna: esiste nel codice? Segnala le promesse che il codice non
mantiene, dicendo cosa resta possibile oggi per effetto di quella mancanza. Se una voce di backlog la porta già, lo
deciderà un passo successivo: tu segnala comunque.

**Esempio vero.** Una decisione prevedeva un terzo passo per togliere quattro colonne di moderazione dalla lettura
degli utenti registrati. Nel codice c'erano solo commenti "fino al passo successivo", nessuna modifica allo schema:
le note di moderazione restavano leggibili con un account gratuito.

**Falso positivo da non segnalare.** Una promessa che il documento stesso rimanda in modo esplicito a un innesco
futuro ("alla prima revoca vera"). **Alternativa corretta:** se la fonte dichiara l'innesco e l'innesco non è ancora
avvenuto, non è una promessa mancata: non segnalare, oppure segnala con confidenza bassa citando la riga dell'innesco.
