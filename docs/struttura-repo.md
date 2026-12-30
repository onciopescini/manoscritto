# Struttura del repo e comandi

> Estratto da `docs/master-prompt-v2.md` (§15), versione del 17/11/2026. I rimandi "§N" indicano le
> sezioni del master prompt: l'indice in `CLAUDE.md` dice in quale file di `docs/` si trova ognuna.

## 15. Struttura proposta del repo di Manoscritto

Da adattare al formato ufficiale dei plugin, che verifichi a T0.

```
manoscritto/
  CLAUDE.md
  README.md
  docs/            architettura, decisioni, fasi, fase0-risultati, specifiche, valutazione, registro
  plugin/          manifest del plugin, comandi, agenti (elefante, goldfish per lente, verificatore, generatore test)
  prompts/         i prompt di ruolo, versionati
  lenti/           le 7 lenti in formato duale + tipi-difetto.md
  scripts/         gli script deterministici (§8) e i loro test
  adattatore/      l'interfaccia verso l'EGM o verso i subagenti
  eval/            banco di prova: confronto con errori-egm, banco storico, bug inseriti, risultati
  templates/       i modelli dei file di .manoscritto/ (§7)
```

**Comandi previsti** (nomi da adattare al formato):
- `/manoscritto:intento` — intervista e `intento.md`
- `/manoscritto:mappa` — elenco delle funzionalità e `grafo.json`
- `/manoscritto:scrivi <funzionalità>` — manoscritto + verifica dei fatti
- `/manoscritto:scansiona <funzionalità>` — lenti, filtri, prove, report
- `/manoscritto:esiti` — legge le risposte del founder in `domande.md` e aggiorna gli stati
- `/manoscritto:verifica <impronta>` — riesegue il test di un buco dopo la correzione
- `/manoscritto:stato` — riepilogo di buchi per stato e gravità
