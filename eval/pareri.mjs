#!/usr/bin/env node
// pareri — confronta i pareri di chi conosce il codice (.manoscritto/pareri.md) con gli esiti della scansione e, quando
// ci sono, con le risposte del founder. Serve a due misure: quanto regge la passata profonda secondo l'autore del
// codice, e quanto il parere dell'autore coincide con la decisione finale del founder.
// Il parere dell'autore NON è la precisione: quella si conta solo sulle risposte del founder (master §13.1).
//
// Uso: node eval/pareri.mjs --repo <cartella> [--json]

import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** I pareri: [{ impronta, fatto, parere: 'A'|'C'|'M'|'?', sicurezza, backlog, decisione }]. */
export function leggiPareri(testo) {
  const pareri = [];
  for (const blocco of testo.replace(/\r\n/g, '\n').split(/^### /m).slice(1)) {
    const impronta = /^([0-9a-f]{12}|R\d+)\b/.exec(blocco)?.[1]; // impronta di un buco, oppure R1, R2… per i rilievi del revisore con contesto
    if (!impronta) continue;
    const campo = (nome) => (new RegExp(`^${nome}:[ \\t]*(.*)$`, 'm').exec(blocco)?.[1] ?? '').trim();
    const fatto = campo('Fatto').toLowerCase();
    const parere = campo('Parere');
    const backlog = campo('Già nel backlog');
    pareri.push({
      impronta,
      fatto: /^vero/.test(fatto) ? 'vero' : /^falso/.test(fatto) ? 'falso' : /^non verificabile/.test(fatto) ? 'non verificabile' : 'in parte',
      parere: /^serve una misura/i.test(parere) ? 'M' : (/^([AC])\b/.exec(parere)?.[1] ?? '?'),
      sicurezza: campo('Sicurezza del parere').toLowerCase().replace(/[^a-z].*$/, ''),
      backlog: /^no\b/i.test(backlog) ? 'no' : /vicino/i.test(backlog) ? 'vicino' : 'sì',
      decisione: !/^nessuna/i.test(campo('Decisione esistente')),
    });
  }
  return pareri;
}

/** Tabelle di confronto. `buchi` è il registro (impronta → buco). */
export function confronta(pareri, buchi) {
  const incrocio = {};
  const accordo = { uguali: 0, diversi: 0, casi: [] };
  for (const p of pareri) {
    const b = buchi[p.impronta];
    const esito = b?.esito_profonda ?? 'non approfondito';
    incrocio[esito] ??= { A: 0, C: 0, M: 0, '?': 0 };
    incrocio[esito][p.parere]++;
    const founder = b?.risposta?.lettera;
    if (founder && ['A', 'B', 'C'].includes(founder) && ['A', 'C'].includes(p.parere)) {
      const uguale = (founder === 'C') === (p.parere === 'C'); // A e B dicono entrambe "è un bug"
      accordo[uguale ? 'uguali' : 'diversi']++;
      if (!uguale) accordo.casi.push({ impronta: p.impronta, autore: p.parere, founder });
    }
  }
  const quota = (r) => (r && r.A + r.C ? Number((r.A / (r.A + r.C)).toFixed(2)) : null);
  const tutti = Object.values(incrocio).reduce((t, r) => ({ A: t.A + r.A, C: t.C + r.C }), { A: 0, C: 0 });
  return {
    incrocio,
    bug_secondo_autore: { tutte_le_domande: quota(tutti), solo_confermati_dalla_profonda: quota(incrocio.confermato), solo_da_misurare: quota(incrocio['da-misurare']) },
    gia_nel_backlog_secondo_autore: pareri.filter((p) => p.backlog === 'sì').map((p) => ({ impronta: p.impronta, per_la_scansione: buchi[p.impronta]?.backlog?.esito ?? '?' })),
    accordo_con_il_founder: accordo,
  };
}

/** Solo i pareri, senza registro: quanti "è un bug", quanti no, quante misure. Serve per i rilievi che non sono nel registro. */
export function riassumi(pareri) {
  const conta = (f) => pareri.filter(f).length;
  const [bug, nonBug, misure] = [conta((p) => p.parere === 'A'), conta((p) => p.parere === 'C'), conta((p) => p.parere === 'M')];
  return { pareri: pareri.length, bug, non_bug: nonBug, misure, quota_bug: bug + nonBug ? Number((bug / (bug + nonBug)).toFixed(2)) : null,
    fatto: Object.fromEntries(['vero', 'falso', 'in parte', 'non verificabile'].map((f) => [f, conta((p) => p.fatto === f)])),
    gia_nel_backlog: conta((p) => p.backlog === 'sì'), nuovi_e_bug: conta((p) => p.parere === 'A' && p.backlog === 'no') };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--pareri')) {
  // Uso: node eval/pareri.mjs --pareri <file dei pareri>   (per i rilievi del revisore con contesto)
  const r = riassumi(leggiPareri(readFileSync(process.argv[process.argv.indexOf('--pareri') + 1], 'utf8')));
  console.log(`pareri ${r.pareri} · è un bug ${r.bug} · non è un bug ${r.non_bug} · serve una misura ${r.misure} · quota di bug ${r.quota_bug === null ? 'n.d.' : `${Math.round(r.quota_bug * 100)}%`}`);
  console.log(`fatto: vero ${r.fatto.vero}, falso ${r.fatto.falso}, in parte ${r.fatto['in parte']}, non verificabile ${r.fatto['non verificabile']} · già nel backlog ${r.gia_nel_backlog} · bug e non nel backlog ${r.nuovi_e_bug}`);
} else if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const repo = resolve(argv.includes('--repo') ? argv[argv.indexOf('--repo') + 1] : process.cwd());
  const pareri = leggiPareri(readFileSync(join(repo, '.manoscritto', 'pareri.md'), 'utf8'));
  const esito = confronta(pareri, JSON.parse(readFileSync(join(repo, '.manoscritto', 'buchi.json'), 'utf8')).buchi);
  if (argv.includes('--json')) console.log(JSON.stringify(esito, null, 1));
  else {
    console.log(`pareri: ${pareri.length}`);
    for (const [esitoProfonda, r] of Object.entries(esito.incrocio)) console.log(`  ${esitoProfonda.padEnd(18)} bug (A) ${r.A} · non bug (C) ${r.C} · serve una misura ${r.M}`);
    const q = esito.bug_secondo_autore;
    const pct = (v) => (v === null ? 'n.d.' : `${Math.round(v * 100)}%`);
    console.log(`quota di "è un bug" secondo l'autore: tutte ${pct(q.tutte_le_domande)} · confermati dalla profonda ${pct(q.solo_confermati_dalla_profonda)} · da misurare ${pct(q.solo_da_misurare)}`);
    console.log(`già nel backlog secondo l'autore: ${esito.gia_nel_backlog_secondo_autore.length} (la scansione li dava: ${esito.gia_nel_backlog_secondo_autore.map((x) => x.per_la_scansione).join(', ')})`);
    const a = esito.accordo_con_il_founder;
    console.log(a.uguali + a.diversi ? `accordo con il founder: ${a.uguali} su ${a.uguali + a.diversi}` : 'accordo con il founder: nessuna risposta del founder finora');
  }
}
