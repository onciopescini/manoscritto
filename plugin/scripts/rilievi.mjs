#!/usr/bin/env node
// rilievi — controlla, senza nessun modello, che la risposta di un goldfish rispetti lo schema di §6.3
// e che ogni ancora punti a qualcosa che il goldfish ha davvero ricevuto.
//
// Uso: node rilievi.mjs valida <risposta del goldfish> --pacchetto <lente.json>
// Esce con 0 se tutti i rilievi sono validi. Con --scrivi <file> salva i soli rilievi validi come JSON.

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ancoreDi } from './lib/manoscritto.mjs';
import { leggiTipi, MASSIMO_RILIEVI } from './pacchetto-lente.mjs';

export const CAMPI = ['lente', 'funzionalita', 'titolo', 'descrizione', 'ancore', 'simbolo', 'tipo_difetto', 'conseguenza',
  'regola_violata', 'gravita_proposta', 'motivazione_gravita', 'prova_possibile', 'misura_proposta', 'confidenza'];
const LIVELLI = ['alta', 'media', 'bassa'];
const PROVE = ['test', 'misura', 'ragionamento'];
// Parole che tradiscono un rilievo di forma: le lenti di prodotto non ne producono (master §11, "canale forma").
const FORMA = /\b(refactor\w*|leggibilit\w*|stile|naming|rinomin\w*|nome poco chiaro|duplicazion\w*|codice duplicato|commento mancante|formattazion\w*|indentazion\w*|troppo lung[ao]|complessit\w* ciclomatica|pulizia del codice|più elegante|best practice)\b/i;

/** Estrae l'elenco JSON dalla risposta del modello, anche se è avvolto in un blocco di codice o in altro testo. */
export function estraiElenco(testo) {
  const pulito = String(testo).trim();
  const candidati = [pulito, /```(?:json)?\s*([\s\S]*?)```/.exec(pulito)?.[1], pulito.slice(pulito.indexOf('['), pulito.lastIndexOf(']') + 1)];
  for (const c of candidati) {
    if (!c) continue;
    try { const v = JSON.parse(c); if (Array.isArray(v)) return v; } catch { /* si prova il prossimo */ }
  }
  return null;
}

const pieno = (v) => typeof v === 'string' && v.trim().length > 0;

/**
 * @param indice ciò che il pacchetto conteneva: { lente, funzionalita, tipi, regole, file: { percorso: [[da, a], …] } }
 * @returns {{ validi: object[], scartati: Array<{rilievo, errori}>, avvisi: string[] }}
 */
export function validaRilievi(elenco, indice, { vocabolario = null } = {}) {
  const validi = [];
  const scartati = [];
  const avvisi = [];
  if (!Array.isArray(elenco)) return { validi, scartati: [{ rilievo: null, errori: ['la risposta non è un elenco JSON'] }], avvisi };
  if (elenco.length > MASSIMO_RILIEVI) avvisi.push(`${elenco.length} rilievi: il massimo chiesto era ${MASSIMO_RILIEVI}.`);

  elenco.forEach((r, n) => {
    const errori = [];
    if (!r || typeof r !== 'object' || Array.isArray(r)) { scartati.push({ rilievo: r, errori: ['non è un oggetto'] }); return; }
    // "misura_proposta" serve solo quando la prova è una misura (§6.3): negli altri casi può mancare.
    for (const campo of CAMPI) if (!(campo in r) && campo !== 'misura_proposta') errori.push(`manca il campo "${campo}"`);
    for (const campo of Object.keys(r)) if (!CAMPI.includes(campo)) errori.push(`campo non previsto "${campo}"`);
    if (r.lente !== indice.lente) errori.push(`lente "${r.lente}" invece di "${indice.lente}"`);
    if (r.funzionalita !== indice.funzionalita) errori.push(`funzionalità "${r.funzionalita}" invece di "${indice.funzionalita}"`);
    for (const campo of ['titolo', 'descrizione', 'simbolo', 'conseguenza', 'motivazione_gravita']) if (campo in r && !pieno(r[campo])) errori.push(`"${campo}" è vuoto`);
    if (vocabolario && !(r.tipo_difetto in vocabolario)) errori.push(`tipo di difetto sconosciuto "${r.tipo_difetto}"`);
    else if (!indice.tipi.includes(r.tipo_difetto)) errori.push(`"${r.tipo_difetto}" non è un tipo di questa lente`);
    if (!LIVELLI.includes(r.gravita_proposta)) errori.push(`gravità "${r.gravita_proposta}"`);
    if (!LIVELLI.includes(r.confidenza)) errori.push(`confidenza "${r.confidenza}"`);
    if (!PROVE.includes(r.prova_possibile)) errori.push(`prova "${r.prova_possibile}"`);
    if (r.prova_possibile === 'misura' && !pieno(r.misura_proposta)) errori.push('prova = misura ma manca "misura_proposta"');
    const regola = r.regola_violata === 'null' ? null : r.regola_violata;
    // Oltre alle regole ferree si accetta il riferimento a un principio (P-n): anche quelli sono nel pacchetto.
    if (regola !== null && !indice.regole.includes(regola) && !/^P-\d+$/.test(regola)) errori.push(`regola "${r.regola_violata}" inesistente`);

    if (!Array.isArray(r.ancore) || r.ancore.length === 0) errori.push('nessuna ancora');
    else {
      for (const grezza of r.ancore) {
        const a = ancoreDi(`\`${String(grezza).replace(/`/g, '')}\``)[0];
        if (!a) { errori.push(`ancora mal scritta "${grezza}"`); continue; }
        const mostrati = indice.file[a.percorso];
        if (!mostrati) errori.push(`ancora fuori dal pacchetto: il file "${a.percorso}" non era tra quelli mostrati`);
        else if (!mostrati.some(([da, fine]) => a.da <= fine && a.a >= da)) errori.push(`ancora fuori dal pacchetto: le righe ${a.da}-${a.a} di "${a.percorso}" non erano mostrate`);
      }
    }
    if (FORMA.test(`${r.titolo ?? ''} ${r.descrizione ?? ''}`)) avvisi.push(`rilievo ${n + 1}: sembra un rilievo di forma ("${String(r.titolo).slice(0, 60)}").`);

    if (errori.length) scartati.push({ rilievo: r, errori });
    else validi.push({ ...r, regola_violata: regola, misura_proposta: r.prova_possibile === 'misura' ? r.misura_proposta : null });
  });
  return { validi, scartati, avvisi };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const valore = (nome) => (argv.includes(nome) ? argv[argv.indexOf(nome) + 1] : null);
  const risposta = argv[1];
  const pacchetto = valore('--pacchetto');
  if (argv[0] !== 'valida' || !risposta || !pacchetto) {
    console.error('uso: rilievi.mjs valida <risposta> --pacchetto <lente.json> [--scrivi <file>]');
    process.exitCode = 64;
  } else {
    const indice = JSON.parse(readFileSync(pacchetto, 'utf8'));
    const vocabolario = leggiTipi(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'lenti', 'tipi-difetto.md'), 'utf8'));
    const esito = validaRilievi(estraiElenco(readFileSync(risposta, 'utf8')), indice, { vocabolario });
    if (valore('--scrivi')) writeFileSync(valore('--scrivi'), JSON.stringify(esito.validi, null, 1), 'utf8');
    console.log(`${indice.lente}: ${esito.validi.length} validi · ${esito.scartati.length} scartati · ${esito.avvisi.length} avvisi`);
    for (const s of esito.scartati) console.log(`  SCARTATO "${String(s.rilievo?.titolo ?? '').slice(0, 70)}": ${s.errori.join('; ')}`);
    for (const a of esito.avvisi) console.log(`  avviso ${a}`);
    process.exitCode = esito.scartati.length ? 1 : 0;
  }
}
