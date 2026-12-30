#!/usr/bin/env node
// unisci-parti — compone il manoscritto di una funzionalità dalle sue parti, scritte una alla volta.
//
// Le parti stanno in <repo>/.manoscritto/.cache/scrittura/<funzionalità>/<parte>.md e cominciano da `## Scopo`.
// Il risultato è <repo>/.manoscritto/funzionalita/<funzionalità>.md: ogni sezione porta il nome della parte
// (`## Flusso — rimborso`), così le sezioni restano quelle del formato e si sa da dove viene ogni frase.
//
// Uso: node unisci-parti.mjs <funzionalità> --repo <cartella>

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const titolo = (id) => id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, ' ');

/** Rinomina le sezioni `## X` di una parte in `## X — <parte>` e scarta un eventuale titolo `# …`. */
export function sezioniConNome(testo, parte) {
  let inCodice = false;
  return testo.replace(/\r\n/g, '\n').split('\n').flatMap((riga) => {
    if (/^\s*```/.test(riga)) inCodice = !inCodice;
    if (inCodice) return [riga];
    if (/^#\s+/.test(riga)) return [];
    const m = /^##\s+(.+?)\s*$/.exec(riga);
    return m ? [`## ${m[1].replace(/\s+—\s+.*$/, '')} — ${parte}`] : [riga];
  }).join('\n').trim();
}

export function unisci({ funzionalita, parti, oggi, commit }) {
  const testa = [
    `# ${titolo(funzionalita.id)}`,
    `Famiglia: ${funzionalita.famiglia} · marcatura: ${funzionalita.marcatura.join('/') || 'nessuna'} · scritta: ${oggi} · commit: ${commit ?? 'non noto'}`,
    'Verifica fatti: da fare',
  ];
  const corpo = parti.length === 1 && parti[0].id === funzionalita.id
    ? [parti[0].testo.replace(/\r\n/g, '\n').split('\n').filter((r) => !/^#\s+/.test(r)).join('\n').trim()]
    : parti.map((p) => sezioniConNome(p.testo, p.id));
  return [...testa, '', ...corpo.flatMap((c) => [c, ''])].join('\n');
}

/**
 * Aggiunge in fondo a un manoscritto già scritto (e già verificato) una sezione scritta dopo, parte per parte.
 * I file stanno accanto alle parti, con il nome <parte>.<suffisso>.md. Le frasi già verificate non si toccano.
 */
export function aggiungi(manoscritto, aggiunte) {
  const pezzi = aggiunte.map((a) => (a.parte ? sezioniConNome(a.testo, a.parte) : a.testo.replace(/\r\n/g, '\n').split('\n').filter((r) => !/^#\s+/.test(r)).join('\n').trim()));
  return `${manoscritto.replace(/\s+$/, '')}\n\n${pezzi.join('\n\n')}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--aggiungi')) {
  // Uso: node unisci-parti.mjs <funzionalità> --repo <cartella> --aggiungi <suffisso>
  const argv = process.argv.slice(2);
  const valore = (n) => argv[argv.indexOf(n) + 1];
  const repo = resolve(argv.includes('--repo') ? valore('--repo') : process.cwd());
  const id = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--repo' && argv[i - 1] !== '--aggiungi');
  const suffisso = valore('--aggiungi');
  const grafo = JSON.parse(readFileSync(join(repo, '.manoscritto', 'grafo.json'), 'utf8'));
  const voce = grafo.funzionalita.find((f) => f.id === id);
  const cartella = join(repo, '.manoscritto', '.cache', 'scrittura', id);
  const parti = voce?.parti?.length ? voce.parti.map((p) => p.id) : [null];
  const mancanti = parti.filter((p) => !existsSync(join(cartella, `${p ?? id}.${suffisso}.md`)));
  if (!voce || mancanti.length) {
    console.error(!voce ? `unisci-parti: "${id}" non è nel grafo` : `unisci-parti: mancano ${mancanti.map((p) => `${p ?? id}.${suffisso}.md`).join(', ')} in ${cartella}`);
    process.exitCode = 1;
  } else {
    const file = join(repo, '.manoscritto', 'funzionalita', `${id}.md`);
    const aggiunte = parti.map((p) => ({ parte: p, testo: readFileSync(join(cartella, `${p ?? id}.${suffisso}.md`), 'utf8') }));
    writeFileSync(file, aggiungi(readFileSync(file, 'utf8'), aggiunte), 'utf8');
    console.log(`${file} · aggiunte: ${parti.map((p) => p ?? id).join(', ')}`);
  }
} else if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const iRepo = argv.indexOf('--repo');
  const repo = resolve(iRepo >= 0 ? argv[iRepo + 1] : process.cwd());
  const id = argv.find((a, i) => !a.startsWith('--') && i !== iRepo + 1);
  const grafo = JSON.parse(readFileSync(join(repo, '.manoscritto', 'grafo.json'), 'utf8'));
  const funzionalita = grafo.funzionalita.find((f) => f.id === id);
  if (!funzionalita) {
    console.error(`unisci-parti: "${id}" non è nel grafo`);
    process.exitCode = 1;
  } else {
    const cartella = join(repo, '.manoscritto', '.cache', 'scrittura', id);
    const attese = funzionalita.parti?.length ? funzionalita.parti.map((p) => p.id) : [id];
    const mancanti = attese.filter((p) => !existsSync(join(cartella, `${p}.md`)));
    if (mancanti.length) {
      console.error(`unisci-parti: mancano le parti ${mancanti.join(', ')} in ${cartella}`);
      process.exitCode = 1;
    } else {
      const parti = attese.map((p) => ({ id: p, testo: readFileSync(join(cartella, `${p}.md`), 'utf8') }));
      const d = new Date();
      const oggi = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
      mkdirSync(join(repo, '.manoscritto', 'funzionalita'), { recursive: true });
      const arrivo = join(repo, '.manoscritto', 'funzionalita', `${id}.md`);
      writeFileSync(arrivo, unisci({ funzionalita, parti, oggi, commit: grafo.commit }), 'utf8');
      console.log(`${arrivo} · parti: ${attese.join(', ')}`);
    }
  }
}
