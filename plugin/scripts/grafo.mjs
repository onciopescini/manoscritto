#!/usr/bin/env node
// grafo — controlla `.manoscritto/grafo.json` e ne calcola i collegamenti dal codice (master §7.6; T2: solo codice).
//
//   controlla    <grafo.json> --repo R   formato, file esistenti, unità non assegnate a nessuna funzionalità
//   collegamenti <grafo.json> --repo R   calcola i collegamenti dall'inventario e li scrive nel file
//
// In `file` una voce che finisce con `/` è una cartella: vale per tutti i file leggibili che contiene.
// Tipi di collegamento calcolati qui: `chiamata` (import o invocazione) e `entita` (tabelle in comune).

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { elenca } from './filtro-segreti.mjs';
import { inventario, unitaDi, cartellaDi } from './inventario.mjs';

export const MARCATURE = ['soldi', 'dati', 'accessi'];
const PESO_MINIMO = 0.1;
const QUOTA_SNODO = 0.6; // una tabella usata da più del 60% delle funzionalità non collega nulla (è uno snodo)

/** I file leggibili che appartengono a una funzionalità. */
export function fileDi(funzionalita, leggibili) {
  const trovati = new Set();
  for (const voce of funzionalita.file ?? []) {
    const v = voce.replace(/\\/g, '/').replace(/^\.\//, '');
    for (const p of leggibili) if (v.endsWith('/') ? p.startsWith(v) : p === v) trovati.add(p);
  }
  return trovati;
}

export function controllaGrafo(grafo, { leggibili, unita = {} }) {
  const errori = [];
  const avvisi = [];
  if (grafo.versione !== 1) errori.push('"versione" deve essere 1.');
  if (!grafo.commit) avvisi.push('Manca "commit": non si saprà a quale stato del repo si riferisce la mappa.');
  const lista = Array.isArray(grafo.funzionalita) ? grafo.funzionalita : [];
  if (lista.length === 0) errori.push('Serve almeno una funzionalità.');
  const visti = new Set();
  const assegnati = new Set();
  for (const f of lista) {
    const chi = f.id ?? '(senza id)';
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(f.id ?? '')) errori.push(`"${chi}": l'id va scritto in minuscolo con trattini.`);
    if (visti.has(f.id)) errori.push(`"${chi}": id ripetuto.`);
    visti.add(f.id);
    if (!f.famiglia) errori.push(`"${chi}": manca la famiglia.`);
    if (!Array.isArray(f.marcatura) || f.marcatura.some((m) => !MARCATURE.includes(m))) errori.push(`"${chi}": la marcatura usa solo ${MARCATURE.join(', ')}.`);
    if (f.manoscritto !== `funzionalita/${f.id}.md`) errori.push(`"${chi}": "manoscritto" deve essere "funzionalita/${f.id}.md".`);
    const file = fileDi(f, leggibili);
    if (file.size === 0) errori.push(`"${chi}": nessun file leggibile corrisponde a "file".`);
    for (const voce of f.file ?? []) if (fileDi({ file: [voce] }, leggibili).size === 0) avvisi.push(`"${chi}": "${voce}" non corrisponde a nessun file.`);
    for (const p of file) assegnati.add(p);
  }
  const scoperte = Object.entries(unita).filter(([, u]) => !u.file.some((p) => assegnati.has(p))).map(([nome]) => nome).sort();
  return {
    errori, avvisi,
    riepilogo: { funzionalita: lista.length, file_assegnati: assegnati.size, unita: Object.keys(unita).length, unita_non_assegnate: scoperte.length },
    unita_non_assegnate: scoperte,
  };
}

/**
 * Costruisce il grafo da una "mappa": l'elenco delle funzionalità con le unità che le compongono.
 * In `unita` si può usare `*` (es. `function:wac-*`). Il nome scritto per intero vince sul modello con `*`.
 * A ogni funzionalità vanno anche i file condivisi a cui arrivano solo le sue unità.
 */
export function componiGrafo(mappa, { inv, commit = null }) {
  const errori = [];
  const nomi = Object.keys(inv.unita);
  const comeModello = (m) => new RegExp(`^${m.split('*').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
  const assegnata = new Map(); // unità → { id, esatta }
  const vociDi = (f) => [...(f.unita ?? []), ...(f.parti ?? []).flatMap((p) => p.unita ?? [])];
  for (const f of mappa.funzionalita) {
    for (const voce of vociDi(f)) {
      const esatta = !voce.includes('*');
      const trovate = esatta ? nomi.filter((n) => n === voce) : nomi.filter((n) => comeModello(voce).test(n));
      if (trovate.length === 0) errori.push(`"${f.id}": "${voce}" non corrisponde a nessuna unità.`);
      for (const n of trovate) {
        const prima = assegnata.get(n);
        if (!prima || (esatta && !prima.esatta)) assegnata.set(n, { id: f.id, esatta });
        else if (prima.id !== f.id && esatta === prima.esatta) errori.push(`L'unità "${n}" è assegnata sia a "${prima.id}" sia a "${f.id}".`);
      }
    }
  }
  const diUnita = new Set(Object.values(inv.unita).flatMap((u) => u.file));
  const raggiuntoDa = new Map(); // file condiviso → funzionalità che ci arrivano
  for (const [n, { id }] of assegnata) {
    for (const p of inv.unita[n].tramite) if (!diUnita.has(p)) raggiuntoDa.set(p, (raggiuntoDa.get(p) ?? new Set()).add(id));
  }
  const funzionalita = mappa.funzionalita.map((f) => {
    const file = new Set(f.file ?? []);
    for (const [n, { id }] of assegnata) {
      if (id !== f.id) continue;
      const cartella = cartellaDi(n);
      if (cartella) file.add(cartella); else for (const p of inv.unita[n].file) file.add(p);
    }
    for (const [p, chi] of raggiuntoDa) if (chi.size === 1 && chi.has(f.id)) file.add(p);
    const voce = { id: f.id, famiglia: f.famiglia, marcatura: f.marcatura ?? [], file: [...file].sort(), manoscritto: `funzionalita/${f.id}.md` };
    // Le parti: stesso criterio, limitato alle unità di ciascuna. Servono a scrivere un manoscritto grosso un pezzo alla volta.
    if (f.parti?.length) {
      voce.parti = f.parti.map((p) => {
        const modelli = (p.unita ?? []).map((v) => (v.includes('*') ? comeModello(v) : { test: (n) => n === v }));
        const sue = [...assegnata].filter(([n, a]) => a.id === f.id && modelli.some((m) => m.test(n))).map(([n]) => n);
        const fileParte = new Set();
        for (const n of sue) { const c = cartellaDi(n); if (c) fileParte.add(c); else for (const x of inv.unita[n].file) fileParte.add(x); }
        return { id: p.id, file: [...fileParte].sort() };
      });
    }
    return voce;
  });
  const condivisi = [...raggiuntoDa].filter(([, chi]) => chi.size > 1).length;
  return { grafo: { versione: 1, commit, funzionalita, collegamenti: [] }, errori, condivisi };
}

const jaccard = (a, b) => {
  const comune = [...a].filter((x) => b.has(x)).length;
  return comune === 0 ? 0 : comune / (a.size + b.size - comune);
};

/** Collegamenti tra funzionalità ricavati dal codice. */
export function calcolaCollegamenti(grafo, { leggibili, inv }) {
  const lista = grafo.funzionalita;
  const file = new Map(lista.map((f) => [f.id, fileDi(f, leggibili)]));
  const proprietari = new Map(); // file → id delle funzionalità che lo contengono
  for (const [id, insieme] of file) for (const p of insieme) proprietari.set(p, [...(proprietari.get(p) ?? []), id]);
  const cartellaDiUnita = new Map(); // nome della function invocata → file dell'unità
  for (const [nome, u] of Object.entries(inv.unita)) cartellaDiUnita.set(nome.split(':').slice(1).join(':'), u.file);

  // chiamata: un file di A importa o invoca un file che sta in B e non in A
  const chiamate = new Map();
  const segna = (da, bersaglio) => {
    for (const a of proprietari.get(bersaglio) ?? []) {
      if (a === da || file.get(da).has(bersaglio)) continue;
      chiamate.set(`${da}|${a}`, (chiamate.get(`${da}|${a}`) ?? 0) + 1);
    }
  };
  for (const [id, insieme] of file) {
    for (const p of insieme) {
      const fatti = inv.file[p];
      if (!fatti) continue;
      for (const dip of fatti.importa) segna(id, dip);
      for (const nome of fatti.invoca) for (const bersaglio of (cartellaDiUnita.get(nome) ?? []).slice(0, 1)) segna(id, bersaglio);
    }
  }

  // entita: tabelle in comune, tolte quelle che usano quasi tutti
  const tabelle = new Map();
  for (const [id, insieme] of file) {
    const t = new Set();
    for (const p of insieme) for (const nome of [...(inv.file[p]?.legge ?? []), ...(inv.file[p]?.scrive ?? [])]) t.add(nome);
    tabelle.set(id, t);
  }
  const uso = new Map();
  for (const t of tabelle.values()) for (const nome of t) uso.set(nome, (uso.get(nome) ?? 0) + 1);
  const snodi = new Set([...uso].filter(([, n]) => lista.length >= 4 && n / lista.length > QUOTA_SNODO).map(([nome]) => nome));
  for (const t of tabelle.values()) for (const s of snodi) t.delete(s);

  const collegamenti = [];
  for (const [chiave, n] of chiamate) {
    const [da, a] = chiave.split('|');
    collegamenti.push({ da, a, tipo: 'chiamata', peso: Number(Math.min(1, n / 3).toFixed(2)) });
  }
  const ids = lista.map((f) => f.id);
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const peso = Number(jaccard(tabelle.get(ids[i]), tabelle.get(ids[j])).toFixed(2));
      if (peso >= PESO_MINIMO) collegamenti.push({ da: ids[i], a: ids[j], tipo: 'entita', peso });
    }
  }
  collegamenti.sort((x, y) => x.da.localeCompare(y.da) || x.a.localeCompare(y.a) || x.tipo.localeCompare(y.tipo));
  return { collegamenti: collegamenti.filter((c) => c.peso >= PESO_MINIMO), snodi: [...snodi].sort() };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [comando, ...resto] = process.argv.slice(2);
  const iRepo = resto.indexOf('--repo');
  const repo = iRepo >= 0 ? resto[iRepo + 1] : process.cwd();
  const percorso = resto.find((a, i) => !a.startsWith('--') && i !== iRepo + 1) ?? join(resolve(repo), '.manoscritto', 'grafo.json');
  if (comando === 'componi' && existsSync(percorso)) {
    // componi <mappa.json> --repo R : scrive <repo>/.manoscritto/grafo.json a partire dalla mappa proposta dall'elefante
    let commit = null;
    try { commit = execFileSync('git', ['-C', resolve(repo), 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* non è un repo git */ }
    const { grafo, errori, condivisi } = componiGrafo(JSON.parse(readFileSync(percorso, 'utf8')), { inv: inventario(repo), commit });
    for (const e of errori) console.log(`ERRORE  ${e}`);
    if (errori.length === 0) {
      mkdirSync(join(resolve(repo), '.manoscritto'), { recursive: true });
      writeFileSync(join(resolve(repo), '.manoscritto', 'grafo.json'), JSON.stringify(grafo, null, 2) + '\n', 'utf8');
      console.log(`grafo scritto: ${grafo.funzionalita.length} funzionalità · file condivisi tra più funzionalità (non assegnati): ${condivisi}`);
    }
    process.exitCode = errori.length ? 1 : 0;
  } else if (!['controlla', 'collegamenti'].includes(comando) || !existsSync(percorso)) {
    console.error('uso: grafo.mjs componi <mappa.json> | controlla [grafo.json] | collegamenti [grafo.json]   --repo <cartella>');
    process.exitCode = 64;
  } else {
    const grafo = JSON.parse(readFileSync(percorso, 'utf8'));
    const { leggibili } = elenca(repo);
    const inv = inventario(repo);
    const esito = controllaGrafo(grafo, { leggibili, unita: inv.unita });
    if (comando === 'collegamenti' && esito.errori.length === 0) {
      const { collegamenti, snodi } = calcolaCollegamenti(grafo, { leggibili, inv });
      grafo.collegamenti = collegamenti;
      writeFileSync(percorso, JSON.stringify(grafo, null, 2) + '\n', 'utf8');
      const perTipo = (t) => collegamenti.filter((c) => c.tipo === t).length;
      console.log(`collegamenti: ${collegamenti.length} (chiamata ${perTipo('chiamata')}, entita ${perTipo('entita')}) · tabelle snodo escluse: ${snodi.join(', ') || 'nessuna'}`);
    }
    const r = esito.riepilogo;
    console.log(`funzionalità ${r.funzionalita} · file assegnati ${r.file_assegnati} · unità ${r.unita} · unità non assegnate ${r.unita_non_assegnate}`);
    for (const e of esito.errori) console.log(`ERRORE  ${e}`);
    for (const a of esito.avvisi) console.log(`avviso  ${a}`);
    if (esito.unita_non_assegnate.length) console.log(`non assegnate: ${esito.unita_non_assegnate.join(', ')}`);
    console.log(esito.errori.length ? 'NON VALIDO' : 'VALIDO');
    process.exitCode = esito.errori.length ? 1 : 0;
  }
}

export { unitaDi };
