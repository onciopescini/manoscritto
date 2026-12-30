---
name: verifica
description: >-
  Riesegue il test di un buco dopo la correzione. Se passa, il buco è chiuso; se un buco chiuso torna a fallire, è
  riaperto.
disable-model-invocation: true
argument-hint: "<impronta>"
---

# /manoscritto:verifica

Impronta ricevuta: `$ARGUMENTS`

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/prova.mjs" esegui <impronta> --repo .
```

Lo script esegue il solo file `tests/manoscritto/<impronta>.test.<ext>`, senza rete, e aggiorna il registro:

- buco `confermato` e test che passa → `chiuso`;
- buco `chiuso` e test che fallisce → `riaperto`;
- buco `aperto` e test che passa → `non-confermato` (il test che doveva dimostrarlo non lo dimostra).

Non modificare il test per farlo passare e non correggere tu il codice: questo comando misura soltanto.
Riferisci in due righe l'esito e il nuovo stato. Se il test non è eseguibile, riporta le ultime righe dell'errore.
