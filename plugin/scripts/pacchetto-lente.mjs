#!/usr/bin/env node
// pacchetto-lente — prepara, senza nessun modello, l'unico ingresso di un goldfish (master §5.4):
// regole dell'app, marcatura, la parte di manoscritto che serve alla lente, le righe di codice citate, la lente.
// Nient'altro: ciò che non è in questo file il goldfish non lo vede.
//
// Uso: node pacchetto-lente.mjs <funzionalità> --lente <id|tutte> --repo <cartella> [--parte <id>] [--margine 3]
// Scrive <repo>/.manoscritto/.cache/pacchetti/<funzionalità>/<parte|tutto>/<lente>.md e, accanto, <lente>.json con
// l'elenco di ciò che il pacchetto contiene (serve a controllare i rilievi).

import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { elenca, leggiFiltrato } from './filtro-segreti.mjs';
import { ancoreDi } from './lib/manoscritto.mjs';
import { sezioniDi } from './controlla-intento.mjs';
import { fileDi } from './grafo.mjs';

const QUI = dirname(fileURLToPath(import.meta.url));
export const CARTELLA_LENTI = join(QUI, '..', 'lenti');
export const MASSIMO_RILIEVI = 8;
const DI_TEST = /(\.(test|spec)\.[a-z]+$|_test\.[a-z]+$|(^|\/)(__tests__|tests?|e2e)\/)/;

/** Legge una lente: intestazione `chiave: valore` tra due righe `---`, poi il testo. */
export function leggiLente(testo) {
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(testo.replace(/\r\n/g, '\n'));
  if (!m) throw new Error('lente senza intestazione');
  const dati = Object.fromEntries(m[1].split('\n').map((r) => /^([a-z_]+):\s*(.*)$/.exec(r)).filter(Boolean).map((x) => [x[1], x[2].trim()]));
  const lista = (v) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const si = (v) => /^s[iì]$/i.test(v ?? '');
  return { ...dati, sezioni: lista(dati.sezioni), tipi_difetto: lista(dati.tipi_difetto), test: si(dati.test), confronto: si(dati.confronto),
    agente: dati.agente || 'goldfish-triage', testo: m[2].trim() };
}

export function tutteLeLenti(cartella = CARTELLA_LENTI) {
  return readdirSync(cartella).filter((f) => /^\d\d-.*\.md$/.test(f)).sort().map((f) => leggiLente(readFileSync(join(cartella, f), 'utf8')));
}

/** Il vocabolario dei tipi di difetto: { tipo: quando si usa }. */
export function leggiTipi(testo) {
  const tipi = {};
  for (const m of testo.matchAll(/^\|\s*`([a-z-]+)`\s*\|\s*(.+?)\s*\|\s*$/gm)) tipi[m[1]] = m[2];
  return tipi;
}

/** Le righe del manoscritto che appartengono alle sezioni volute (e, se indicata, alla parte). */
export function estraiSezioni(manoscritto, sezioni, parte = null) {
  const scelte = [];
  let dentro = false;
  for (const riga of manoscritto.replace(/\r\n/g, '\n').split('\n')) {
    const t = /^##\s+(.+?)\s*$/.exec(riga);
    if (t) {
      const [nome, dellaParte = null] = t[1].split(/\s+—\s+/);
      dentro = sezioni.some((s) => nome.toLowerCase().startsWith(s.toLowerCase())) && (!parte || dellaParte === parte);
    }
    if (dentro) scelte.push(riga);
  }
  return scelte.join('\n').trim();
}

/** Unisce gli intervalli citati, file per file, allargandoli di `margine` righe. */
export function intervalliCitati(testo, margine) {
  const perFile = new Map();
  for (const riga of testo.split('\n')) {
    for (const a of ancoreDi(riga)) perFile.set(a.percorso, [...(perFile.get(a.percorso) ?? []), [Math.max(1, a.da - margine), a.a + margine]]);
  }
  for (const [file, lista] of perFile) {
    lista.sort((x, y) => x[0] - y[0]);
    const uniti = [];
    for (const [da, a] of lista) {
      const ultimo = uniti[uniti.length - 1];
      if (ultimo && da <= ultimo[1] + 3) ultimo[1] = Math.max(ultimo[1], a);
      else uniti.push([da, a]);
    }
    perFile.set(file, uniti);
  }
  return perFile;
}

function titoliDeiTest(repo, percorsi) {
  const righe = [];
  for (const p of percorsi) {
    const letto = leggiFiltrato(repo, p);
    if (letto.escluso) continue;
    letto.testo.split('\n').forEach((r, i) => {
      const m = /\b(?:Deno\.test|it|test|describe)\(\s*(["'`])(.+?)\1/.exec(r);
      if (m) righe.push(`- \`${p}:${i + 1}\` — ${m[2]}`);
    });
  }
  return righe;
}

export function componiPacchetto({ repo, funzionalita, parte = null, lente, margine = 3, tipi, soloQuesto = null }) {
  const base = join(resolve(repo), '.manoscritto');
  const intento = readFileSync(join(base, 'intento.md'), 'utf8');
  const sezIntento = sezioniDi(intento);
  const prendi = (nome) => { for (const [t, r] of sezIntento) if (t.toLowerCase().startsWith(nome.toLowerCase())) return r.join('\n').trim(); return ''; };
  const manoscritto = readFileSync(join(base, 'funzionalita', `${funzionalita}.md`), 'utf8');
  const descrizione = soloQuesto ?? estraiSezioni(manoscritto, lente.sezioni, parte);
  if (!descrizione) throw new Error(`nessuna sezione del manoscritto per la lente "${lente.id}"${parte ? ` e la parte "${parte}"` : ''}`);

  const intervalli = intervalliCitati(descrizione, margine);
  const codice = [];
  const mostrati = {};
  for (const [file, lista] of [...intervalli].sort(([a], [b]) => a.localeCompare(b))) {
    const letto = leggiFiltrato(repo, file);
    if (letto.escluso) continue;
    const righe = letto.testo.split('\n');
    mostrati[file] = [];
    for (const [da, fine] of lista) {
      const a = Math.min(fine, righe.length);
      if (da > a) continue;
      mostrati[file].push([da, a]);
      codice.push(`### \`${file}\` righe ${da}-${a}`, '', '```', ...righe.slice(da - 1, a).map((r, i) => `${String(da + i).padStart(5)} | ${r}`), '```', '');
    }
  }

  // Marcatura: solo gli elementi che compaiono in ciò che il goldfish legge.
  const visibile = `${descrizione}\n${Object.keys(mostrati).join('\n')}`;
  const marcatura = prendi('Marcatura').split('\n').filter((r) => {
    const celle = r.split('|').slice(1, -1).map((c) => c.trim().replace(/`/g, ''));
    return celle.length >= 3 && celle[0] && celle[0] !== 'Elemento' && !/^-+$/.test(celle[0]) && visibile.includes(celle[0]);
  });

  let test = [];
  if (lente.test) {
    const grafo = JSON.parse(readFileSync(join(base, 'grafo.json'), 'utf8'));
    const f = grafo.funzionalita.find((x) => x.id === funzionalita);
    const sorgente = parte ? f?.parti?.find((p) => p.id === parte) : f;
    if (sorgente) test = titoliDeiTest(repo, [...fileDi(sorgente, elenca(repo).leggibili)].filter((p) => DI_TEST.test(p)).sort());
  }

  const tipiLente = lente.tipi_difetto.filter((t) => tipi[t]);
  const regole = [...prendi('Regole ferree').matchAll(/^\s*-\s+(RF-\d+):/gm)].map((m) => m[1]);
  const dove = parte ? `${funzionalita} (parte: ${parte})` : funzionalita;
  const testo = [
    `# Materiale per la revisione — ${dove}`,
    '',
    'Tutto ciò che puoi usare è in questo documento. Non hai altro: né il resto del codice, né la storia del progetto.',
    '',
    '## 1. L\'app e le sue regole',
    '', '### Scopo', '', prendi('Scopo'),
    '', '### Utenti e ruoli', '', prendi('Utenti e ruoli'),
    '', '### Regole ferree (non devono mai essere violate)', '', prendi('Regole ferree'),
    '', '### Principi', '', prendi('Principi'),
    '', '### Fuori perimetro (non va segnalato)', '', prendi('Fuori perimetro'),
    '',
    '## 2. Cosa tocca soldi, dati personali o accessi',
    '', marcatura.length ? ['| Elemento | Tipo | Marcatura |', '|---|---|---|', ...marcatura].join('\n') : '(nessun elemento marcato compare in questo materiale)',
    '',
    '## 3. Cosa fa il codice',
    '',
    'Ogni riga descrive un fatto del codice, con il file e la riga da cui viene. `[vera]` e `[corretta]`: la frase è stata',
    'confrontata con il codice. `[non verificato]`: non è stato possibile confermarla; trattala come un indizio, non come un fatto.',
    ...(lente.confronto ? ['', 'Per questa lente sono riportati, per ogni punto di ingresso, solo i passi che controllano, rifiutano o limitano qualcosa.'] : []),
    '', descrizione,
    '',
    ...(lente.test ? ['## 3b. Test esistenti (file:riga — titolo)', '', test.length ? test.join('\n') : '(nessun test trovato per questi file)', ''] : []),
    '## 4. Le righe di codice citate',
    '', ...codice,
    '## 5. La tua lente',
    '', lente.testo,
    '',
    '## 6. Come rispondi',
    '',
    ...(lente.confronto ? [
      'Procedi in due passi, e scrivili entrambi.',
      '',
      '**Primo passo, per esteso.** Elenca i gruppi di strade che arrivano allo stesso effetto. Per ogni gruppo scrivi una',
      'tabella con una colonna per strada e una riga per ognuno di questi controlli: chi può chiamare; stati di partenza',
      'ammessi; limite di importo; finestra di tempo; soglia oltre la quale serve un\'approvazione; contestazione aperta;',
      'rimborso già in corso; quota già versata all\'altra parte; chiave contro i doppi invii; limite di frequenza e di',
      'durata. In ogni cella metti la riga di codice dove il controllo c\'è, oppure "assente", oppure "non mostrato" se le',
      'righe che hai non bastano a dirlo. Non usare parentesi quadre in questa parte.',
      '',
      '**Secondo passo.** Un rilievo per ogni cella "assente" che permette a qualcuno di ottenere ciò che la strada',
      'gemella gli rifiuta. Per le celle "non mostrato" che contano, un rilievo con `prova_possibile: "misura"`.',
      'Scrivi i rilievi in un solo blocco ```json, in questa forma:',
      '',
    ] : []),
    `Rispondi solo con un elenco JSON di rilievi, al massimo ${Number(lente.rilievi_massimi) || MASSIMO_RILIEVI}, dal più grave. Se non trovi nulla: \`[]\`.`,
    'Niente testo prima o dopo. Ogni rilievo ha esattamente questi campi:',
    '',
    '```json',
    JSON.stringify({
      lente: lente.id, funzionalita,
      titolo: 'Una riga: cosa succede di sbagliato',
      descrizione: 'Una frase su cosa succede e perché è sbagliato rispetto alle regole o allo scopo.',
      ancore: ['percorso/del/file.ts:58-62'],
      simbolo: 'nomeCheCompareInQuelleRighe',
      tipo_difetto: tipiLente[0] ?? 'tipo',
      conseguenza: 'Cosa subisce in concreto un utente, o quanto denaro si sposta.',
      regola_violata: 'RF-3 oppure null',
      gravita_proposta: 'alta | media | bassa',
      motivazione_gravita: 'Perché quel livello (cosa tocca: soldi, dati, accessi).',
      prova_possibile: 'test | misura | ragionamento',
      misura_proposta: 'solo se prova_possibile = misura: la prova o la query che deciderebbe',
      confidenza: 'alta | media | bassa',
    }, null, 2),
    '```',
    '',
    `- \`lente\` è sempre \`${lente.id}\`; \`funzionalita\` è sempre \`${funzionalita}\`.`,
    '- `ancore`: solo file e righe che compaiono nella sezione 4, scritti come lì. `simbolo`: una parola che sta in quelle righe.',
    '- `tipo_difetto`: uno di questi, scritto esattamente così:',
    ...tipiLente.map((t) => `  - \`${t}\` — ${tipi[t]}`),
    `- \`regola_violata\`: una tra ${regole.join(', ')}, oppure \`null\`.`,
  ].join('\n');

  return { testo, indice: { funzionalita, parte, lente: lente.id, versione_lente: lente.versione, tipi: tipiLente, regole, file: mostrati, caratteri: testo.length, token_stimati: Math.round(testo.length / 3.6) } };
}

/** Divide un testo di manoscritto in blocchi: ogni blocco comincia a un titolo `##` o `###` e porta con sé il suo `##`. */
export function blocchiDi(descrizione) {
  const blocchi = [];
  let sezione = '';
  let corrente = null;
  const haFrasi = (righe) => righe?.some((r) => /^\s*(?:[-*]|\d+\.)\s+\S/.test(r));
  for (const riga of descrizione.split('\n')) {
    const diSezione = /^##\s/.test(riga);
    if (diSezione) sezione = riga;
    if (diSezione || /^###\s/.test(riga)) {
      if (haFrasi(corrente)) blocchi.push(corrente.join('\n'));
      corrente = diSezione ? [riga] : [sezione, '', riga];
    } else if (corrente) corrente.push(riga);
  }
  if (haFrasi(corrente)) blocchi.push(corrente.join('\n'));
  return blocchi;
}

/**
 * I pacchetti di una lente, divisi perché ognuno resti sotto `massimoToken`: sopra una certa dimensione un pacchetto
 * costa molto di più per token (misurato a T3). Un blocco che da solo supera la soglia fa pacchetto a sé.
 */
// Una frase "parla di un controllo" se dice che il codice rifiuta, limita, richiede o salta qualcosa.
const DI_CONTROLLO = /(rifiut|blocc|respin|\bnega|\b4\d\d\b|solo se|soltanto|a meno che|non pu[oò]|richiede|ammette|consente solo|limite|soglia|tetto|finestra|scadenz|scade|quarantena|approvazion|verifica che|controlla che|controllo|idempoten|esce prima|esce subito|non legge|non controlla|senza controll|salta)/i;

/** Tiene i titoli e le sole frasi che parlano di controlli; toglie i titoli rimasti senza frasi. */
export function soloControlli(descrizione) {
  let inElencoFisso = false; // dentro "## Controlli in ingresso" si tiene tutto: lì anche le assenze sono dichiarate
  const tenute = descrizione.split('\n').filter((r) => {
    if (/^##\s/.test(r)) inElencoFisso = /^##\s+Controlli in ingresso/i.test(r);
    return /^##+\s/.test(r) || (/^\s*(?:[-*]|\d+\.)\s+\S/.test(r) && (inElencoFisso || DI_CONTROLLO.test(r)));
  });
  return tenute.filter((r, i) => !/^###\s/.test(r) || (tenute[i + 1] !== undefined && !/^##+\s/.test(tenute[i + 1]))).join('\n');
}

export function pacchettiPerLente({ massimoToken = 45000, ...opzioni }) {
  const manoscritto = readFileSync(join(resolve(opzioni.repo), '.manoscritto', 'funzionalita', `${opzioni.funzionalita}.md`), 'utf8');
  if (opzioni.lente.confronto) {
    // Una lente di confronto guarda tutti i punti di ingresso della funzionalità insieme: non si divide per parte né per dimensione.
    const controlli = soloControlli(estraiSezioni(manoscritto, opzioni.lente.sezioni, null));
    return controlli ? [componiPacchetto({ ...opzioni, parte: null, soloQuesto: controlli })] : [];
  }
  const blocchi = blocchiDi(estraiSezioni(manoscritto, opzioni.lente.sezioni, opzioni.parte));
  if (blocchi.length === 0) return [];
  const pacchetti = [];
  let gruppo = [];
  let ultimo = null;
  for (const blocco of blocchi) {
    const prova = componiPacchetto({ ...opzioni, soloQuesto: [...gruppo, blocco].join('\n\n') });
    if (prova.indice.token_stimati > massimoToken && gruppo.length) {
      pacchetti.push(ultimo);
      gruppo = [blocco];
      ultimo = componiPacchetto({ ...opzioni, soloQuesto: blocco });
    } else { gruppo.push(blocco); ultimo = prova; }
  }
  pacchetti.push(ultimo);
  return pacchetti;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const opz = { repo: process.cwd(), lente: 'tutte', parte: null, margine: 3 };
  const liberi = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) opz[argv[i].slice(2)] = argv[++i];
    else liberi.push(argv[i]);
  }
  const funzionalita = liberi[0];
  if (!funzionalita) {
    console.error('uso: pacchetto-lente.mjs <funzionalità> --lente <id|tutte> --repo <cartella> [--parte <id>] [--margine 3]');
    process.exitCode = 64;
  } else {
    const tipi = leggiTipi(readFileSync(join(CARTELLA_LENTI, 'tipi-difetto.md'), 'utf8'));
    const lenti = tutteLeLenti().filter((l) => opz.lente === 'tutte' || l.id === opz.lente);
    if (lenti.length === 0) { console.error(`lente sconosciuta: ${opz.lente}`); process.exitCode = 1; }
    const cartella = join(resolve(opz.repo), '.manoscritto', '.cache', 'pacchetti', funzionalita, opz.parte ?? 'tutto');
    mkdirSync(cartella, { recursive: true });
    for (const lente of lenti) {
      const { testo, indice } = componiPacchetto({ repo: opz.repo, funzionalita, parte: opz.parte, lente, margine: Number(opz.margine), tipi });
      writeFileSync(join(cartella, `${lente.id}.md`), testo, 'utf8');
      writeFileSync(join(cartella, `${lente.id}.json`), JSON.stringify(indice, null, 1), 'utf8');
      console.log(`${lente.id.padEnd(26)} ${String(indice.caratteri).padStart(7)} caratteri · circa ${String(indice.token_stimati).padStart(6)} token · ${Object.keys(indice.file).length} file  ${join(cartella, `${lente.id}.md`)}`);
    }
  }
}
