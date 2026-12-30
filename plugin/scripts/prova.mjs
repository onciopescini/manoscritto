#!/usr/bin/env node
// prova — M5 (master §5.6): per un buco, un test che fallisce sul codice di oggi e passerà dopo la correzione.
//
//   prepara <impronta> --repo R   scrive la scheda per chi genera il test
//   genera  <impronta> --repo R   lancia il generatore (processo separato, può solo leggere e scrivere file)
//   esegui  <impronta> --repo R   esegue il test, un file solo, e registra l'esito nel registro dei buchi
//
// I comandi con cui si eseguono i test stanno in <repo>/.manoscritto/prove.json, uno per tipo di test:
//   { "deno":   { "segno": "// manoscritto: deno",   "comando": "deno test … {file}", "esempio": "percorso/di/un/test" },
//     "vitest": { … } }
// Il comando non deve dare accesso alla rete né avviare l'app. Nessun modello decide se il test è fallito: lo dice
// il codice di uscita, e uno sguardo all'uscita distingue un'asserzione fallita da un errore di caricamento.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { leggiRegistro, scriviRegistro, applica } from './stati.mjs';
import { scriviReport } from './report.mjs';
import { eseguiAgente } from './esegui-agente.mjs';
import { registra } from './telemetria.mjs';

const ERRORE_DI_CARICAMENTO = /(Module not found|Cannot find module|error: Uncaught|SyntaxError|is not defined|Requires \w+ access|Failed to resolve|Cannot resolve|Import .* not a dependency|not prefixed with|error: Relative import|No test files found|No tests? found)/i;
const ASSERZIONE = /(AssertionError|AssertionFailed|Values are not equal|expected .* to |toEqual|toBe\b|assert\w*\s*\()/i;

export function leggiProve(repo) {
  const file = join(resolve(repo), '.manoscritto', 'prove.json');
  if (!existsSync(file)) throw new Error(`manca ${file}: dice con quali comandi si eseguono i test`);
  return JSON.parse(readFileSync(file, 'utf8'));
}

export const fileDelTest = (repo, impronta) => {
  for (const est of ['ts', 'tsx', 'js', 'mjs']) {
    const rel = `tests/manoscritto/${impronta}.test.${est}`;
    if (existsSync(join(resolve(repo), rel))) return rel;
  }
  return null;
};

/** Dall'uscita di un test: è passato, è fallito per un'asserzione, o non è nemmeno partito? */
export function classifica(codice, uscita) {
  if (codice === 0) return 'passa';
  if (ERRORE_DI_CARICAMENTO.test(uscita) && !/\bFAILED\b[\s\S]*AssertionError/.test(uscita)) return 'non-eseguibile';
  return ASSERZIONE.test(uscita) ? 'fallisce' : 'non-eseguibile';
}

/** La scheda che riceve chi scrive il test. */
export function scheda(buco, prove) {
  const tipi = Object.entries(prove).map(([nome, p]) => `- **${nome}**: prima riga del file \`${p.segno}\`. ${p.quando ?? ''} Esempio da cui copiare stile e import: \`${p.esempio}\`.`);
  return [
    `# Test da scrivere per il buco ${buco.impronta}`,
    '',
    `File da scrivere (uno solo): \`tests/manoscritto/${buco.impronta}.test.ts\``,
    '',
    '## Il buco',
    '',
    `- Titolo: ${buco.titolo}`,
    `- Cosa succede oggi: ${buco.descrizione}`,
    `- Dove: ${buco.ancore.map((a) => `\`${a}\``).join(', ')} (simbolo \`${buco.simbolo}\`)`,
    `- Conseguenza: ${buco.conseguenza}`,
    `- Comportamento atteso (è ciò che il test deve asserire): ${buco.comportamento_atteso ?? 'non indicato: ricavalo dalla regola violata'}`,
    `- Regola dell'app violata: ${buco.regola_violata ?? 'nessuna in particolare'}`,
    ...(buco.motivo_esito ? [`- Nota di chi ha confermato il buco: ${buco.motivo_esito}`] : []),
    '',
    '## Come si scrivono i test in questo repo',
    '',
    ...tipi,
    '',
    'Scegli il tipo in base a dove sta il codice sotto esame. Gli import verso il codice del progetto sono relativi al',
    `file del test (che sta in \`tests/manoscritto/\`). Nel messaggio di ogni asserzione scrivi \`${buco.impronta}\`.`,
  ].join('\n');
}

export function eseguiTest(repo, impronta, prove = leggiProve(repo)) {
  const rel = fileDelTest(repo, impronta);
  if (!rel) return { esito: 'manca', file: null, uscita: '' };
  const prima = readFileSync(join(resolve(repo), rel), 'utf8').split(/\r?\n/)[0].trim();
  const tipo = Object.entries(prove).find(([, p]) => prima === p.segno);
  if (!tipo) return { esito: 'non-eseguibile', file: rel, uscita: `la prima riga ("${prima}") non corrisponde a nessun tipo di test in prove.json` };
  const comando = tipo[1].comando.replace('{file}', rel);
  const p = spawnSync(comando, { shell: true, cwd: resolve(repo), encoding: 'utf8', timeout: 180000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, NO_COLOR: '1' } });
  const uscita = `${p.stdout ?? ''}\n${p.stderr ?? ''}`.replace(/\u001b\[[0-9;]*m/g, '');
  return { esito: classifica(p.status, uscita), file: rel, tipo: tipo[0], comando, codice: p.status, uscita };
}

/** Porta l'esito del test nel registro. Un test che passa sul codice di oggi smentisce il buco (§5.6, punto 2). */
export function registraEsito(registro, impronta, r, { quando = new Date().toISOString() } = {}) {
  const buco = registro.buchi[impronta];
  if (!buco) throw new Error(`buco ${impronta} non trovato nel registro`);
  const coda = r.uscita.split('\n').filter((x) => x.trim()).slice(-12).join('\n');
  if (r.esito === 'fallisce') buco.prova = { grado: 'forte', test: r.file, esito: 'fallisce sul codice di oggi', quando };
  else if (r.esito === 'non-eseguibile') buco.prova = { grado: 'media', test: r.file, esito: 'scritto ma non eseguibile', quando, dettaglio: coda };
  else if (r.esito === 'passa') {
    buco.prova = { grado: 'debole', test: r.file, esito: 'passa sul codice di oggi', quando };
    const evento = { aperto: 'test-passa', confermato: 'test-passa', riaperto: 'test-passa' }[buco.stato];
    if (evento) registro.buchi[impronta] = { ...applica(buco, evento, { quando, nota: `il test ${r.file} passa` }), motivo_esito: buco.stato === 'aperto' ? 'il test che doveva dimostrarlo passa sul codice di oggi' : buco.motivo_esito };
    return registro.buchi[impronta];
  }
  if (r.esito === 'fallisce' && buco.stato === 'chiuso') registro.buchi[impronta] = applica(buco, 'test-fallisce', { quando, nota: `il test ${r.file} è tornato a fallire` });
  return registro.buchi[impronta];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [comando, impronta, ...resto] = process.argv.slice(2);
  const repo = resolve(resto.includes('--repo') ? resto[resto.indexOf('--repo') + 1] : process.cwd());
  try {
    const registro = leggiRegistro(repo);
    const buco = registro.buchi[impronta];
    if (!['prepara', 'genera', 'esegui'].includes(comando) || !buco) throw new Error('uso: prova.mjs prepara|genera|esegui <impronta> --repo <cartella>  (l\'impronta deve essere nel registro)');
    const prove = leggiProve(repo);
    const cartella = join(repo, '.manoscritto', '.cache', 'prove');
    mkdirSync(cartella, { recursive: true });
    mkdirSync(join(repo, 'tests', 'manoscritto'), { recursive: true });
    const fileScheda = join(cartella, `${impronta}.scheda.md`);

    if (comando === 'prepara' || comando === 'genera') {
      let testo = scheda(buco, prove);
      const errore = join(cartella, `${impronta}.errore.txt`);
      if (comando === 'genera' && existsSync(errore) && fileDelTest(repo, impronta)) {
        testo += `\n\n## Il tentativo precedente non è partito\n\nIl file esiste già: correggilo. Uscita del comando:\n\n\`\`\`\n${readFileSync(errore, 'utf8').slice(-3000)}\n\`\`\`\n`;
      }
      writeFileSync(fileScheda, testo, 'utf8');
      console.log(`scheda: ${fileScheda}`);
    }
    if (comando === 'genera') {
      // Il generatore lavora nel repo, con i soli strumenti per leggere e scrivere file; i permessi di scrittura valgono per questa sola esecuzione.
      const esito = eseguiAgente({ agente: 'manoscritto:generatore-test', ingresso: readFileSync(fileScheda, 'utf8'), cwd: repo, strumenti: 'Read,Grep,Glob,Write', permessi: 'acceptEdits', timeoutS: 900 });
      writeFileSync(join(cartella, `${impronta}.generatore.txt`), esito.risposta ?? '', 'utf8');
      if (esito.token) registra(repo, { fase: 'prova', funzionalita: buco.funzionalita, modello: esito.modelli.join(','), chiamate: esito.turni, durata_ms: esito.durata_ms, costo_usd: esito.costo_usd, dettaglio: esito.token,
        token: esito.token.ingresso + esito.token.scritti_in_cache + esito.token.letti_da_cache + esito.token.uscita });
      console.log(esito.ok ? `generatore: ${esito.turni} turni · ${Math.round(esito.durata_ms / 1000)} s · ${esito.costo_usd?.toFixed(2)} USD\n${String(esito.risposta).slice(0, 600)}` : `generatore FALLITO: ${esito.errore}`);
    }
    if (comando === 'esegui' || comando === 'genera') {
      const r = eseguiTest(repo, impronta, prove);
      if (r.esito === 'manca') { console.log('nessun file di test per questa impronta'); process.exitCode = 1; }
      else {
        if (r.esito === 'non-eseguibile') writeFileSync(join(cartella, `${impronta}.errore.txt`), r.uscita, 'utf8');
        const dopo = registraEsito(registro, impronta, r);
        scriviRegistro(repo, registro);
        scriviReport(repo, registro);
        console.log(`test ${r.file} (${r.tipo ?? '?'}): ${r.esito} · prova ${dopo.prova.grado} · stato ${dopo.stato}`);
        console.log(r.uscita.split('\n').filter((x) => x.trim()).slice(-14).join('\n'));
      }
    }
  } catch (errore) {
    console.error(`prova: ${errore.message}`);
    process.exitCode = 1;
  }
}
