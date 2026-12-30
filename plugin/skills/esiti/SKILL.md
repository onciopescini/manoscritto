---
name: esiti
description: >-
  Legge le risposte del founder in .manoscritto/domande.md e aggiorna gli stati dei buchi: confermato, rischio
  accettato, non confermato. Riporta la precisione misurata finora.
disable-model-invocation: true
---

# /manoscritto:esiti

Il founder risponde in `.manoscritto/domande.md` scrivendo una lettera dopo `Risposta:` in ogni domanda:
A) è un bug, lo correggo · B) è un bug, accetto il rischio · C) non è un bug, perché … · D) altro.
Può anche correggere il comportamento atteso scrivendo dopo `invece:`.

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/esiti.mjs" --repo . --prova
```

Mostra cosa cambierebbe, senza scrivere. Riferiscilo al founder; se è d'accordo, rilancia senza `--prova`.
Lo script aggiorna `buchi.json` e rigenera `buchi.md` e `domande.md`.

Regole:

- Una domanda senza risposta non cambia nulla: non interpretare il silenzio.
- La risposta C vuole il perché. Se manca, lo script la salta: chiedilo al founder, non inventarlo.
- La risposta D non cambia lo stato: leggi la nota e chiedi al founder cosa intende.
- Non cambiare tu le risposte e non rispondere al posto del founder.

Chiudi con tre righe: quante risposte applicate, la precisione finora (bug veri su risposte date), e per i buchi
confermati il prossimo passo: il prompt di correzione in `buchi.md`, poi `/manoscritto:verifica <impronta>`.
