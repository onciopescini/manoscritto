# Modelli, budget e telemetria

> Estratto da `docs/master-prompt-v2.md` (§9), versione del 17/11/2026. I rimandi "§N" indicano le
> sezioni del master prompt: l'indice in `CLAUDE.md` dice in quale file di `docs/` si trova ognuna.

## 9. Modelli, budget e telemetria

- **Ruoli e modelli** (i nomi esatti li verifichi nella documentazione di Claude Code):
  - modello piccolo: verifica delle frasi, passata di triage, casi ambigui del backlog;
  - modello grande: elefante, passata profonda, generazione dei test;
  - modello di un'altra famiglia (Fase 2, facoltativo): secondo parere solo sui buchi alti contestati.
- **Due passate:**
  1. **Triage:** tutte le lenti, modello piccolo, output breve (titolo, ancora, gravità proposta, confidenza).
  2. **Profonda:** modello grande, solo sui rilievi di gravità alta, o con confidenza alta, o segnalati da almeno 2 lenti.
- **Cache:** intento e manoscritto restano identici tra le chiamate di una scansione, così il loro costo non si ripaga.
  Mettili all'inizio del contesto, sempre nello stesso ordine.
- **Budget:** ogni scansione dichiara un tetto di token prima di partire. Al superamento si ferma, scrive cosa ha fatto e
  chiede se continuare. I numeri si fissano dopo la prima misura su un'applicazione reale di produzione (T5).
- **Una funzionalità alla volta**, mai l'intero repo in un colpo.
- **Telemetria obbligatoria:** token in ingresso e in uscita per passata, per lente, per funzionalità; tempo; numero di
  rilievi; costo stimato.
