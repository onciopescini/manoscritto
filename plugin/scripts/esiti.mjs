#!/usr/bin/env node
// esiti — legge le risposte del founder in domande.md e aggiorna gli stati dei buchi (master §7.4, §8.7). Nessun modello.
//
//   A) è un bug, lo correggo        → confermato
//   B) è un bug, accetto il rischio → rischio-accettato (scade dopo 90 giorni)
//   C) non è un bug, perché: …      → non-confermato (il perché si conserva: servirà alla selezione negativa, Fase 2)
//   D) altro: …                     → lo stato non cambia; la nota resta nel registro
//   nessuna risposta                → non cambia nulla e non allena nulla
//
// Uso: node esiti.mjs --repo <cartella> [--prova]     (--prova mostra cosa farebbe, senza scrivere)

import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leggiRegistro, scriviRegistro, applica } from './stati.mjs';
import { scriviReport } from './report.mjs';

const EVENTI = { A: 'founder-bug', B: 'founder-rischio', C: 'founder-non-bug' };

/** Le risposte scritte in domande.md: [{ impronta, lettera, nota, atteso }]. */
export function leggiRisposte(testo) {
  const risposte = [];
  const blocchi = testo.replace(/\r\n/g, '\n').split(/^### /m).slice(1);
  for (const blocco of blocchi) {
    const impronta = /^([0-9a-f]{12})\b/.exec(blocco)?.[1];
    if (!impronta) continue;
    const riga = /^Risposta:[ \t]*(.*)$/m.exec(blocco)?.[1].trim() ?? '';
    const m = /^([A-Da-d])(?:\b|\))[\s).:,-]*(.*)$/.exec(riga);
    if (!m) { if (riga) risposte.push({ impronta, lettera: null, nota: riga, errore: 'la risposta non comincia con A, B, C o D' }); continue; }
    // "Comportamento atteso proposto: … → confermi? sì / no, invece: ___": se il founder scrive altro dopo "invece:", vale quello.
    const invece = /^Comportamento atteso proposto:.*?invece:[ \t]*(.*)$/m.exec(blocco)?.[1].replace(/_+/g, '').trim() ?? '';
    risposte.push({ impronta, lettera: m[1].toUpperCase(), nota: m[2].replace(/_+/g, '').trim(), atteso: invece || null });
  }
  return risposte;
}

/**
 * Applica le risposte al registro. Una risposta già registrata non si riapplica.
 * @returns {{ applicate: Array, saltate: Array, precisione: {bug, non_bug, valore} }}
 */
export function applicaRisposte(registro, risposte, { quando = new Date().toISOString() } = {}) {
  const applicate = [];
  const saltate = [];
  for (const r of risposte) {
    const buco = registro.buchi[r.impronta];
    if (!buco) { saltate.push({ ...r, motivo: 'impronta non trovata nel registro' }); continue; }
    if (r.errore) { saltate.push({ ...r, motivo: r.errore }); continue; }
    if (buco.risposta) { saltate.push({ ...r, motivo: 'già registrata' }); continue; }
    if (r.lettera === 'C' && !r.nota) { saltate.push({ ...r, motivo: 'la risposta C vuole il perché: serve a non riproporre lo stesso errore' }); continue; }
    let nuovo = { ...buco };
    if (EVENTI[r.lettera]) {
      try { nuovo = applica(buco, EVENTI[r.lettera], { quando, nota: r.nota }); } catch (e) { saltate.push({ ...r, motivo: e.message }); continue; }
      if (r.lettera === 'C') nuovo.motivo_esito = `il founder: ${r.nota}`;
    }
    nuovo.risposta = { lettera: r.lettera, nota: r.nota, quando };
    if (r.atteso) nuovo.comportamento_atteso = r.atteso;
    registro.buchi[r.impronta] = nuovo;
    applicate.push({ impronta: r.impronta, lettera: r.lettera, da: buco.stato, a: nuovo.stato });
  }
  return { applicate, saltate, precisione: precisione(registro) };
}

/** Precisione (§13.1): buchi che il founder ha giudicato veri / buchi a cui ha risposto A, B o C. */
export function precisione(registro) {
  const risposti = Object.values(registro.buchi).filter((b) => ['A', 'B', 'C'].includes(b.risposta?.lettera));
  const bug = risposti.filter((b) => b.risposta.lettera !== 'C').length;
  return { bug, non_bug: risposti.length - bug, valore: risposti.length ? Number((bug / risposti.length).toFixed(2)) : null };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const repo = resolve(argv.includes('--repo') ? argv[argv.indexOf('--repo') + 1] : process.cwd());
  const registro = leggiRegistro(repo);
  const risposte = leggiRisposte(readFileSync(join(repo, '.manoscritto', 'domande.md'), 'utf8'));
  const esito = applicaRisposte(registro, risposte);
  for (const a of esito.applicate) console.log(`${a.impronta}  ${a.lettera}  ${a.da} → ${a.a}`);
  for (const s of esito.saltate) console.log(`${s.impronta}  saltata: ${s.motivo}`);
  const p = esito.precisione;
  console.log(`risposte lette: ${risposte.length} · applicate: ${esito.applicate.length} · saltate: ${esito.saltate.length}`);
  console.log(p.valore === null ? 'precisione: nessuna risposta A, B o C finora' : `precisione finora: ${p.bug} bug su ${p.bug + p.non_bug} risposte = ${Math.round(p.valore * 100)}%`);
  if (argv.includes('--prova')) console.log('(prova: niente è stato scritto)');
  else if (esito.applicate.length) { scriviRegistro(repo, registro); scriviReport(repo, registro); console.log('registro, buchi.md e domande.md aggiornati'); }
}
