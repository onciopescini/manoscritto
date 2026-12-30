#!/usr/bin/env node
// controlla-intento — verifica che un intento.md rispetti il formato e i criteri di qualità (master §5.1, §7.1).
// Non chiama nessun modello: controlla la forma, non il contenuto.
//
// Uso: node controlla-intento.mjs <intento.md> [--repo <cartella>] [--json]
// Esce con 0 se non ci sono errori (gli avvisi non bloccano), con 1 se ce ne sono.

import { readFileSync, existsSync } from 'node:fs';
import { resolve, join, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SEZIONI = ['Scopo', 'Utenti e ruoli', 'Regole ferree', 'Principi', 'Marcatura', 'Backlog', 'Fuori perimetro'];
export const MARCATURE = ['soldi', 'dati', 'accessi'];
export const MASSIMO_REGOLE = 10;

const segnaposto = (testo) => /<[^>\n]+>/.test(testo);

/** Divide il documento in sezioni `## Titolo` → righe del corpo. */
export function sezioniDi(testo) {
  const sezioni = new Map();
  let corrente = null;
  for (const riga of testo.replace(/\r\n/g, '\n').split('\n')) {
    const titolo = /^##\s+(.+?)\s*$/.exec(riga);
    if (titolo) {
      corrente = titolo[1];
      sezioni.set(corrente, []);
    } else if (corrente) sezioni.get(corrente).push(riga);
  }
  return sezioni;
}

const trova = (sezioni, nome) => {
  for (const [titolo, righe] of sezioni) if (titolo.toLowerCase().startsWith(nome.toLowerCase())) return righe;
  return null;
};

/**
 * @returns {{ errori: string[], avvisi: string[], riepilogo: object }}
 */
export function controllaIntento(testo, { repo = null } = {}) {
  const errori = [];
  const avvisi = [];
  const righe = testo.replace(/\r\n/g, '\n').split('\n');
  const sezioni = sezioniDi(testo);

  if (!/^#\s+Intento\s+—\s+\S/.test(righe[0] ?? '')) errori.push('La prima riga deve essere "# Intento — <nome app>".');
  else if (segnaposto(righe[0])) errori.push('Il nome dell\'app è ancora un segnaposto.');

  const testata = righe.slice(0, 6).find((r) => /^Aggiornato:/.test(r));
  if (!testata) errori.push('Manca la riga "Aggiornato: <data> · confermato da: <founder>".');
  else if (segnaposto(testata)) avvisi.push('La riga "Aggiornato" ha ancora segnaposto: il founder non ha confermato.');

  for (const nome of SEZIONI) if (!trova(sezioni, nome)) errori.push(`Manca la sezione "## ${nome}".`);

  // Scopo
  const scopo = (trova(sezioni, 'Scopo') ?? []).filter((r) => r.trim());
  if (trova(sezioni, 'Scopo') && (scopo.length === 0 || scopo.some(segnaposto))) errori.push('Lo scopo è vuoto o è ancora un segnaposto.');

  // Utenti e ruoli
  const ruoli = (trova(sezioni, 'Utenti e ruoli') ?? []).filter((r) => /^\s*-\s+\S/.test(r) && !segnaposto(r));
  if (trova(sezioni, 'Utenti e ruoli') && ruoli.length === 0) errori.push('Serve almeno un ruolo in "Utenti e ruoli".');

  // Regole ferree
  const regole = [];
  for (const riga of trova(sezioni, 'Regole ferree') ?? []) {
    const m = /^\s*-\s+RF-(\d+):\s*(.*)$/.exec(riga);
    if (m) regole.push({ numero: Number(m[1]), testo: m[2] });
    else if (/^\s*-\s+\S/.test(riga)) errori.push(`Regola ferrea senza identificativo "RF-n:": ${riga.trim().slice(0, 60)}`);
  }
  if (trova(sezioni, 'Regole ferree')) {
    if (regole.length === 0) errori.push('Serve almeno una regola ferrea.');
    if (regole.length > MASSIMO_REGOLE) errori.push(`Le regole ferree sono ${regole.length}: il massimo è ${MASSIMO_REGOLE}. Le altre vanno tra i principi.`);
    const numeri = regole.map((r) => r.numero);
    if (new Set(numeri).size !== numeri.length) errori.push('Due regole ferree hanno lo stesso numero.');
    for (const regola of regole) {
      const [affermazione, ...resto] = regola.testo.split(/·\s*idea di test:/i);
      const idea = resto.join('').trim();
      if (!affermazione.trim() || segnaposto(affermazione)) errori.push(`RF-${regola.numero}: manca l'affermazione.`);
      if (!idea || segnaposto(idea)) errori.push(`RF-${regola.numero}: manca "· idea di test: ...".`);
      if (/\b(dovrebbe|dovrebbero|possibilmente|di norma|in genere|quando possibile)\b/i.test(affermazione)) {
        avvisi.push(`RF-${regola.numero}: contiene una parola vaga ("dovrebbe", "di norma"…). Una regola ferrea è una frase che un test può smentire.`);
      }
    }
  }

  // Principi
  const principi = (trova(sezioni, 'Principi') ?? []).filter((r) => /^\s*-\s+P-\d+:\s*\S/.test(r) && !segnaposto(r));

  // Marcatura
  const marcati = [];
  for (const riga of trova(sezioni, 'Marcatura') ?? []) {
    if (!/^\s*\|/.test(riga)) continue;
    const celle = riga.split('|').slice(1, -1).map((c) => c.trim());
    if (celle.length < 3 || /^-+$/.test(celle[0].replace(/[:\s]/g, '')) || celle[0].toLowerCase() === 'elemento') continue;
    const [elemento, tipo, marcatura] = celle;
    const valori = marcatura.split(/[,/]/).map((v) => v.trim().toLowerCase()).filter(Boolean);
    const sbagliati = valori.filter((v) => !MARCATURE.includes(v));
    if (!elemento || !tipo) errori.push(`Marcatura: riga incompleta (${riga.trim().slice(0, 60)}).`);
    else if (valori.length === 0 || sbagliati.length) errori.push(`Marcatura di "${elemento}": usa solo ${MARCATURE.join(', ')} (trovato: "${marcatura}").`);
    else marcati.push({ elemento: elemento.replace(/`/g, ''), tipo, marcatura: valori });
  }
  if (trova(sezioni, 'Marcatura')) {
    if (marcati.length === 0) errori.push('La marcatura non ha nessuna riga valida.');
    else if (!marcati.some((m) => m.marcatura.includes('soldi'))) avvisi.push('Nessun elemento è marcato "soldi": se l\'app tocca pagamenti, la marcatura è incompleta.');
    const doppi = marcati.map((m) => `${m.tipo}:${m.elemento}`.toLowerCase()).filter((v, i, a) => a.indexOf(v) !== i);
    if (doppi.length) avvisi.push(`Marcatura: elementi ripetuti (${[...new Set(doppi)].join(', ')}).`);
  }

  // Backlog
  const backlog = [];
  for (const riga of trova(sezioni, 'Backlog') ?? []) {
    const m = /^\s*-\s+`?([^`:]+?)`?\s*:\s*(.*)$/.exec(riga);
    if (m && !segnaposto(riga)) backlog.push({ percorso: m[1].trim(), come: m[2].trim() });
  }
  if (trova(sezioni, 'Backlog') && backlog.length === 0) avvisi.push('Nessun file di backlog indicato: tutti i buchi risulteranno "nuovi".');
  if (repo) {
    for (const voce of backlog) {
      const assoluto = isAbsolute(voce.percorso) ? voce.percorso : join(resolve(repo), voce.percorso);
      if (!existsSync(assoluto)) errori.push(`Backlog: il file "${voce.percorso}" non esiste nel repo.`);
    }
  }

  // Fuori perimetro
  const fuori = (trova(sezioni, 'Fuori perimetro') ?? []).filter((r) => /^\s*-\s+\S/.test(r) && !segnaposto(r));
  if (trova(sezioni, 'Fuori perimetro') && fuori.length === 0) avvisi.push('"Fuori perimetro" è vuoto: va bene solo se davvero non c\'è nulla da escludere.');

  return {
    errori,
    avvisi,
    riepilogo: {
      ruoli: ruoli.length, regole_ferree: regole.length, principi: principi.length,
      marcati: marcati.length,
      per_marcatura: Object.fromEntries(MARCATURE.map((m) => [m, marcati.filter((x) => x.marcatura.includes(m)).length])),
      backlog: backlog.length, fuori_perimetro: fuori.length,
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const json = argv.includes('--json');
  const iRepo = argv.indexOf('--repo');
  const repo = iRepo >= 0 ? argv[iRepo + 1] : null;
  const file = argv.find((a, i) => !a.startsWith('--') && i !== iRepo + 1);
  if (!file) {
    console.error('uso: controlla-intento.mjs <intento.md> [--repo <cartella>] [--json]');
    process.exitCode = 64;
  } else if (!existsSync(file)) {
    console.error(`controlla-intento: non trovo ${file}`);
    process.exitCode = 1;
  } else {
    const esito = controllaIntento(readFileSync(file, 'utf8'), { repo });
    if (json) console.log(JSON.stringify(esito, null, 2));
    else {
      const r = esito.riepilogo;
      console.log(`ruoli ${r.ruoli} · regole ferree ${r.regole_ferree} · principi ${r.principi} · elementi marcati ${r.marcati} ` +
        `(soldi ${r.per_marcatura.soldi}, dati ${r.per_marcatura.dati}, accessi ${r.per_marcatura.accessi}) · backlog ${r.backlog}`);
      for (const e of esito.errori) console.log(`ERRORE  ${e}`);
      for (const a of esito.avvisi) console.log(`avviso  ${a}`);
      console.log(esito.errori.length ? `NON VALIDO: ${esito.errori.length} errori` : 'VALIDO');
    }
    process.exitCode = esito.errori.length ? 1 : 0;
  }
}
