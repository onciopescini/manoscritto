#!/usr/bin/env node
// inventario — ricava dal codice, senza nessun modello, i fatti grezzi che servono a proporre le funzionalità
// e a calcolare i collegamenti del grafo: chi importa chi, quali tabelle legge e scrive, quali servizi esterni chiama.
//
// Sono euristiche testuali per TypeScript/JavaScript (con client Supabase e Stripe). Su altri linguaggi l'inventario
// è vuoto e l'elenco delle funzionalità lo propone l'elefante leggendo il repo.
//
// Uso: node inventario.mjs --repo <cartella> [--indice] [--json]
// Scrive <repo>/.manoscritto/.cache/inventario.json. Con --indice stampa una riga per unità.

import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { elenca, leggiFiltrato } from './filtro-segreti.mjs';

const CODICE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const DI_TEST = /(\.(test|spec)\.[a-z]+$|_test\.[a-z]+$|(^|\/)(__tests__|__mocks__|tests?|e2e|fixtures|mocks)\/)/;
const DA_SALTARE = /(^|\/)(dist|build|coverage|\.next|vendor|playwright-report)\//;

// Come si riconosce una "unità": la più piccola cosa che un utente o un altro sistema può chiamare.
// Terzo elemento: la cartella che appartiene per intero all'unità (test compresi), se ce n'è una.
export const REGOLE_UNITA = [
  ['function', /^supabase\/functions\/([^/_][^/]*)\//, (nome) => `supabase/functions/${nome}/`],
  ['rotta-api', /^(?:src\/)?(?:app|pages)\/api\/(.+?)(?:\/route)?\.(?:ts|js)x?$/, null],
  ['pagina', /^src\/pages\/(.+?)\.(?:tsx|jsx)$/, null],
];

/** La cartella propria di un'unità (es. `supabase/functions/rimborso/`), oppure null. */
export function cartellaDi(nomeUnita) {
  const [tipo, ...resto] = nomeUnita.split(':');
  const regola = REGOLE_UNITA.find(([t]) => t === tipo);
  return regola?.[2] ? regola[2](resto.join(':')) : null;
}

export function unitaDi(percorso) {
  for (const [tipo, modello] of REGOLE_UNITA) {
    const m = modello.exec(percorso);
    if (m) return `${tipo}:${m[1]}`;
  }
  return null;
}

/** Fatti di un singolo file. */
export function fattiDi(testo) {
  const unici = (a) => [...new Set(a)].sort();
  const importa = [];
  for (const m of testo.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)["']([^"']+)["']/g)) importa.push(m[1]);
  const legge = [];
  const scrive = [];
  for (const m of testo.matchAll(/\.from\(\s*["'`]([A-Za-z0-9_]+)["'`]\s*\)/g)) {
    const seguito = testo.slice(m.index + m[0].length, m.index + m[0].length + 240);
    const primaIstruzione = seguito.split(/;\s*\n|\n\s*\n/)[0];
    (/\.(insert|update|upsert|delete)\s*\(/.test(primaIstruzione) ? scrive : legge).push(m[1]);
  }
  const rpc = [...testo.matchAll(/\.rpc\(\s*["'`]([A-Za-z0-9_]+)["'`]/g)].map((m) => m[1]);
  const invoca = [
    ...[...testo.matchAll(/functions\s*\.\s*invoke\(\s*["'`]([A-Za-z0-9_-]+)["'`]/g)].map((m) => m[1]),
    ...[...testo.matchAll(/\/functions\/v1\/([A-Za-z0-9_-]+)/g)].map((m) => m[1]),
  ];
  const esterni = [
    ...[...testo.matchAll(/\bstripe\s*\.\s*([A-Za-z]+(?:\s*\.\s*[A-Za-z]+){1,2})\s*\(/g)].map((m) => `stripe.${m[1].replace(/\s/g, '')}`),
    ...[...testo.matchAll(/fetch\(\s*["'`]https?:\/\/([A-Za-z0-9.-]+)/g)].map((m) => m[1]),
  ];
  return { righe: testo.split('\n').length, importa: unici(importa), legge: unici(legge), scrive: unici(scrive), rpc: unici(rpc), invoca: unici(invoca), esterni: unici(esterni) };
}

/** Porta un import relativo al percorso del file che indica, se esiste nel repo. */
export function risolviImport(da, specifica, esistenti) {
  if (!specifica.startsWith('.')) return null;
  const base = posix.normalize(posix.join(posix.dirname(da), specifica));
  for (const prova of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.mjs`, `${base}/index.ts`, `${base}/index.tsx`, `${base}/index.js`]) {
    if (esistenti.has(prova)) return prova;
  }
  return null;
}

/** @returns {{ file: object, unita: object }} */
export function inventario(repo) {
  const { leggibili } = elenca(repo);
  const sorgenti = leggibili.filter((p) => CODICE.test(p) && !DI_TEST.test(p) && !DA_SALTARE.test(p));
  const esistenti = new Set(sorgenti);
  const file = {};
  for (const percorso of sorgenti) {
    const letto = leggiFiltrato(repo, percorso);
    if (letto.escluso) continue;
    const fatti = fattiDi(letto.testo);
    fatti.importa = fatti.importa.map((s) => risolviImport(percorso, s, esistenti)).filter(Boolean);
    file[percorso] = fatti;
  }

  // Ogni unità raccoglie i suoi file e, seguendo gli import, il codice condiviso a cui arriva.
  const unita = {};
  for (const percorso of Object.keys(file)) {
    const nome = unitaDi(percorso);
    if (!nome) continue;
    (unita[nome] ??= { file: [] }).file.push(percorso);
  }
  for (const u of Object.values(unita)) {
    const visti = new Set(u.file);
    const coda = [...u.file];
    while (coda.length) for (const dip of file[coda.pop()].importa) if (!visti.has(dip)) { visti.add(dip); coda.push(dip); }
    const propri = new Set(u.file);
    const somma = (campo, insieme) => [...new Set([...insieme].flatMap((p) => file[p][campo]))].sort();
    Object.assign(u, {
      righe: u.file.reduce((n, p) => n + file[p].righe, 0),
      tramite: [...visti].filter((p) => !propri.has(p)).sort(),
      legge: somma('legge', visti), scrive: somma('scrive', visti), rpc: somma('rpc', visti),
      invoca: somma('invoca', visti), esterni: somma('esterni', visti),
    });
  }
  return { file, unita };
}

export function indice(inv) {
  const corta = (lista, n = 8) => (lista.length > n ? `${lista.slice(0, n).join(',')}…+${lista.length - n}` : lista.join(','));
  return Object.entries(inv.unita).sort(([a], [b]) => a.localeCompare(b)).map(([nome, u]) => {
    const parti = [nome, `righe=${u.righe}`];
    if (u.scrive.length) parti.push(`scrive=${corta(u.scrive)}`);
    if (u.legge.length) parti.push(`legge=${corta(u.legge)}`);
    if (u.rpc.length) parti.push(`rpc=${corta(u.rpc)}`);
    if (u.invoca.length) parti.push(`invoca=${corta(u.invoca)}`);
    if (u.esterni.length) parti.push(`esterni=${corta(u.esterni)}`);
    return parti.join(' · ');
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const iRepo = argv.indexOf('--repo');
  const repo = iRepo >= 0 ? argv[iRepo + 1] : process.cwd();
  const inv = inventario(repo);
  const cache = join(resolve(repo), '.manoscritto', '.cache');
  mkdirSync(cache, { recursive: true });
  writeFileSync(join(cache, 'inventario.json'), JSON.stringify(inv), 'utf8');
  if (argv.includes('--json')) console.log(JSON.stringify(inv, null, 2));
  else if (argv.includes('--indice')) console.log(indice(inv).join('\n'));
  const tipi = {};
  for (const nome of Object.keys(inv.unita)) tipi[nome.split(':')[0]] = (tipi[nome.split(':')[0]] ?? 0) + 1;
  console.error(`file di codice: ${Object.keys(inv.file).length} · unità: ${Object.keys(inv.unita).length} ${JSON.stringify(tipi)}`);
}
