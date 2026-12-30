#!/usr/bin/env node
// verifica-ancore — controlla, senza nessun modello, che ogni ancora del manoscritto punti a codice che esiste
// (master §5.3, passo 1).
//
// Per ogni ancora `percorso:riga` `simbolo`:
//   ancora-ok        il file esiste, le righe esistono e il simbolo compare lì (con una tolleranza di ±3 righe)
//   ancora-spostata  il simbolo è nel file ma altrove: si propone la riga giusta (con --correggi la si scrive)
//   ancora-rotta     il file non c'è, è escluso dal filtro, oppure il simbolo non si trova
//
// Uso: node verifica-ancore.mjs <manoscritto.md> --repo <cartella> [--correggi] [--json]
// Esce con 0 se almeno il 95% delle ancore è valido e nessuna frase è senza ancora; altrimenti con 1.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leggiFiltrato } from './filtro-segreti.mjs';
import { leggiManoscritto } from './lib/manoscritto.mjs';

export const TOLLERANZA = 3;   // righe di margine attorno all'ancora (proposta, master §5.3)
export const RAGGIO = 40;      // oltre questa distanza uno spostamento si accetta solo se il simbolo è unico nel file
export const SOGLIA = 0.95;    // quota minima di ancore valide dopo la correzione (proposta)

const pulisciSimbolo = (s) => s.replace(/\(\)\s*$/, '').trim();

/** @returns {{ esito, motivo?: string, nuova?: {da:number, a:number}, righeFile?: number }} */
export function verificaAncora(repo, ancora, { tolleranza = TOLLERANZA, raggio = RAGGIO, cache = new Map() } = {}) {
  if (!cache.has(ancora.percorso)) {
    let letto;
    try { letto = leggiFiltrato(repo, ancora.percorso); } catch (e) { letto = { escluso: e.message }; }
    cache.set(ancora.percorso, letto.escluso ? { escluso: letto.escluso } : { righe: letto.testo.split('\n') });
  }
  const file = cache.get(ancora.percorso);
  if (file.escluso) return { esito: 'ancora-rotta', motivo: `file non leggibile (${file.escluso})` };
  const n = file.righe.length;
  if (ancora.a < ancora.da) return { esito: 'ancora-rotta', motivo: 'intervallo rovesciato', righeFile: n };

  if (!ancora.simbolo) {
    return ancora.da >= 1 && ancora.a <= n
      ? { esito: 'ancora-ok', righeFile: n }
      : { esito: 'ancora-rotta', motivo: `il file ha ${n} righe`, righeFile: n };
  }

  const simbolo = pulisciSimbolo(ancora.simbolo);
  const presenze = [];
  file.righe.forEach((r, i) => { if (r.includes(simbolo)) presenze.push(i + 1); });
  if (presenze.length === 0) return { esito: 'ancora-rotta', motivo: `"${simbolo}" non compare nel file`, righeFile: n };

  const dentro = presenze.some((r) => r >= ancora.da - tolleranza && r <= ancora.a + tolleranza);
  if (dentro && ancora.da >= 1 && ancora.da <= n) return { esito: 'ancora-ok', righeFile: n };

  const vicina = presenze.reduce((m, r) => (Math.abs(r - ancora.da) < Math.abs(m - ancora.da) ? r : m));
  if (Math.abs(vicina - ancora.da) <= raggio || presenze.length === 1) {
    const ampiezza = Math.min(ancora.a - ancora.da, Math.max(0, n - vicina));
    return { esito: 'ancora-spostata', nuova: { da: vicina, a: vicina + ampiezza }, righeFile: n };
  }
  return { esito: 'ancora-rotta', motivo: `"${simbolo}" compare ${presenze.length} volte, tutte lontane da riga ${ancora.da}`, righeFile: n };
}

const PEGGIORE = ['ancora-ok', 'ancora-spostata', 'ancora-rotta'];

/** Verifica tutte le frasi di un manoscritto. */
export function verificaManoscritto(repo, testo, opzioni = {}) {
  const { frasi, nome } = leggiManoscritto(testo);
  const cache = new Map();
  const esiti = frasi.map((f) => {
    const ancore = f.ancore.map((a) => ({ ...a, ...verificaAncora(repo, a, { ...opzioni, cache }) }));
    const esito = ancore.length === 0 ? 'senza-ancora'
      : ancore.map((a) => a.esito).sort((x, y) => PEGGIORE.indexOf(y) - PEGGIORE.indexOf(x))[0];
    return { id: f.id, riga: f.riga, sezione: f.sezione, esito, problemi: f.problemi, ancore };
  });
  const tutte = esiti.flatMap((e) => e.ancore);
  const conta = (e) => tutte.filter((a) => a.esito === e).length;
  const riepilogo = {
    frasi: esiti.length, ancore: tutte.length,
    ok: conta('ancora-ok'), spostate: conta('ancora-spostata'), rotte: conta('ancora-rotta'),
    frasi_senza_ancora: esiti.filter((e) => e.problemi.includes('senza-ancora')).length,
    frasi_senza_simbolo: esiti.filter((e) => e.problemi.includes('senza-simbolo')).length,
    frasi_con_ancora_abbreviata: esiti.filter((e) => e.problemi.includes('ancora-abbreviata')).length,
  };
  riepilogo.quota_ok = tutte.length ? Number((riepilogo.ok / tutte.length).toFixed(4)) : 0;
  return { nome, frasi: esiti, riepilogo };
}

/** Riscrive nel testo le ancore spostate con la riga giusta. */
export function correggiSpostate(testo, rapporto) {
  const righe = testo.replace(/\r\n/g, '\n').split('\n');
  let corrette = 0;
  for (const frase of rapporto.frasi) {
    for (const a of frase.ancore) {
      if (a.esito !== 'ancora-spostata') continue;
      const nuova = `${a.percorso}:${a.nuova.da}${a.nuova.a > a.nuova.da ? `-${a.nuova.a}` : ''}`;
      const prima = righe[frase.riga - 1];
      righe[frase.riga - 1] = prima.replace(`\`${a.posizione}\``, `\`${nuova}\``);
      if (righe[frase.riga - 1] !== prima) corrette++;
    }
  }
  return { testo: righe.join('\n'), corrette };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const iRepo = argv.indexOf('--repo');
  const repo = iRepo >= 0 ? argv[iRepo + 1] : process.cwd();
  const file = argv.find((a, i) => !a.startsWith('--') && i !== iRepo + 1);
  if (!file) {
    console.error('uso: verifica-ancore.mjs <manoscritto.md> --repo <cartella> [--correggi] [--json]');
    process.exitCode = 64;
  } else {
    let testo = readFileSync(file, 'utf8');
    let rapporto = verificaManoscritto(repo, testo);
    let corrette = 0;
    if (argv.includes('--correggi') && rapporto.riepilogo.spostate > 0) {
      ({ testo, corrette } = correggiSpostate(testo, rapporto));
      writeFileSync(file, testo, 'utf8');
      rapporto = verificaManoscritto(repo, testo);
    }
    const r = rapporto.riepilogo;
    if (argv.includes('--json')) console.log(JSON.stringify({ ...rapporto, corrette }, null, 2));
    else {
      console.log(`frasi ${r.frasi} · ancore ${r.ancore} · ok ${r.ok} · spostate ${r.spostate} · rotte ${r.rotte} · valide ${(r.quota_ok * 100).toFixed(1)}%` +
        (corrette ? ` · righe corrette ${corrette}` : ''));
      for (const f of rapporto.frasi) {
        for (const p of f.problemi) console.log(`  riga ${f.riga}: ${p}`);
        for (const a of f.ancore) {
          if (a.esito === 'ancora-rotta') console.log(`  riga ${f.riga}: ancora-rotta ${a.posizione} — ${a.motivo}`);
          if (a.esito === 'ancora-spostata') console.log(`  riga ${f.riga}: ancora-spostata ${a.posizione} → riga ${a.nuova.da}`);
        }
      }
    }
    const valido = r.quota_ok >= SOGLIA && r.frasi_senza_ancora === 0;
    console.error(valido ? 'ANCORE VALIDE' : `ANCORE NON VALIDE (soglia ${SOGLIA * 100}%)`);
    process.exitCode = valido ? 0 : 1;
  }
}
