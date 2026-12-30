#!/usr/bin/env node
// richiamo — banco di prova attuale (master §13.2): dei bug aperti già noti, quanti cadono nell'area scansionata
// e quanti di quelli sono stati ritrovati dalla scansione?
//
// Lo script fa la parte meccanica: legge la tabella dei bug noti, tiene quelli che citano un file dell'area, e per
// ognuno propone i buchi del registro che parlano dello stesso file o dello stesso simbolo. Il giudizio "è lo stesso
// difetto" resta a una persona (i casi dubbi li decide il founder): lo script non lo dà.
//
// Uso: node eval/richiamo.mjs --repo <cartella> --funzionalita <id> --noti <tabella.md> [--json]

import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { elenca } from '../plugin/scripts/filtro-segreti.mjs';
import { fileDi } from '../plugin/scripts/grafo.mjs';

const tra = (testo) => [...testo.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
const sembraFile = (t) => /\.[a-z]{2,4}(:\d+(-\d+)?)?$/i.test(t) && !/\s/.test(t);
const senzaRiga = (t) => t.replace(/:\d+(-\d+)?$/, '');

/** Le righe `| Ennn | descrizione | classe | prova |` della tabella dei bug noti. */
export function leggiNoti(testo) {
  const noti = [];
  for (const riga of testo.split(/\r?\n/)) {
    const celle = riga.split('|').slice(1, -1).map((c) => c.trim());
    if (celle.length < 4 || !/^E\d+$/.test(celle[0])) continue;
    const citati = tra(`${celle[1]} ${celle[3]}`);
    noti.push({
      id: celle[0], descrizione: celle[1], classe: celle[2], prova: celle[3],
      file: [...new Set(citati.filter(sembraFile).map(senzaRiga))],
      simboli: [...new Set(citati.filter((t) => !sembraFile(t) && /^[A-Za-z_][\w.-]{4,}$/.test(t)))],
    });
  }
  return noti;
}

/** Un file citato appartiene all'area se coincide con la coda del percorso di un file dell'area. */
const GENERICI = new Set(['handler.ts', 'index.ts', 'index.tsx', 'types.ts', 'utils.ts', 'config.toml']);
export function nellArea(noto, fileArea) {
  // Un nome generico come handler.ts esiste in decine di cartelle: senza la cartella davanti non dice nulla.
  return noto.file.filter((f) => !GENERICI.has(f) && fileArea.some((p) => p === f || p.endsWith(`/${f}`)));
}

/** I buchi del registro che parlano dello stesso file o nominano uno stesso simbolo. */
export function candidati(noto, buchi) {
  return buchi.map((b) => {
    const testo = `${b.titolo} ${b.descrizione} ${b.simbolo} ${(b.uniti ?? []).map((u) => u.titolo).join(' ')}`;
    const stessoFile = noto.file.filter((f) => b.ancore.some((a) => senzaRiga(a) === f || senzaRiga(a).endsWith(`/${f}`)));
    const stessoSimbolo = noto.simboli.filter((s) => testo.includes(s));
    return { impronta: b.impronta, titolo: b.titolo, stato: b.stato, backlog: b.backlog?.esito, punteggio: stessoFile.length * 2 + stessoSimbolo.length * 3, stessoFile, stessoSimbolo };
  }).filter((c) => c.punteggio > 0).sort((a, b) => b.punteggio - a.punteggio).slice(0, 4);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const opz = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) opz[argv[i].slice(2)] = argv[i + 1]?.startsWith('--') || argv[i + 1] === undefined ? true : argv[++i];
  const repo = resolve(opz.repo);
  const grafo = JSON.parse(readFileSync(join(repo, '.manoscritto', 'grafo.json'), 'utf8'));
  const voce = grafo.funzionalita.find((f) => f.id === opz.funzionalita);
  const fileArea = [...fileDi(voce, elenca(repo).leggibili)];
  const buchi = Object.values(JSON.parse(readFileSync(join(repo, '.manoscritto', 'buchi.json'), 'utf8')).buchi).filter((b) => b.funzionalita === opz.funzionalita);
  const noti = leggiNoti(readFileSync(opz.noti, 'utf8'));
  const dentro = noti.map((n) => ({ ...n, fileNellArea: nellArea(n, fileArea) })).filter((n) => n.fileNellArea.length);
  const esito = dentro.map((n) => ({ ...n, candidati: candidati(n, buchi) }));
  if (opz.json) console.log(JSON.stringify(esito, null, 1));
  else {
    console.log(`bug noti nella tabella: ${noti.length} · con almeno un file citato: ${noti.filter((n) => n.file.length).length} · che citano un file dell'area "${opz.funzionalita}": ${dentro.length} · file dell'area: ${fileArea.length} · buchi nel registro: ${buchi.length}`);
    for (const n of esito) {
      console.log(`\n${n.id} [${n.classe}] ${n.descrizione}`);
      console.log(`   file nell'area: ${n.fileNellArea.join(', ')}${n.simboli.length ? ` · simboli: ${n.simboli.slice(0, 6).join(', ')}` : ''}`);
      if (n.candidati.length === 0) console.log('   nessun buco candidato');
      for (const c of n.candidati) console.log(`   ? ${c.impronta} (${c.stato}, ${c.backlog}) p=${c.punteggio} ${c.titolo.slice(0, 110)}`);
    }
  }
}
