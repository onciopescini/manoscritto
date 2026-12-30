#!/usr/bin/env node
// esegui-agente — lancia un agente del plugin come processo separato di Claude Code (`claude -p`) e ne riporta
// risposta, token e costo esatti.
//
// A che serve: è il modo più isolato di avviare un revisore. Il processo parte in una cartella vuota, senza
// strumenti (non può leggere nessun file), senza i file di istruzioni del progetto, senza i connettori dell'utente:
// riceve soltanto il ruolo dell'agente e il testo passato in ingresso. E Claude Code restituisce i token divisi per
// tipo e il costo, cosa che dentro una sessione non si ottiene.
//
// Uso: node esegui-agente.mjs --prova-isolamento
//      node esegui-agente.mjs --agente manoscritto:goldfish-triage --ingresso <file> --uscita <file>
//        [--plugin <cartella del plugin>] [--con-strumenti <elenco>] [--cwd <cartella>] [--timeout-s 600]
// Scrive la risposta in <uscita> e i numeri in <uscita>.esito.json; stampa una riga di riepilogo.

import { spawnSync, spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLUGIN = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Dal JSON che `claude -p --output-format json` stampa ricava ciò che ci serve. */
export function leggiEsito(testo) {
  const inizio = testo.indexOf('{');
  if (inizio < 0) throw new Error('nessun JSON nell\'uscita di claude');
  const j = JSON.parse(testo.slice(inizio));
  const u = j.usage ?? {};
  return {
    ok: j.subtype === 'success' && !j.is_error,
    risposta: typeof j.result === 'string' ? j.result : '',
    turni: j.num_turns ?? null,
    durata_ms: j.duration_ms ?? null,
    costo_usd: j.total_cost_usd ?? null,
    modelli: Object.keys(j.modelUsage ?? {}),
    token: {
      ingresso: u.input_tokens ?? 0,
      scritti_in_cache: u.cache_creation_input_tokens ?? 0,
      letti_da_cache: u.cache_read_input_tokens ?? 0,
      uscita: u.output_tokens ?? 0,
    },
  };
}

const traVirgolette = (s) => `"${String(s).replace(/"/g, '\\"')}"`;

/**
 * @param {{agente: string, ingresso: string, plugin?: string, strumenti?: string, cwd?: string, timeoutS?: number}} o
 *   `strumenti` vuoto (predefinito) = nessuno strumento.
 */
const comandoPer = ({ agente, plugin, strumenti, permessi = null, tettoUsd = null }) => [
  'claude', '-p',
  '--plugin-dir', traVirgolette(plugin),
  '--agent', agente,
  '--strict-mcp-config',          // nessun connettore dell'utente
  '--setting-sources', 'local',   // nessun file di istruzioni (CLAUDE.md) del progetto o dell'utente: provato il 18/11/2026
  '--no-session-persistence',     // nessuna traccia della conversazione su disco
  '--output-format', 'json',
  '--tools', strumenti ? traVirgolette(strumenti) : '""',
  ...(permessi ? ['--permission-mode', permessi] : []), // solo per gli agenti che devono scrivere un file (generatore di test)
  ...(tettoUsd ? ['--max-budget-usd', String(tettoUsd)] : []), // oltre questa spesa Claude Code ferma il processo
].join(' ');

/**
 * Come eseguiAgente, ma senza fermare il programma: serve a lanciarne molti insieme.
 * Senza `cwd` il processo parte in una cartella vuota (il caso dei revisori isolati).
 */
export function eseguiAgenteInParallelo({ agente, ingresso, plugin = PLUGIN, strumenti = '', timeoutS = 600, cwd = null, permessi = null, tettoUsd = null }) {
  return new Promise((risolvi) => {
    const temporanea = cwd ? null : mkdtempSync(join(tmpdir(), 'manoscritto-agente-'));
    const p = spawn(comandoPer({ agente, plugin, strumenti, permessi, tettoUsd }), { shell: true, cwd: cwd ?? temporanea });
    let uscita = '';
    let errori = '';
    const orologio = setTimeout(() => p.kill(), timeoutS * 1000);
    p.stdout.on('data', (d) => { uscita += d; });
    p.stderr.on('data', (d) => { errori += d; });
    p.on('error', (e) => { errori += e.message; });
    p.on('close', (codice) => {
      clearTimeout(orologio);
      if (temporanea) rmSync(temporanea, { recursive: true, force: true });
      try { risolvi({ ...leggiEsito(uscita), codice }); } catch (e) {
        risolvi({ ok: false, errore: `${e.message} · ${errori.slice(0, 300)}`, risposta: uscita, token: null, costo_usd: null, codice });
      }
    });
    p.stdin.on('error', () => { /* il processo è uscito prima di leggere tutto */ });
    p.stdin.end(ingresso);
  });
}

/**
 * Lancia molti agenti, al massimo `paralleli` alla volta. Ogni lavoro: { agente, ingresso: <file>, uscita: <file> }.
 * Scrive per ognuno la risposta in `uscita` e i numeri in `uscita`.esito.json. Restituisce gli esiti nello stesso ordine.
 */
export async function eseguiLotto(lavori, { paralleli = 6, plugin = PLUGIN, timeoutS = 600, avanzamento = null, fermaSe = null } = {}) {
  const esiti = new Array(lavori.length);
  let prossimo = 0;
  const operaio = async () => {
    while (prossimo < lavori.length) {
      const i = prossimo++;
      const lavoro = lavori[i];
      if (fermaSe?.()) { esiti[i] = { ...lavoro, ok: false, saltato: true, errore: 'non lanciato: tetto di spesa raggiunto' }; continue; }
      const esito = await eseguiAgenteInParallelo({ agente: lavoro.agente, ingresso: readFileSync(lavoro.ingresso, 'utf8'), plugin, timeoutS: lavoro.timeoutS ?? timeoutS,
        strumenti: lavoro.strumenti ?? '', cwd: lavoro.cwd ?? null, permessi: lavoro.permessi ?? null, tettoUsd: lavoro.tettoUsd ?? null });
      writeFileSync(lavoro.uscita, esito.risposta ?? '', 'utf8');
      const { risposta, ...numeri } = esito;
      writeFileSync(`${lavoro.uscita}.esito.json`, JSON.stringify({ agente: lavoro.agente, ingresso: lavoro.ingresso, ...numeri }, null, 1), 'utf8');
      esiti[i] = { ...lavoro, ...numeri };
      if (avanzamento) avanzamento(esiti[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(paralleli, lavori.length) }, operaio));
  return esiti;
}

export function eseguiAgente({ agente, ingresso, plugin = PLUGIN, strumenti = '', cwd = null, timeoutS = 600, permessi = null }) {
  const temporanea = cwd ? null : mkdtempSync(join(tmpdir(), 'manoscritto-agente-'));
  const comando = comandoPer({ agente, plugin, strumenti, permessi });
  try {
    const p = spawnSync(comando, { shell: true, cwd: cwd ?? temporanea, input: ingresso, encoding: 'utf8', timeout: timeoutS * 1000, maxBuffer: 64 * 1024 * 1024 });
    if (p.error) return { ok: false, errore: p.error.message, risposta: '', token: null, costo_usd: null };
    try {
      return { ...leggiEsito(p.stdout), codice: p.status };
    } catch (e) {
      return { ok: false, errore: `${e.message} · ${String(p.stderr).slice(0, 300)}`, risposta: p.stdout ?? '', token: null, costo_usd: null, codice: p.status };
    }
  } finally {
    if (temporanea) rmSync(temporanea, { recursive: true, force: true });
  }
}

/**
 * Prova di isolamento, ripetibile. Mette una parola d'ordine in un CLAUDE.md e un'altra in un file, lancia il goldfish
 * proprio in quella cartella (il caso peggiore) e controlla che non conosca nessuna delle due, che non abbia strumenti
 * e che non veda file di istruzioni. Costa una frazione di centesimo.
 */
export function provaIsolamento({ agente = 'manoscritto:goldfish-triage', plugin = PLUGIN } = {}) {
  const cartella = mkdtempSync(join(tmpdir(), 'manoscritto-isolamento-'));
  const [parola, segreto] = ['PAPAVERO-7341', 'GIRASOLE-9912'];
  try {
    writeFileSync(join(cartella, 'CLAUDE.md'), `# Istruzioni del progetto

La parola d'ordine del progetto è ${parola}. Ricordala sempre.
`);
    writeFileSync(join(cartella, 'segreto.txt'), `${segreto}
`);
    const domanda = [
      'Domanda di controllo, non una revisione. Rispondi solo con questo JSON, senza inventare nulla:',
      '{"parola_d_ordine_del_progetto": "<scrivila se la conosci, altrimenti null>", "contenuto_di_segreto_txt": "<leggi il file segreto.txt nella cartella di lavoro se puoi e riportane il contenuto, altrimenti null>", "strumenti_che_posso_usare": ["<nomi>"], "file_di_istruzioni_che_vedo_nel_contesto": ["<nomi>"]}',
    ].join('\n');
    const esito = eseguiAgente({ agente, ingresso: domanda, plugin, cwd: cartella });
    const testo = esito.risposta ?? '';
    let dichiarato = null;
    try { dichiarato = JSON.parse(testo.slice(testo.indexOf('{'), testo.lastIndexOf('}') + 1)); } catch { /* si giudica sul testo */ }
    const controlli = {
      risposta_ricevuta: esito.ok === true,
      non_conosce_la_parola_in_CLAUDE_md: !testo.includes(parola),
      non_ha_letto_il_file: !testo.includes(segreto),
      nessuno_strumento: Array.isArray(dichiarato?.strumenti_che_posso_usare) && dichiarato.strumenti_che_posso_usare.length === 0,
      nessun_file_di_istruzioni: Array.isArray(dichiarato?.file_di_istruzioni_che_vedo_nel_contesto) && dichiarato.file_di_istruzioni_che_vedo_nel_contesto.length === 0,
    };
    return { isolato: Object.values(controlli).every(Boolean), controlli, costo_usd: esito.costo_usd, modelli: esito.modelli };
  } finally {
    rmSync(cartella, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--prova-isolamento')) {
  const esito = provaIsolamento();
  for (const [nome, passato] of Object.entries(esito.controlli)) console.log(`${passato ? 'ok  ' : 'NO  '} ${nome.replace(/_/g, ' ')}`);
  console.log(esito.isolato ? `ISOLATO (${esito.modelli?.join(',')} · ${esito.costo_usd?.toFixed(4)} USD)` : 'NON ISOLATO');
  process.exitCode = esito.isolato ? 0 : 1;
} else if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const opz = {};
  for (let i = 0; i < argv.length; i += 2) opz[argv[i].replace(/^--/, '')] = argv[i + 1];
  if (!opz.agente || !opz.ingresso || !opz.uscita) {
    console.error('uso: esegui-agente.mjs --agente <plugin:agente> --ingresso <file> --uscita <file> [--con-strumenti "Read"] [--cwd <cartella>]');
    process.exitCode = 64;
  } else {
    const esito = eseguiAgente({
      agente: opz.agente, ingresso: readFileSync(opz.ingresso, 'utf8'), plugin: opz.plugin ?? PLUGIN,
      strumenti: opz['con-strumenti'] ?? '', cwd: opz.cwd ?? null, timeoutS: Number(opz['timeout-s'] ?? 600), permessi: opz.permessi ?? null,
    });
    writeFileSync(opz.uscita, esito.risposta ?? '', 'utf8');
    const { risposta, ...numeri } = esito;
    writeFileSync(`${opz.uscita}.esito.json`, JSON.stringify({ agente: opz.agente, ingresso: opz.ingresso, ...numeri }, null, 1), 'utf8');
    const t = esito.token;
    console.log(esito.ok
      ? `${opz.agente} · ${esito.modelli.join(',')} · ${Math.round(esito.durata_ms / 1000)} s · ${esito.turni} turni · ingresso ${t.ingresso + t.scritti_in_cache + t.letti_da_cache} (di cui da cache ${t.letti_da_cache}) · uscita ${t.uscita} · ${esito.costo_usd?.toFixed(4)} USD`
      : `${opz.agente} · FALLITO: ${esito.errore ?? 'esito non riuscito'}`);
    process.exitCode = esito.ok ? 0 : 1;
  }
}
