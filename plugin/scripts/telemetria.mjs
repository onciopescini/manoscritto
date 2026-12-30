#!/usr/bin/env node
// telemetria — registra quanto costa ogni passo: token, numero di chiamate, tempo.
//
// I numeri non li inventa lo script: li passa chi orchestra, leggendoli dalla notifica di fine lavoro di ogni
// subagente (token totali, chiamate agli strumenti, durata). Oggi quella notifica dà il totale, non la divisione
// tra token in ingresso e in uscita.
//
//   registra  --repo R --fase <nome> --funzionalita <id> --token N [--parte P] [--modello M] [--chiamate N] [--durata-ms N] [--nota "..."]
//   riepiloga --repo R [--funzionalita <id>]
//
// Scrive in <repo>/.manoscritto/.cache/telemetria.jsonl, una riga per registrazione.

import { appendFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fileDi = (repo) => join(resolve(repo), '.manoscritto', '.cache', 'telemetria.jsonl');

export function registra(repo, voce) {
  if (!voce.fase || !voce.funzionalita) throw new Error('servono --fase e --funzionalita');
  if (!Number.isFinite(voce.token) || voce.token < 0) throw new Error('--token deve essere un numero');
  mkdirSync(join(resolve(repo), '.manoscritto', '.cache'), { recursive: true });
  const riga = { quando: new Date().toISOString(), ...voce };
  appendFileSync(fileDi(repo), JSON.stringify(riga) + '\n', 'utf8');
  return riga;
}

export function leggi(repo) {
  if (!existsSync(fileDi(repo))) return [];
  return readFileSync(fileDi(repo), 'utf8').split('\n').filter(Boolean).map((r) => JSON.parse(r));
}

/** Totali per funzionalità e per fase. */
export function riepiloga(repo, { funzionalita = null } = {}) {
  const voci = leggi(repo).filter((v) => !funzionalita || v.funzionalita === funzionalita);
  const gruppi = new Map();
  for (const v of voci) {
    const chiave = `${v.funzionalita}|${v.fase}`;
    const g = gruppi.get(chiave) ?? { funzionalita: v.funzionalita, fase: v.fase, registrazioni: 0, token: 0, chiamate: 0, durata_ms: 0, costo_usd: 0, modelli: new Set() };
    g.registrazioni++;
    g.token += v.token;
    g.chiamate += v.chiamate ?? 0;
    g.durata_ms += v.durata_ms ?? 0;
    g.costo_usd += v.costo_usd ?? 0;
    if (v.modello) g.modelli.add(v.modello);
    gruppi.set(chiave, g);
  }
  const righe = [...gruppi.values()].map((g) => ({ ...g, modelli: [...g.modelli].sort() }));
  const somma = (campo) => righe.reduce((n, r) => n + r[campo], 0);
  return { righe, totale: { token: somma('token'), durata_ms: somma('durata_ms'), costo_usd: Number(somma('costo_usd').toFixed(4)) } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [comando, ...resto] = process.argv.slice(2);
  const opz = {};
  for (let i = 0; i < resto.length; i += 2) opz[resto[i].replace(/^--/, '')] = resto[i + 1];
  const repo = opz.repo ?? process.cwd();
  try {
    if (comando === 'registra') {
      const voce = { fase: opz.fase, funzionalita: opz.funzionalita, token: Number(opz.token ?? 0) };
      if (opz.parte) voce.parte = opz.parte;
      if (opz.modello) voce.modello = opz.modello;
      if (opz.chiamate) voce.chiamate = Number(opz.chiamate);
      if (opz['durata-ms']) voce.durata_ms = Number(opz['durata-ms']);
      if (opz.nota) voce.nota = opz.nota;
      if (opz.lente) voce.lente = opz.lente;
      if (opz.esito) {
        // --esito <file.esito.json> scritto da esegui-agente: token divisi per tipo e costo esatti
        const e = JSON.parse(readFileSync(opz.esito, 'utf8'));
        voce.token = e.token.ingresso + e.token.scritti_in_cache + e.token.letti_da_cache + e.token.uscita;
        Object.assign(voce, { dettaglio: e.token, costo_usd: e.costo_usd, durata_ms: e.durata_ms, chiamate: e.turni, modello: e.modelli?.join(',') });
      }
      console.log(JSON.stringify(registra(repo, voce)));
    } else if (comando === 'riepiloga') {
      const { righe, totale } = riepiloga(repo, { funzionalita: opz.funzionalita ?? null });
      for (const r of righe) {
        console.log(`${r.funzionalita} · ${r.fase}: ${r.token.toLocaleString('it-IT')} token · ${r.registrazioni} subagenti · ${r.chiamate} chiamate · ${Math.round(r.durata_ms / 1000)} s${r.modelli.length ? ` · ${r.modelli.join(', ')}` : ''}${r.costo_usd ? ` · ${r.costo_usd.toFixed(2)} USD` : ''}`);
      }
      console.log(`totale: ${totale.token.toLocaleString('it-IT')} token · ${Math.round(totale.durata_ms / 60000)} minuti di lavoro dei subagenti${totale.costo_usd ? ` · ${totale.costo_usd.toFixed(2)} USD misurati (solo le fasi lanciate come processi)` : ''}`);
    } else {
      console.error('uso: telemetria.mjs registra|riepiloga --repo <cartella> …');
      process.exitCode = 64;
    }
  } catch (errore) {
    console.error(`telemetria: ${errore.message}`);
    process.exitCode = 1;
  }
}
