// Lettura di un file `funzionalita/<nome>.md` (formato in docs/formati.md, §7.2).
//
// Convenzione che rende il manoscritto verificabile da uno script:
//   - una "frase" è una riga di elenco (`- …` oppure `1. …`) dentro una sezione `## …`;
//   - un'"ancora" è `percorso:riga` o `percorso:riga-riga` tra backtick, seguita dal simbolo tra backtick:
//         `supabase/functions/x/handler.ts:58-62` `computeHostRefund`
//   - il percorso è sempre intero e relativo al repo;
//   - in fondo alla riga può esserci l'esito della verifica: [vera] [corretta] [non verificato].

import { createHash } from 'node:crypto';

export const SEZIONE_CONTROLLI = 'Controlli in ingresso'; // per ogni punto di ingresso un elenco fisso: il controllo c'è (e dove) oppure è assente
export const SEZIONI_CODICE = ['Punti di ingresso', SEZIONE_CONTROLLI, 'Flusso', 'Dati letti e scritti', 'Stati e transizioni', 'Chiamate esterne', 'Casi gestiti'];
export const SEZIONE_PROMESSE = 'Decisioni e promesse trovate';
export const MARCHE = ['vera', 'corretta', 'non verificato'];

const RE_MARCA = /\s*\[(vera|corretta|non verificato|falsa|non verificabile)\]\s*$/;
const RE_ELENCO = /^\s*(?:[-*]|\d+\.)\s+\S/;
const RE_ANCORA = /`([A-Za-z0-9_.@()\[\]\-]+(?:\/[A-Za-z0-9_.@()\[\]\-]+)*):(\d+)(?:-(\d+))?`(?:\s*`([^`\n]+)`)?/g;
// Un percorso ha almeno una lettera e almeno un punto o una barra: così `10:30` e `localhost:3000` non sono ancore.
const sembraPercorso = (p) => /[A-Za-z]/.test(p) && /[./]/.test(p);
const RE_ABBREVIATA = /`:\d+(?:-\d+)?`/;
const DOCUMENTO = /\.(md|mdx|txt)$/i;

export const idFrase = (sezione, testo) =>
  createHash('sha1').update(`${sezione}|${testo.replace(/\s+/g, ' ').trim()}`).digest('hex').slice(0, 10);

/** Estrae le ancore da una riga. */
export function ancoreDi(riga) {
  const ancore = [];
  for (const m of riga.matchAll(RE_ANCORA)) {
    if (!sembraPercorso(m[1])) continue;
    const da = Number(m[2]);
    const a = m[3] ? Number(m[3]) : da;
    ancore.push({ percorso: m[1], da, a, simbolo: m[4] ? m[4].trim() : null, posizione: `${m[1]}:${m[2]}${m[3] ? `-${m[3]}` : ''}` });
  }
  return ancore;
}

/**
 * @returns {{ righe: string[], nome: string, frasi: Array<{id, riga, sezione, testo, marca, ancore, problemi}> }}
 * `riga` è l'indice (da 1) della riga nel file. `problemi` segnala ciò che il formato vieta.
 */
export function leggiManoscritto(testo) {
  const righe = testo.replace(/\r\n/g, '\n').split('\n');
  const frasi = [];
  let sezione = null;
  let inCodice = false;
  righe.forEach((riga, i) => {
    if (/^\s*```/.test(riga)) { inCodice = !inCodice; return; }
    if (inCodice) return;
    const titolo = /^##\s+(.+?)\s*$/.exec(riga);
    if (titolo) { sezione = titolo[1]; return; }
    if (!sezione || !RE_ELENCO.test(riga)) return;

    const marca = RE_MARCA.exec(riga)?.[1] ?? null;
    const pulita = riga.replace(RE_MARCA, '');
    const ancore = ancoreDi(pulita);
    const diCodice = SEZIONI_CODICE.some((s) => sezione.toLowerCase().startsWith(s.toLowerCase()));
    const diPromesse = sezione.toLowerCase().startsWith(SEZIONE_PROMESSE.toLowerCase());
    if (!diCodice && !diPromesse && ancore.length === 0) return; // es. un elenco dentro "Scopo": non è un'affermazione sul codice

    const problemi = [];
    if (ancore.length === 0) problemi.push('senza-ancora');
    if (RE_ABBREVIATA.test(pulita)) problemi.push('ancora-abbreviata');
    if (ancore.some((a) => !a.simbolo && !DOCUMENTO.test(a.percorso))) problemi.push('senza-simbolo');
    frasi.push({ id: idFrase(sezione, pulita), riga: i + 1, sezione, testo: pulita, marca, ancore, problemi });
  });
  const nome = (/^#\s+(.+?)\s*$/.exec(righe[0] ?? '')?.[1] ?? '').trim();
  return { righe, nome, frasi };
}

/** Riscrive la riga `Verifica fatti: …` in testa al file (la crea sotto la riga `Famiglia:` se manca). */
export function conRiepilogo(righe, { frasi, vere, corrette, nonVerificate }) {
  const riga = `Verifica fatti: ${frasi} frasi · ${vere} vere · ${corrette} corrette · ${nonVerificate} non verificate`;
  const copia = [...righe];
  const i = copia.findIndex((r, n) => n < 8 && /^Verifica fatti:/.test(r));
  if (i >= 0) copia[i] = riga;
  else {
    const dopo = copia.findIndex((r, n) => n < 8 && /^Famiglia:/.test(r));
    copia.splice(dopo >= 0 ? dopo + 1 : 1, 0, riga);
  }
  return copia;
}
