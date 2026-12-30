#!/usr/bin/env node
// matrice-controlli — dalla sezione "Controlli in ingresso" del manoscritto ricava, senza nessun modello, la tabella
// "controllo × punto di ingresso" e l'elenco delle asimmetrie: i controlli che almeno una strada applica e un'altra no.
//
// È il confronto tra strade parallele fatto da uno script. Un'asimmetria non è ancora un buco: può essere voluta.
// Dice dove guardare, e lo dice per intero, mentre un revisore ne sceglie poche.
//
// Uso: node matrice-controlli.mjs <funzionalità> --repo <cartella> [--json]
// Scrive <repo>/.manoscritto/controlli/<funzionalità>.md

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ancoreDi, SEZIONE_CONTROLLI } from './lib/manoscritto.mjs';

const pulisci = (riga) => riga.replace(/\s*\[(vera|corretta|non verificato)\]\s*$/, '');

/** @returns {Array<{parte, ingresso, controllo, stato: 'presente'|'assente', nota, ancore: string[], verificata}>} */
export function leggiControlli(manoscritto) {
  const celle = [];
  let dentro = false;
  let parte = null;
  let ingresso = null;
  for (const riga of manoscritto.replace(/\r\n/g, '\n').split('\n')) {
    const sezione = /^##\s+(.+?)\s*$/.exec(riga);
    if (sezione) {
      const [nome, dellaParte = null] = sezione[1].split(/\s+—\s+/);
      dentro = nome.toLowerCase().startsWith(SEZIONE_CONTROLLI.toLowerCase());
      parte = dellaParte;
      ingresso = null;
      continue;
    }
    if (!dentro) continue;
    const titolo = /^###\s+(.+?)\s*$/.exec(riga);
    if (titolo) { ingresso = titolo[1]; continue; }
    const m = /^\s*[-*]\s+([^:]{3,60}):\s*(presente|assente)\b([^—]*)—\s*(.*)$/i.exec(pulisci(riga));
    if (!m || !ingresso) continue;
    const resto = m[4];
    celle.push({
      parte, ingresso, controllo: m[1].trim(), stato: m[2].toLowerCase(), dove: m[3].trim() || null,
      nota: resto.replace(/\s*—\s*`[^`]+:\d+[^—]*$/, '').trim(),
      ancore: ancoreDi(resto).map((a) => a.posizione),
      verificata: /\[(vera|corretta)\]\s*$/.test(riga),
    });
  }
  return celle;
}

/** Per ogni controllo: dove c'è, dove manca. È un'asimmetria quando valgono entrambe le cose. */
export function matrice(celle) {
  const controlli = [...new Set(celle.map((c) => c.controllo))];
  return controlli.map((controllo) => {
    const sue = celle.filter((c) => c.controllo === controllo);
    const presenti = sue.filter((c) => c.stato === 'presente');
    const assenti = sue.filter((c) => c.stato === 'assente');
    return { controllo, presenti, assenti, asimmetrico: presenti.length > 0 && assenti.length > 0 };
  });
}

export function comeMarkdown(funzionalita, righe) {
  const asimmetrie = righe.reduce((n, r) => n + (r.asimmetrico ? r.assenti.length : 0), 0);
  const nome = (c) => `${c.ingresso}${c.parte ? ` (${c.parte})` : ''}`;
  const testo = [
    `# Controlli in ingresso — ${funzionalita}`,
    '',
    `Ricavato dal manoscritto senza modelli. ${righe.length} controlli · ${righe.reduce((n, r) => n + r.presenti.length + r.assenti.length, 0)} celle · ${asimmetrie} celle "assente" su controlli che un'altra strada applica.`,
    '',
    'Un\'asimmetria non è ancora un buco: può essere voluta. Dice dove una strada controlla e la gemella no.',
    '`(non verificata)` = la frase del manoscritto non è stata confermata dal verificatore.',
    '',
  ];
  for (const r of righe) {
    testo.push(`## ${r.controllo}${r.asimmetrico ? '' : r.assenti.length ? ' — assente ovunque' : ' — presente ovunque'}`, '');
    if (r.presenti.length) testo.push('**Presente in:**', ...r.presenti.map((c) => `- ${nome(c)} — ${c.nota}${c.verificata ? '' : ' (non verificata)'} — ${c.ancore.map((a) => `\`${a}\``).join(', ')}`), '');
    if (r.assenti.length) testo.push('**Assente in:**', ...r.assenti.map((c) => `- ${nome(c)}${c.dove ? ` (${c.dove})` : ''} — ${c.nota}${c.verificata ? '' : ' (non verificata)'} — ${c.ancore.map((a) => `\`${a}\``).join(', ')}`), '');
  }
  return testo.join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const repo = resolve(argv.includes('--repo') ? argv[argv.indexOf('--repo') + 1] : process.cwd());
  const funzionalita = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--repo');
  const celle = leggiControlli(readFileSync(join(repo, '.manoscritto', 'funzionalita', `${funzionalita}.md`), 'utf8'));
  const righe = matrice(celle);
  if (argv.includes('--json')) console.log(JSON.stringify(righe, null, 1));
  else {
    mkdirSync(join(repo, '.manoscritto', 'controlli'), { recursive: true });
    const file = join(repo, '.manoscritto', 'controlli', `${funzionalita}.md`);
    writeFileSync(file, comeMarkdown(funzionalita, righe), 'utf8');
    console.log(`punti di ingresso: ${new Set(celle.map((c) => `${c.parte}|${c.ingresso}`)).size} · celle: ${celle.length} (presente ${celle.filter((c) => c.stato === 'presente').length}, assente ${celle.filter((c) => c.stato === 'assente').length})`);
    for (const r of righe) console.log(`  ${r.controllo.padEnd(38)} presente ${String(r.presenti.length).padStart(2)} · assente ${String(r.assenti.length).padStart(2)}${r.asimmetrico ? '  ← asimmetrico' : ''}`);
    console.log(file);
  }
}
