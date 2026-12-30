#!/usr/bin/env node
// filtro-segreti — gira prima di ogni lettura da parte di un agente.
//
// Fa due cose, senza chiamare nessun modello:
//   1. ESCLUDE i file che non vanno letti (.env, file di chiavi, cartelle di segreti, dump di dati);
//   2. MASCHERA nel testo le stringhe che sembrano chiavi, token o password.
//
// La mascheratura non aggiunge e non toglie righe: i numeri di riga restano quelli del file vero,
// così le ancore `percorso:riga` del manoscritto continuano a valere.
//
// Uso:
//   node filtro-segreti.mjs elenca   --repo <cartella> [--json]
//   node filtro-segreti.mjs leggi    --repo <cartella> <file> [--righe 10-40]
//   node filtro-segreti.mjs specchio --repo <cartella> [--dest <cartella>] <file o cartella>...
//
// `specchio` scrive copie mascherate in <repo>/.manoscritto/.cache/specchio/, con gli stessi percorsi
// relativi. Gli agenti leggono da lì, non dal repo.

import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, appendFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve, relative, isAbsolute } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const MARCA = (tipo) => `[SEGRETO:${tipo}]`;
export const DIMENSIONE_MASSIMA = 1024 * 1024; // 1 MB: oltre non è codice che un revisore legge

// ---------------------------------------------------------------------------------------------
// 1. Esclusione dei file
// ---------------------------------------------------------------------------------------------

const CARTELLE_ESCLUSE = new Map([
  ['.git', 'cartella-git'],
  ['.ssh', 'cartella-segreti'],
  ['.aws', 'cartella-segreti'],
  ['.gnupg', 'cartella-segreti'],
  ['.auth', 'cartella-segreti'],
  ['.secrets', 'cartella-segreti'],
  ['secrets', 'cartella-segreti'],
  ['.vercel', 'cartella-segreti'],
  ['.netlify', 'cartella-segreti'],
  ['.terraform', 'cartella-segreti'],
  ['backups', 'dati'],
  ['backup', 'dati'],
  ['dumps', 'dati'],
  ['node_modules', 'dipendenze'],
]);

const NOMI_ESCLUSI = [
  [/^\.env($|\.)/i, 'file-env'],
  [/\.env$/i, 'file-env'],
  [/^\.dev\.vars$/i, 'file-env'],
  [/^local\.settings\.json$/i, 'file-env'],
  [/\.(pem|key|p12|pfx|jks|keystore|ppk|p8|der|mobileprovision)$/i, 'file-chiave'],
  [/^id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i, 'file-chiave'],
  [/^\.(npmrc|netrc|pypirc|htpasswd|pgpass)$/i, 'file-credenziali'],
  [/^credentials(\.json|\.ya?ml)?$/i, 'file-credenziali'],
  [/^service[-_]?account.*\.json$/i, 'file-credenziali'],
  [/^google-services\.json$/i, 'file-credenziali'],
  [/^GoogleService-Info\.plist$/i, 'file-credenziali'],
  [/^secrets?\.(json|ya?ml|toml)$/i, 'file-credenziali'],
  [/\.(tfvars|tfstate)(\.backup)?$/i, 'file-credenziali'],
  [/\.(dump|bak|sqlite|sqlite3|db)$/i, 'dati'],
  [/\.sql\.(gz|zip|bz2)$/i, 'dati'],
];

/** Porta un percorso alla forma `a/b/c`, senza `./` iniziale. */
export function normalizza(percorso) {
  return String(percorso).replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
}

/**
 * Dice se un file va escluso. Guarda solo il percorso, non il contenuto.
 * @returns {string|null} il motivo dell'esclusione, oppure null se il file si può leggere.
 */
export function motivoEsclusione(percorso) {
  const parti = normalizza(percorso).split('/').filter(Boolean);
  if (parti.length === 0) return 'percorso-vuoto';
  if (parti.includes('..')) return 'fuori-dal-repo';
  for (const parte of parti.slice(0, -1)) {
    const motivo = CARTELLE_ESCLUSE.get(parte.toLowerCase());
    if (motivo) return motivo;
  }
  const nome = parti[parti.length - 1];
  const comeCartella = CARTELLE_ESCLUSE.get(nome.toLowerCase());
  if (comeCartella) return comeCartella;
  for (const [modello, motivo] of NOMI_ESCLUSI) if (modello.test(nome)) return motivo;
  return null;
}

// ---------------------------------------------------------------------------------------------
// 2. Mascheratura del testo
// ---------------------------------------------------------------------------------------------

/** Entropia di Shannon in bit per carattere: alta = stringa che sembra casuale. */
export function entropia(testo) {
  if (!testo) return 0;
  const conteggi = new Map();
  for (const c of testo) conteggi.set(c, (conteggi.get(c) ?? 0) + 1);
  let h = 0;
  for (const n of conteggi.values()) {
    const p = n / testo.length;
    h -= p * Math.log2(p);
  }
  return h;
}

const classe = (c) => (/[a-z]/.test(c) ? 'm' : /[A-Z]/.test(c) ? 'M' : /[0-9]/.test(c) ? 'n' : 's');

/** Quota di coppie di caratteri vicini di tipo diverso. Un nome scritto da una persona ne ha poche. */
function cambiDiClasse(testo) {
  let cambi = 0;
  for (let i = 1; i < testo.length; i++) if (classe(testo[i]) !== classe(testo[i - 1])) cambi++;
  return cambi / Math.max(1, testo.length - 1);
}

/** Stringa lunga che sembra generata a caso: minuscole, maiuscole e cifre mescolate. */
export function sembraCasuale(token) {
  if (token.length < 32) return false;
  if (/^sha\d+-/i.test(token)) return false; // hash di integrità dei pacchetti
  if (!/[a-z]/.test(token) || !/[A-Z]/.test(token)) return false; // esclude hex, uuid, nomi in minuscolo
  if ((token.match(/[0-9]/g) ?? []).length < 3) return false;
  return entropia(token) >= 4.0 && cambiDiClasse(token) >= 0.4;
}

// Valori che occupano il posto di un segreto senza esserlo: `${VAR}`, `<chiave>`, `[YOUR-PASSWORD]`, `password`…
const SEGNAPOSTO = /(\$\{|<[^>]*>|\[[A-Za-z_ -]+\]|\{\{|process\.env|Deno\.env|import\.meta|your[_-]|example|changeme|placeholder|xxxx|\*\*\*\*|\.\.\.|^(?:password|passwd|pwd|pass|secret|token|postgres|root|admin|user|test)$)/i;

/** Valore scritto accanto a una parola come `password` o `api_key`: è un segreto vero? */
function valoreSospetto(valore) {
  if (valore.length < 8 || SEGNAPOSTO.test(valore)) return false;
  if (/^https?:\/\//i.test(valore)) return false; // un indirizzo (es. TOKEN_URL): le credenziali dentro un URL le vede un altro modello
  if (!/[0-9]/.test(valore) || !/[A-Za-z]/.test(valore)) return false;
  return entropia(valore) >= 3.5;
}

// Modelli noti. Ognuno: [tipo, espressione, funzione che costruisce la sostituzione].
const tutto = (tipo) => () => MARCA(tipo);
const MODELLI = [
  ['stripe', /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/g, tutto('stripe')],
  ['stripe-webhook', /\bwhsec_[A-Za-z0-9]{16,}/g, tutto('stripe-webhook')],
  ['aws', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, tutto('aws')],
  ['github', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/g, tutto('github')],
  ['slack', /\bxox[abprs]-[A-Za-z0-9-]{10,}/g, tutto('slack')],
  ['google', /\bAIza[0-9A-Za-z_-]{35}/g, tutto('google')],
  ['anthropic', /\bsk-ant-[A-Za-z0-9_-]{20,}/g, tutto('anthropic')],
  ['openai', /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}/g, (m) => (/[0-9]/.test(m) && /[A-Z]/.test(m) ? MARCA('openai') : m)],
  ['resend', /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/g, tutto('resend')],
  ['sendgrid', /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g, tutto('sendgrid')],
  ['supabase', /\b(?:sbp|sb_secret|sb_publishable)_[A-Za-z0-9_-]{20,}/g, tutto('supabase')],
  ['jwt', /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, tutto('jwt')],
  ['url-con-password', /\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@'"`]+):([^\s@/'"`]{3,})@/gi,
    (m, inizio, password) => (SEGNAPOSTO.test(password) ? m : `${inizio}:${MARCA('password')}@`)],
  ['bearer', /\b(Bearer\s+)([A-Za-z0-9._~+/-]{20,}=*)/g,
    (m, inizio, token) => (SEGNAPOSTO.test(token) || !/[0-9]/.test(token) ? m : `${inizio}${MARCA('bearer')}`)],
  ['assegnazione',
    /((?:password|passwd|pwd|secret|token|api[_-]?key|private[_-]?key|access[_-]?key)[A-Za-z0-9_]*["']?\s*[:=]\s*)(["'`])([^"'`\s]{8,})\2/gi,
    (m, inizio, apice, valore) => (valoreSospetto(valore) ? `${inizio}${apice}${MARCA('valore')}${apice}` : m)],
  ['casuale', /[A-Za-z0-9+=_-]{32,}/g, (m) => (sembraCasuale(m) ? MARCA('casuale') : m)],
];

// Tra BEGIN e END deve esserci solo materiale di chiave (base64, a capo veri o scritti come `\n`).
// Così il codice che cita le due intestazioni come stringhe (per togliere l'involucro a una chiave) non viene toccato.
const A_CAPO = String.raw`(?:\\r|\\n|\s)`;
const BLOCCO_CHIAVE = new RegExp(
  String.raw`-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----${A_CAPO}*[A-Za-z0-9+/=]{16,}(?:${A_CAPO}+[A-Za-z0-9+/=]+)*${A_CAPO}*-----END [A-Z0-9 ]*PRIVATE KEY-----`,
  'g',
);

/**
 * Maschera i segreti in un testo. Non cambia il numero di righe.
 * @returns {{ testo: string, mascherati: Array<{tipo: string, riga: number}> }}
 */
export function maschera(testo) {
  const mascherati = [];
  const rigaDi = (sorgente, indice) => sorgente.slice(0, indice).split('\n').length;

  // I blocchi di chiave privata occupano più righe: ogni riga diventa una marca, il conteggio non cambia.
  let risultato = testo.replace(BLOCCO_CHIAVE, (blocco, indice) => {
    mascherati.push({ tipo: 'chiave-privata', riga: rigaDi(testo, indice) });
    return blocco.split('\n').map((riga) => (riga.endsWith('\r') ? `${MARCA('chiave-privata')}\r` : MARCA('chiave-privata'))).join('\n');
  });

  // Tutti gli altri modelli lavorano dentro la singola riga.
  const righe = risultato.split('\n');
  for (let i = 0; i < righe.length; i++) {
    for (const [tipo, modello, sostituisci] of MODELLI) {
      righe[i] = righe[i].replace(modello, (...args) => {
        const nuovo = sostituisci(...args);
        if (nuovo !== args[0]) mascherati.push({ tipo, riga: i + 1 });
        return nuovo;
      });
    }
  }
  risultato = righe.join('\n');
  return { testo: risultato, mascherati };
}

// ---------------------------------------------------------------------------------------------
// 3. Lettura filtrata, elenco, specchio
// ---------------------------------------------------------------------------------------------

/** Percorso relativo al repo, in forma `a/b/c`. Lancia un errore se esce dal repo. */
export function relativoAlRepo(repo, percorso) {
  const radice = resolve(repo);
  const assoluto = isAbsolute(percorso) ? resolve(percorso) : resolve(radice, percorso);
  const rel = relative(radice, assoluto);
  if (rel === '' ) return '';
  if (rel.startsWith('..') || isAbsolute(rel)) throw new Error(`fuori dal repo: ${percorso}`);
  return normalizza(rel);
}

/**
 * Legge un file passando dal filtro.
 * @returns {{ percorso, escluso: string|null, testo?: string, mascherati?: Array }}
 */
export function leggiFiltrato(repo, percorso) {
  const rel = relativoAlRepo(repo, percorso);
  const motivo = motivoEsclusione(rel);
  if (motivo) return { percorso: rel, escluso: motivo };
  const assoluto = join(resolve(repo), rel);
  if (!existsSync(assoluto)) return { percorso: rel, escluso: 'non-esiste' };
  const stato = statSync(assoluto);
  if (!stato.isFile()) return { percorso: rel, escluso: 'non-è-un-file' };
  if (stato.size > DIMENSIONE_MASSIMA) return { percorso: rel, escluso: 'troppo-grande' };
  const dati = readFileSync(assoluto);
  if (dati.subarray(0, 8000).includes(0)) return { percorso: rel, escluso: 'binario' };
  const { testo, mascherati } = maschera(dati.toString('utf8'));
  return { percorso: rel, escluso: null, testo, mascherati };
}

function camminaCartella(radice, cartella = '') {
  const trovati = [];
  for (const voce of readdirSync(join(radice, cartella), { withFileTypes: true })) {
    const rel = cartella ? `${cartella}/${voce.name}` : voce.name;
    if (voce.isDirectory()) {
      if (CARTELLE_ESCLUSE.has(voce.name.toLowerCase())) trovati.push(rel); // si registra, non si attraversa
      else trovati.push(...camminaCartella(radice, rel));
    } else if (voce.isFile()) trovati.push(rel);
  }
  return trovati;
}

/** Tutti i file del repo: quelli seguiti da git più i nuovi non ignorati. Senza git, cammina la cartella. */
export function fileDelRepo(repo) {
  const radice = resolve(repo);
  try {
    const uscita = execFileSync('git', ['-C', radice, 'ls-files', '-co', '--exclude-standard', '-z'], {
      encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
    });
    return uscita.split('\0').filter(Boolean).map(normalizza);
  } catch {
    return camminaCartella(radice);
  }
}

/** Divide i file del repo in leggibili ed esclusi (con il motivo). Guarda solo i percorsi. */
export function elenca(repo) {
  const leggibili = [];
  const esclusi = [];
  for (const percorso of fileDelRepo(repo)) {
    const motivo = motivoEsclusione(percorso);
    if (motivo) esclusi.push({ percorso, motivo });
    else leggibili.push(percorso);
  }
  return { leggibili, esclusi };
}

function scriviRegistro(repo, voce) {
  const cache = join(resolve(repo), '.manoscritto', '.cache');
  mkdirSync(cache, { recursive: true });
  const ignora = join(cache, '.gitignore');
  if (!existsSync(ignora)) writeFileSync(ignora, '*\n', 'utf8');
  appendFileSync(join(cache, 'filtro-segreti.log.jsonl'), JSON.stringify({ quando: new Date().toISOString(), ...voce }) + '\n', 'utf8');
}

/**
 * Copia in uno "specchio" le versioni mascherate dei file richiesti. Gli agenti leggono lo specchio.
 * @param {string[]} richiesti file o cartelle, relativi al repo
 * @returns {{ dest, copiati: string[], esclusi: Array, mascherati: Array }}
 */
export function specchio(repo, richiesti, { dest, registra = true } = {}) {
  const radice = resolve(repo);
  const destinazione = dest ? resolve(dest) : join(radice, '.manoscritto', '.cache', 'specchio');
  const tutti = fileDelRepo(radice);
  const daCopiare = new Set();
  const esclusi = [];

  for (const richiesto of richiesti) {
    const rel = relativoAlRepo(radice, richiesto);
    const assoluto = join(radice, rel);
    const eCartella = rel === '' || (existsSync(assoluto) && statSync(assoluto).isDirectory());
    if (eCartella) {
      const motivo = rel === '' ? null : motivoEsclusione(rel);
      if (motivo) { esclusi.push({ percorso: rel, motivo }); continue; }
      const prefisso = rel === '' ? '' : `${rel}/`;
      for (const file of tutti) if (file.startsWith(prefisso)) daCopiare.add(file);
    } else daCopiare.add(rel);
  }

  const copiati = [];
  const mascherati = [];
  for (const file of [...daCopiare].sort()) {
    if (file.startsWith('.manoscritto/.cache/')) continue; // lo specchio non copia sé stesso
    const letto = leggiFiltrato(radice, file);
    if (letto.escluso) { esclusi.push({ percorso: file, motivo: letto.escluso }); continue; }
    const arrivo = join(destinazione, file);
    mkdirSync(dirname(arrivo), { recursive: true });
    writeFileSync(arrivo, letto.testo, 'utf8');
    copiati.push(file);
    for (const m of letto.mascherati) mascherati.push({ percorso: file, ...m });
  }

  const esito = { dest: destinazione, copiati, esclusi, mascherati };
  if (registra) scriviRegistro(radice, { comando: 'specchio', richiesti, copiati: copiati.length, esclusi, mascherati });
  return esito;
}

// ---------------------------------------------------------------------------------------------
// 4. Riga di comando
// ---------------------------------------------------------------------------------------------

function leggiArgomenti(argv) {
  const opzioni = { repo: process.cwd(), json: false, righe: null, dest: null };
  const liberi = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--repo') opzioni.repo = argv[++i];
    else if (a === '--dest') opzioni.dest = argv[++i];
    else if (a === '--righe') opzioni.righe = argv[++i];
    else if (a === '--json') opzioni.json = true;
    else liberi.push(a);
  }
  return { opzioni, liberi };
}

function principale(argv) {
  const [comando, ...resto] = argv;
  const { opzioni, liberi } = leggiArgomenti(resto);

  if (comando === 'elenca') {
    const esito = elenca(opzioni.repo);
    if (opzioni.json) console.log(JSON.stringify(esito, null, 2));
    else {
      console.log(`leggibili: ${esito.leggibili.length} · esclusi: ${esito.esclusi.length}`);
      for (const e of esito.esclusi) console.log(`  escluso  ${e.motivo.padEnd(18)} ${e.percorso}`);
    }
    return 0;
  }

  if (comando === 'leggi') {
    if (liberi.length !== 1) { console.error('uso: leggi --repo <cartella> <file> [--righe a-b]'); return 64; }
    const letto = leggiFiltrato(opzioni.repo, liberi[0]);
    if (letto.escluso) {
      scriviRegistro(opzioni.repo, { comando: 'leggi', percorso: letto.percorso, escluso: letto.escluso });
      console.error(`ESCLUSO (${letto.escluso}): ${letto.percorso}`);
      return 2;
    }
    const righe = letto.testo.split('\n');
    let [da, a] = [1, righe.length];
    if (opzioni.righe) {
      const m = /^(\d+)(?:-(\d+))?$/.exec(opzioni.righe);
      if (!m) { console.error('--righe vuole la forma 10-40 oppure 10'); return 64; }
      da = Math.max(1, Number(m[1]));
      a = Math.min(righe.length, Number(m[2] ?? m[1]));
    }
    for (let n = da; n <= a; n++) console.log(`${n}\t${righe[n - 1]}`);
    if (letto.mascherati.length) {
      scriviRegistro(opzioni.repo, { comando: 'leggi', percorso: letto.percorso, mascherati: letto.mascherati });
      console.error(`(${letto.mascherati.length} segreti mascherati in ${letto.percorso})`);
    }
    return 0;
  }

  if (comando === 'specchio') {
    if (liberi.length === 0) { console.error('uso: specchio --repo <cartella> [--dest <cartella>] <file o cartella>...'); return 64; }
    const esito = specchio(opzioni.repo, liberi, { dest: opzioni.dest });
    if (opzioni.json) console.log(JSON.stringify(esito, null, 2));
    else {
      console.log(`specchio: ${esito.dest}`);
      console.log(`copiati: ${esito.copiati.length} · esclusi: ${esito.esclusi.length} · segreti mascherati: ${esito.mascherati.length}`);
      for (const e of esito.esclusi) console.log(`  escluso    ${e.motivo.padEnd(18)} ${e.percorso}`);
      for (const m of esito.mascherati) console.log(`  mascherato ${m.tipo.padEnd(18)} ${m.percorso}:${m.riga}`);
    }
    return 0;
  }

  console.error('comandi: elenca | leggi | specchio   (vedi i commenti in testa al file)');
  return 64;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = principale(process.argv.slice(2));
  } catch (errore) {
    console.error(`filtro-segreti: ${errore.message}`);
    process.exitCode = 1;
  }
}
