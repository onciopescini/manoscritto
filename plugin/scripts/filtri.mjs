// filtri — i passaggi deterministici tra i rilievi dei goldfish e i buchi mostrati al founder (master §5.5, §8).
// Nessun modello: impronta, deduplica, gravità dalla marcatura, confronto con il backlog.
// (In §8 sono elencati come script separati: qui stanno in un modulo solo, usato da `scansiona.mjs`.)

import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { ancoreDi } from './lib/manoscritto.mjs';
import { leggiFiltrato } from './filtro-segreti.mjs';
import { sezioniDi } from './controlla-intento.mjs';

export const LIVELLI = ['bassa', 'media', 'alta'];
const ancora = (grezza) => ancoreDi(`\`${String(grezza).replace(/`/g, '')}\``)[0];

// ---------------------------------------------------------------------------------------------
// Impronta (§8.3): non usa i numeri di riga, che si spostano.
// ---------------------------------------------------------------------------------------------

export function impronta(funzionalita, tipoDifetto, simbolo) {
  const pulito = String(simbolo).trim().replace(/\(\)\s*$/, '');
  return createHash('sha256').update(`${funzionalita}|${tipoDifetto}|${pulito}`).digest('hex').slice(0, 12);
}

// ---------------------------------------------------------------------------------------------
// Deduplica: stessa impronta = stesso buco. Come ultimo passo, due rilievi che citano le stesse righe.
// ---------------------------------------------------------------------------------------------

const VICINANZA = 5; // righe: due ancore sullo stesso file entro questa distanza parlano dello stesso punto

// Due rilievi parlano dello stesso punto se TUTTE le ancore di uno sono vicine a un'ancora dell'altro.
// (Con "basta un'ancora in comune" due rilievi diversi che confrontano più strade venivano uniti: trovato il 18/11.)
function siToccano(a, b) {
  const vicine = (x, y) => x.percorso === y.percorso && x.da <= y.a + VICINANZA && y.da <= x.a + VICINANZA;
  const dentro = (piccolo, grande) => piccolo.length > 0 && piccolo.every((x) => grande.some((y) => vicine(x, y)));
  const [aa, bb] = [a.ancore.map(ancora).filter(Boolean), b.ancore.map(ancora).filter(Boolean)];
  return dentro(aa, bb) || dentro(bb, aa);
}

/** @returns buchi: il rilievo più grave di ogni gruppo, con `impronta`, `lenti` e gli altri rilievi uniti in `uniti`. */
export function deduplica(rilievi) {
  const ordine = (r) => LIVELLI.indexOf(r.gravita_proposta) * 10 + LIVELLI.indexOf(r.confidenza);
  const ordinati = rilievi.map((r) => ({ ...r, impronta: impronta(r.funzionalita, r.tipo_difetto, r.simbolo) })).sort((a, b) => ordine(b) - ordine(a));
  const buchi = [];
  for (const r of ordinati) {
    const stesso = buchi.find((b) => b.impronta === r.impronta) ?? buchi.find((b) => siToccano(b, r));
    if (!stesso) { buchi.push({ ...r, lenti: [r.lente], uniti: [] }); continue; }
    if (!stesso.lenti.includes(r.lente)) stesso.lenti.push(r.lente);
    stesso.uniti.push({ lente: r.lente, titolo: r.titolo, impronta: r.impronta, per: stesso.impronta === r.impronta ? 'impronta' : 'stesse righe' });
  }
  return buchi;
}

// ---------------------------------------------------------------------------------------------
// Gravità (§8.6): la decide ciò che il codice tocca; il revisore può alzarla di un solo livello.
// ---------------------------------------------------------------------------------------------

/** La marcatura scritta in intento.md: [{ elemento, tipo, marcatura: [...] }]. */
export function leggiMarcatura(intento) {
  const voci = [];
  for (const [titolo, righe] of sezioniDi(intento)) {
    if (!titolo.toLowerCase().startsWith('marcatura')) continue;
    for (const riga of righe) {
      const celle = riga.split('|').slice(1, -1).map((c) => c.trim().replace(/`/g, ''));
      if (celle.length < 3 || !celle[0] || celle[0] === 'Elemento' || /^-+$/.test(celle[0])) continue;
      voci.push({ elemento: celle[0], tipo: celle[1], marcatura: celle[2].split(',').map((m) => m.trim()).filter(Boolean) });
    }
  }
  return voci;
}

const INDIRETTI = ['fatto-falso', 'test-che-non-fallisce', 'promessa-non-costruita']; // non rompono da soli un flusso dell'utente
const parolaIntera = (testo, parola) => new RegExp(`(^|[^A-Za-z0-9_])${parola.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-z0-9_]|$)`).test(testo);

/** Gli elementi marcati che un rilievo tocca: una function per percorso, una tabella o una funzione del database per nome. */
export function elementiToccati(repo, rilievo, marcatura, { margine = 3, cache = new Map() } = {}) {
  const toccati = new Map();
  let testo = `${rilievo.simbolo}\n`;
  for (const a of rilievo.ancore.map(ancora).filter(Boolean)) {
    for (const m of marcatura) if (m.tipo === 'function' && a.percorso.includes(`/${m.elemento}/`)) toccati.set(m.elemento, m);
    if (!repo) continue;
    if (!cache.has(a.percorso)) { const l = leggiFiltrato(repo, a.percorso); cache.set(a.percorso, l.escluso ? [] : l.testo.split('\n')); }
    testo += cache.get(a.percorso).slice(Math.max(0, a.da - 1 - margine), a.a + margine).join('\n') + '\n';
  }
  for (const m of marcatura) if ((m.tipo === 'tabella' || m.tipo === 'rpc') && parolaIntera(testo, m.elemento)) toccati.set(m.elemento, m);
  return [...toccati.values()];
}

/** @returns {{ gravita, base, tocca: string[], nota: string }} */
export function gravita(rilievo, toccati) {
  const marcature = [...new Set(toccati.flatMap((t) => t.marcatura))];
  const base = marcature.length ? 'alta' : INDIRETTI.includes(rilievo.tipo_difetto) ? 'bassa' : 'media';
  const proposta = LIVELLI.includes(rilievo.gravita_proposta) ? rilievo.gravita_proposta : base;
  const alzata = LIVELLI.indexOf(proposta) > LIVELLI.indexOf(base);
  const finale = alzata ? LIVELLI[LIVELLI.indexOf(base) + 1] : base;
  const perche = marcature.length ? `tocca ${marcature.join(', ')} (${toccati.map((t) => t.elemento).slice(0, 4).join(', ')})` : 'non tocca elementi marcati';
  return { gravita: finale, base, tocca: marcature, nota: alzata ? `${perche}; alzata di un livello dal revisore: ${rilievo.motivazione_gravita}` : perche };
}

// ---------------------------------------------------------------------------------------------
// Confronto con il backlog (§8.5)
// ---------------------------------------------------------------------------------------------

/** I file di backlog dichiarati in intento.md. */
export function fileDiBacklog(intento) {
  const file = [];
  for (const [titolo, righe] of sezioniDi(intento)) {
    if (!titolo.toLowerCase().startsWith('backlog')) continue;
    for (const riga of righe) { const m = /^\s*-\s+`?([^`:]+?)`?\s*:/.exec(riga); if (m) file.push(m[1].trim()); }
  }
  return file;
}

/** Una voce di backlog è una riga di elenco o di tabella abbastanza lunga da dire qualcosa. */
export function vociDiBacklog(repo, percorsi) {
  const voci = [];
  for (const percorso of percorsi) {
    const assoluto = join(resolve(repo), percorso);
    if (!existsSync(assoluto)) continue;
    const separatore = (r) => /^\s*\|[\s|:-]+\|\s*$/.test(r ?? '');
    readFileSync(assoluto, 'utf8').split(/\r?\n/).forEach((riga, i, tutte) => {
      if (riga.length < 40 || !/^\s*(\d+\.|[-*]|\|)\s*\S/.test(riga) || separatore(riga)) return;
      if (separatore(tutte[i + 1])) return; // l'intestazione di una tabella non è una voce
      const numero = /^\s*(\d+)\.\s/.exec(riga)?.[1] ?? /^\|\s*(\d+)\s*\|/.exec(riga)?.[1] ?? null;
      voci.push({ file: percorso, riga: i + 1, numero, testo: riga });
    });
  }
  return voci;
}

const VUOTE = new Set(['quando', 'senza', 'viene', 'ancora', 'dopo', 'prima', 'anche', 'sopra', 'sotto', 'della', 'delle', 'degli', 'nella', 'essere', 'questo', 'questa', 'rimborso', 'rimborsi', 'prenotazione', 'pagamento', 'utente', 'codice', 'riga', 'resta', 'parte', 'invece', 'tutti', 'tutte', 'sempre', 'stesso', 'stessa']);
const GENERICI = new Set(['status', 'error', 'data', 'result', 'response', 'payload', 'amount', 'booking', 'payment', 'refund', 'user', 'admin', 'supabase', 'stripe', 'handler', 'index']);

export function indiziDi(buco) {
  const percorsi = buco.ancore.map(ancora).filter(Boolean).map((a) => a.percorso);
  const cartelle = percorsi.map((p) => /\/functions\/([^/]+)\//.exec(p)?.[1]).filter((c) => c && !c.startsWith('_'));
  const nomi = percorsi.map((p) => p.split('/').pop().replace(/\.[a-z]+$/, '')).filter((n) => n.length >= 6 && !GENERICI.has(n.toLowerCase()));
  const simbolo = String(buco.simbolo).trim();
  const parole = [...new Set(String(buco.titolo).toLowerCase().match(/[a-zà-ù_]{6,}/g) ?? [])].filter((p) => !VUOTE.has(p));
  return {
    simbolo: simbolo.length >= 6 && !GENERICI.has(simbolo.toLowerCase()) ? simbolo : null,
    file: [...new Set([...cartelle, ...nomi])],
    parole,
  };
}

export const SOGLIA_TRACCIATO = 6;
export const SOGLIA_AMBIGUO = 3;

/**
 * Cerca il buco tra le voci del backlog.
 * @returns {{ esito: 'tracciato'|'ambiguo'|'nuovo', punteggio, riferimento: string|null, candidate: Array }}
 */
export function confrontaBacklog(buco, voci) {
  const indizi = indiziDi(buco);
  const valutate = voci.map((v) => {
    const testo = v.testo.toLowerCase();
    const haSimbolo = indizi.simbolo && v.testo.includes(indizi.simbolo) ? 3 : 0;
    const diFile = Math.min(4, indizi.file.filter((f) => v.testo.includes(f)).length * 2);
    const diParole = Math.min(3, indizi.parole.filter((p) => testo.includes(p)).length);
    return { ...v, punteggio: haSimbolo + diFile + diParole };
  }).filter((v) => v.punteggio >= SOGLIA_AMBIGUO).sort((a, b) => b.punteggio - a.punteggio);
  const migliore = valutate[0];
  const rif = (v) => `${v.file}:${v.riga}${v.numero ? ` (voce ${v.numero})` : ''}`;
  if (!migliore) return { esito: 'nuovo', punteggio: 0, riferimento: null, candidate: [] };
  const candidate = valutate.slice(0, 3).map((v) => ({ riferimento: rif(v), punteggio: v.punteggio, testo: v.testo.slice(0, 400) }));
  return { esito: migliore.punteggio >= SOGLIA_TRACCIATO ? 'tracciato' : 'ambiguo', punteggio: migliore.punteggio, riferimento: rif(migliore), candidate };
}
