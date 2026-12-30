#!/usr/bin/env node
// giudice — abbina i punti di un banco di prova ai rilievi di un sistema, con la stessa regola per tutti i sistemi.
// Serve a togliere dal confronto la lettura di chi ha costruito il sistema. Il giudice è un modello, in un processo
// separato e senza strumenti; non sa quale sistema ha prodotto i rilievi. Resta un giudizio da confermare a campione.
//
// Uso: node eval/giudice.mjs --banco <file.md> --punti "BC-1,BC-2,…" --rilievi <file.json> --uscita <file.json>
// `rilievi` è un elenco JSON; di ogni voce si usano titolo, descrizione, ancore (ed eventuali impronta e stato).

import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const argv = process.argv.slice(2);
const opz = {};
for (let i = 0; i < argv.length; i += 2) opz[argv[i].replace(/^--/, '')] = argv[i + 1];
const voluti = opz.punti.split(',').map((p) => p.trim());
const punti = [];
for (const riga of readFileSync(opz.banco, 'utf8').split(/\r?\n/)) {
  const celle = riga.split('|').slice(1, -1).map((c) => c.trim());
  if (celle.length >= 3 && voluti.includes(celle[0])) punti.push({ id: celle[0], testo: celle.slice(1).join(' | ') });
}
const rilievi = JSON.parse(readFileSync(opz.rilievi, 'utf8')).map((r, i) => ({ id: `R${i + 1}`, ...r }));

const richiesta = [
  'Sei un giudice. Hai due elenchi sullo stesso codice.',
  '',
  'ELENCO A: punti trovati da una revisione di riferimento. Ogni punto dice quale controllo esiste in un posto e manca in un altro, o quale difetto c\'è.',
  'ELENCO B: rilievi trovati da un altro revisore.',
  '',
  'Per ogni punto di A di\' quali rilievi di B descrivono LO STESSO fatto: lo stesso controllo mancante o lo stesso difetto, nello stesso punto di ingresso.',
  'Stesso file non basta. Un rilievo che parla di un difetto vicino ma diverso non conta. Un rilievo che copre solo una parte del punto conta come "parziale".',
  'Nel dubbio rispondi che non c\'è corrispondenza.',
  '',
  'Rispondi con una riga JSON per ogni punto di A, nello stesso ordine, e nient\'altro:',
  '{"punto":"<id>","pieni":["R3"],"parziali":["R7"],"nota":"<una riga>"}',
  '',
  '## ELENCO A',
  '', ...punti.map((p) => `- ${p.id}: ${p.testo}`),
  '',
  '## ELENCO B',
  '', ...rilievi.map((r) => `- ${r.id}: ${r.titolo} — ${String(r.descrizione).slice(0, 600)} — righe: ${(r.ancore ?? []).join(', ')}`),
].join('\n');

const cartella = mkdtempSync(join(tmpdir(), 'manoscritto-giudice-'));
const p = spawnSync('claude -p --model opus --tools "" --strict-mcp-config --setting-sources local --no-session-persistence --output-format json', { shell: true, cwd: cartella, input: richiesta, encoding: 'utf8', timeout: 900000, maxBuffer: 64 * 1024 * 1024 });
rmSync(cartella, { recursive: true, force: true });
const j = JSON.parse(p.stdout.slice(p.stdout.indexOf('{')));
const righe = [];
for (const m of String(j.result).matchAll(/\{[^{}\n]*"punto"[^{}\n]*\}/g)) { try { righe.push(JSON.parse(m[0])); } catch { /* riga non leggibile */ } }
const perId = Object.fromEntries(rilievi.map((r) => [r.id, r]));
const esito = punti.map((pt) => {
  const r = righe.find((x) => x.punto === pt.id) ?? { pieni: [], parziali: [], nota: 'nessuna risposta del giudice' };
  const descrivi = (ids) => (ids ?? []).filter((id) => perId[id]).map((id) => ({ id, impronta: perId[id].impronta ?? null, stato: perId[id].stato ?? null, titolo: perId[id].titolo }));
  return { punto: pt.id, pieni: descrivi(r.pieni), parziali: descrivi(r.parziali), nota: r.nota ?? '' };
});
writeFileSync(opz.uscita, JSON.stringify({ costo_usd: j.total_cost_usd, punti: punti.length, rilievi: rilievi.length, esito }, null, 1), 'utf8');
const conPieno = esito.filter((e) => e.pieni.length).length;
const soloParziale = esito.filter((e) => !e.pieni.length && e.parziali.length).length;
console.log(`punti ${punti.length} · rilievi ${rilievi.length} · con corrispondenza piena ${conPieno} · solo parziale ${soloParziale} · nessuna ${punti.length - conPieno - soloParziale} · ${j.total_cost_usd?.toFixed(2)} USD`);
for (const e of esito) console.log(`${e.punto.padEnd(6)} ${e.pieni.map((x) => x.id).join(',').padEnd(10)} ${e.parziali.length ? `(parz. ${e.parziali.map((x) => x.id).join(',')})` : ''}`.trimEnd());
