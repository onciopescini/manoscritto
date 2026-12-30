#!/usr/bin/env node
// verifica-frasi — la parte deterministica della verifica delle frasi (master §5.3, passi 2 e 3).
// Il giudizio "vera / falsa / non verificabile" lo dà un modello piccolo; questo script gli prepara il materiale,
// raccoglie i verdetti, tiene il conto dei giri di correzione e scrive gli esiti nel manoscritto.
//
//   pacchetti <manoscritto> --repo R [--dimensione 20]   prepara i file da far leggere al verificatore
//   applica   <manoscritto> --repo R <verdetti.json>...  registra i verdetti; elenca le frasi da correggere
//   correggi  <manoscritto> --repo R <correzioni.json>   sostituisce le frasi corrette dall'elefante (un giro in più)
//   chiudi    <manoscritto> --repo R                     scrive [vera] [corretta] [non verificato] e il riepilogo
//
// Stato e pacchetti stanno in <repo>/.manoscritto/.cache/verifica/<nome del file>/.

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { resolve, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leggiFiltrato } from './filtro-segreti.mjs';
import { leggiManoscritto, conRiepilogo, idFrase } from './lib/manoscritto.mjs';
import { verificaManoscritto, TOLLERANZA } from './verifica-ancore.mjs';

export const GIRI_MASSIMI = 2; // correzioni dell'elefante per frase (master §5.3)
export const ESITI = ['vera', 'falsa', 'non verificabile'];

const cartella = (repo, manoscritto) => join(resolve(repo), '.manoscritto', '.cache', 'verifica', basename(manoscritto, '.md'));

export function leggiStato(repo, manoscritto) {
  const file = join(cartella(repo, manoscritto), 'stato.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { frasi: {} };
}
function scriviStato(repo, manoscritto, stato) {
  mkdirSync(cartella(repo, manoscritto), { recursive: true });
  writeFileSync(join(cartella(repo, manoscritto), 'stato.json'), JSON.stringify(stato, null, 2), 'utf8');
}

/** Le frasi che il verificatore deve ancora giudicare: ancore tutte valide e nessun verdetto. */
export function daVerificare(repo, testo, stato) {
  const rapporto = verificaManoscritto(repo, testo);
  const { frasi } = leggiManoscritto(testo);
  return frasi.filter((f) => {
    const ancore = rapporto.frasi.find((r) => r.id === f.id);
    return ancore.esito === 'ancora-ok' && !stato.frasi[f.id]?.verdetto;
  });
}

function righeCitate(repo, ancora, margine, cache) {
  if (!cache.has(ancora.percorso)) cache.set(ancora.percorso, leggiFiltrato(repo, ancora.percorso).testo.split('\n'));
  const righe = cache.get(ancora.percorso);
  const da = Math.max(1, ancora.da - margine);
  const a = Math.min(righe.length, ancora.a + margine);
  const corpo = [];
  for (let n = da; n <= a; n++) corpo.push(`${String(n).padStart(5)} | ${righe[n - 1]}`);
  return corpo.join('\n');
}

/** Scrive i pacchetti e restituisce i loro percorsi. */
export function preparaPacchetti(repo, manoscritto, { dimensione = 20, margine = TOLLERANZA } = {}) {
  const testo = readFileSync(manoscritto, 'utf8');
  const stato = leggiStato(repo, manoscritto);
  const frasi = daVerificare(repo, testo, stato);
  const dir = cartella(repo, manoscritto);
  mkdirSync(dir, { recursive: true });
  for (const vecchio of readdirSync(dir)) if (/^(pacchetto-\d+\.md|verdetti-\d+\.json)$/.test(vecchio)) rmSync(join(dir, vecchio));

  const cache = new Map();
  const file = [];
  for (let i = 0; i < frasi.length; i += dimensione) {
    const gruppo = frasi.slice(i, i + dimensione);
    const numero = String(i / dimensione + 1).padStart(2, '0');
    const parti = [
      `# Pacchetto di verifica ${numero} — ${basename(manoscritto, '.md')}`,
      '',
      `Contiene ${gruppo.length} frasi. Per ognuna: la frase, poi le righe di codice a cui rimanda (numero di riga | testo).`,
      'Rispondi con una riga JSON per frase, e nient\'altro:',
      '{"id":"<id della frase>","esito":"vera | falsa | non verificabile","motivo":"<una riga>"}',
      '',
    ];
    for (const f of gruppo) {
      parti.push(`## Frase ${f.id}`, '', `> ${f.testo.replace(/^\s*(?:[-*]|\d+\.)\s+/, '')}`, '');
      for (const a of f.ancore) {
        parti.push(`### \`${a.posizione}\`${a.simbolo ? ` \`${a.simbolo}\`` : ''}`, '', '```', righeCitate(repo, a, margine, cache), '```', '');
      }
    }
    const percorso = join(dir, `pacchetto-${numero}.md`);
    writeFileSync(percorso, parti.join('\n'), 'utf8');
    file.push(percorso);
  }
  return { pacchetti: file, frasi: frasi.length };
}

/** Legge verdetti scritti come array JSON oppure come una riga JSON per frase, anche dentro altro testo. */
export function leggiVerdetti(testo) {
  const verdetti = [];
  const prova = (pezzo) => {
    try {
      const v = JSON.parse(pezzo);
      for (const x of Array.isArray(v) ? v : [v]) if (x && typeof x.id === 'string' && typeof x.esito === 'string') verdetti.push(x);
      return true;
    } catch { return false; }
  };
  if (!prova(testo.trim())) for (const m of testo.matchAll(/\{[^{}\n]*"id"[^{}\n]*\}/g)) prova(m[0]);
  return verdetti.map((v) => ({ id: v.id.trim(), esito: v.esito.trim().toLowerCase(), motivo: String(v.motivo ?? '').trim() }));
}

/** Registra i verdetti nello stato. */
export function applicaVerdetti(repo, manoscritto, verdetti) {
  const stato = leggiStato(repo, manoscritto);
  const { frasi } = leggiManoscritto(readFileSync(manoscritto, 'utf8'));
  const note = { registrati: 0, sconosciuti: [], non_validi: [] };
  for (const v of verdetti) {
    if (!frasi.some((f) => f.id === v.id)) { note.sconosciuti.push(v.id); continue; }
    if (!ESITI.includes(v.esito)) { note.non_validi.push(v.id); continue; }
    stato.frasi[v.id] = { giro: 0, ...stato.frasi[v.id], verdetto: v.esito, motivo: v.motivo };
    note.registrati++;
  }
  scriviStato(repo, manoscritto, stato);
  return note;
}

/** Quadro della verifica: cosa è vero, cosa va corretto dall'elefante, cosa resta non verificato. */
export function quadro(repo, manoscritto) {
  const testo = readFileSync(manoscritto, 'utf8');
  const stato = leggiStato(repo, manoscritto);
  const rapporto = verificaManoscritto(repo, testo);
  const { frasi } = leggiManoscritto(testo);
  const voci = frasi.map((f) => {
    const s = stato.frasi[f.id] ?? { giro: 0 };
    const ancora = rapporto.frasi.find((r) => r.id === f.id);
    const motivoAncora = ancora.ancore.filter((a) => a.esito !== 'ancora-ok').map((a) => `${a.posizione}: ${a.motivo ?? a.esito}`).join('; ');
    let condizione;
    if (ancora.esito === 'ancora-ok' && s.verdetto === 'vera') condizione = s.giro > 0 ? 'corretta' : 'vera';
    else if (ancora.esito === 'ancora-ok' && !s.verdetto) condizione = 'da-verificare';
    else if (s.verdetto === 'non verificabile') condizione = 'non verificato';
    else condizione = s.giro >= GIRI_MASSIMI ? 'non verificato' : 'da-correggere';
    const motivo = ancora.esito !== 'ancora-ok' ? (motivoAncora || f.problemi.join(', ') || ancora.esito) : (s.motivo ?? '');
    return { id: f.id, riga: f.riga, sezione: f.sezione, testo: f.testo, giro: s.giro, condizione, motivo };
  });
  const conta = (c) => voci.filter((v) => v.condizione === c).length;
  return {
    voci,
    riepilogo: { frasi: voci.length, vere: conta('vera'), corrette: conta('corretta'), nonVerificate: conta('non verificato'),
      daVerificare: conta('da-verificare'), daCorreggere: conta('da-correggere') },
  };
}

/** Sostituisce le frasi con le correzioni dell'elefante. Ogni correzione consuma un giro. */
export function applicaCorrezioni(repo, manoscritto, correzioni) {
  const stato = leggiStato(repo, manoscritto);
  const { righe, frasi } = leggiManoscritto(readFileSync(manoscritto, 'utf8'));
  const note = { sostituite: 0, sconosciute: [], rifiutate: [] };
  for (const c of correzioni) {
    const f = frasi.find((x) => x.id === c.id);
    if (!f) { note.sconosciute.push(c.id); continue; }
    const giro = (stato.frasi[f.id]?.giro ?? 0) + 1;
    if (giro > GIRI_MASSIMI) { note.rifiutate.push(c.id); continue; }
    const prefisso = /^\s*(?:[-*]|\d+\.)\s+/.exec(f.testo)[0];
    const nuova = prefisso + String(c.testo).replace(/^\s*(?:[-*]|\d+\.)\s+/, '').replace(/\n/g, ' ').trim();
    righe[f.riga - 1] = nuova;
    const origine = stato.frasi[f.id]?.origine ?? f.id;
    delete stato.frasi[f.id]; // prima si toglie la vecchia: se il testo non cambia, l'id è lo stesso
    stato.frasi[idFrase(f.sezione, nuova)] = { giro, origine };
    note.sostituite++;
  }
  writeFileSync(manoscritto, righe.join('\n'), 'utf8');
  scriviStato(repo, manoscritto, stato);
  return note;
}

/** Scrive gli esiti in fondo a ogni frase e il riepilogo in testa. Ciò che non è vero resta "non verificato". */
export function chiudi(repo, manoscritto) {
  const q = quadro(repo, manoscritto);
  let { righe } = leggiManoscritto(readFileSync(manoscritto, 'utf8'));
  for (const v of q.voci) {
    const marca = v.condizione === 'vera' || v.condizione === 'corretta' ? v.condizione : 'non verificato';
    righe[v.riga - 1] = `${v.testo}  [${marca}]`;
  }
  const r = q.riepilogo;
  const nonVerificate = r.frasi - r.vere - r.corrette;
  righe = conRiepilogo(righe, { frasi: r.frasi, vere: r.vere, corrette: r.corrette, nonVerificate });
  writeFileSync(manoscritto, righe.join('\n'), 'utf8');
  return { frasi: r.frasi, vere: r.vere, corrette: r.corrette, nonVerificate, quota_vere: r.frasi ? Number((r.vere / r.frasi).toFixed(4)) : 0 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [comando, ...resto] = process.argv.slice(2);
  const iRepo = resto.indexOf('--repo');
  const repo = iRepo >= 0 ? resto[iRepo + 1] : process.cwd();
  const iDim = resto.indexOf('--dimensione');
  const valori = new Set([iRepo, iDim].filter((i) => i >= 0).map((i) => i + 1)); // posizioni occupate dai valori delle opzioni
  const liberi = resto.filter((a, i) => !a.startsWith('--') && !valori.has(i));
  const [manoscritto, ...altri] = liberi;
  const stampaQuadro = () => {
    const q = quadro(repo, manoscritto);
    const r = q.riepilogo;
    console.log(`frasi ${r.frasi} · vere ${r.vere} · corrette ${r.corrette} · non verificate ${r.nonVerificate} · da verificare ${r.daVerificare} · da correggere ${r.daCorreggere}`);
    for (const v of q.voci.filter((x) => x.condizione === 'da-correggere')) console.log(JSON.stringify({ id: v.id, riga: v.riga, giro: v.giro, motivo: v.motivo, testo: v.testo }));
  };
  if (!manoscritto || !['verifica', 'pacchetti', 'applica', 'correggi', 'chiudi', 'quadro'].includes(comando)) {
    console.error('uso: verifica-frasi.mjs verifica|pacchetti|applica|correggi|chiudi|quadro <manoscritto.md> --repo <cartella> [file...]');
    process.exitCode = 64;
  } else if (comando === 'verifica') {
    // Tutto il giro in un comando: pacchetti → un verificatore per pacchetto, come processi separati → verdetti → quadro.
    const { eseguiLotto } = await import('./esegui-agente.mjs');
    const { registra } = await import('./telemetria.mjs');
    const funzionalita = basename(manoscritto, '.md');
    const { pacchetti, frasi } = preparaPacchetti(repo, manoscritto, iDim >= 0 ? { dimensione: Number(resto[iDim + 1]) } : {});
    console.log(`frasi da verificare: ${frasi} · pacchetti: ${pacchetti.length}`);
    const lavori = pacchetti.map((p) => ({ agente: 'manoscritto:verificatore', ingresso: p, uscita: p.replace(/pacchetto-(\d+)\.md$/, 'verdetti-$1.json') }));
    const esiti = await eseguiLotto(lavori, { paralleli: 8 });
    let costo = 0;
    for (const e of esiti) {
      if (!e.ok) { console.log(`  FALLITO ${basename(e.ingresso)}: ${e.errore ?? 'nessuna risposta'}`); continue; }
      costo += e.costo_usd ?? 0;
      registra(repo, { fase: 'verifica', funzionalita, parte: basename(e.ingresso, '.md'), modello: e.modelli.join(','), chiamate: e.turni, durata_ms: e.durata_ms, costo_usd: e.costo_usd,
        token: e.token.ingresso + e.token.scritti_in_cache + e.token.letti_da_cache + e.token.uscita, dettaglio: e.token });
    }
    const verdetti = lavori.flatMap((l) => leggiVerdetti(readFileSync(l.uscita, 'utf8')));
    console.log(JSON.stringify(applicaVerdetti(repo, manoscritto, verdetti)));
    console.log(`costo della verifica: ${costo.toFixed(4)} USD`);
    stampaQuadro();
  } else if (comando === 'pacchetti') {
    const esito = preparaPacchetti(repo, manoscritto, iDim >= 0 ? { dimensione: Number(resto[iDim + 1]) } : {});
    console.log(`frasi da verificare: ${esito.frasi} · pacchetti: ${esito.pacchetti.length}`);
    for (const p of esito.pacchetti) console.log(p);
  } else if (comando === 'applica') {
    const verdetti = altri.flatMap((f) => leggiVerdetti(readFileSync(f, 'utf8')));
    console.log(JSON.stringify(applicaVerdetti(repo, manoscritto, verdetti)));
    stampaQuadro();
  } else if (comando === 'correggi') {
    console.log(JSON.stringify(applicaCorrezioni(repo, manoscritto, JSON.parse(readFileSync(altri[0], 'utf8')))));
    stampaQuadro();
  } else if (comando === 'quadro') stampaQuadro();
  else console.log(JSON.stringify(chiudi(repo, manoscritto)));
}
