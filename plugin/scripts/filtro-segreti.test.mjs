import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  MARCA, motivoEsclusione, maschera, sembraCasuale, entropia, relativoAlRepo, leggiFiltrato, elenca, specchio,
} from './filtro-segreti.mjs';

const SCRIPT = fileURLToPath(new URL('./filtro-segreti.mjs', import.meta.url));

// I segreti finti si compongono qui a pezzi: nel repo non deve esistere nessuna stringa che sembri una chiave vera.
const FINTI = {
  stripe: ['sk', 'live', 'a1B2c3D4e5F6g7H8i9J0k1L2'].join('_'),
  webhook: 'whsec' + '_' + 'Zx9Yw8Vu7Ts6Rq5Po4Nm3Lk2',
  jwt: ['eyJhbGciOiJIUzI1NiJ9', 'eyJyb2xlIjoic2VydmljZV9yb2xlIn0', 'c2lnbmF0dXJlLWZpbnRhLTEyMzQ1'].join('.'),
  casuale: 'q7Zp2Lx9Vb4Nc6Mt1Ks8Wd3Hf5Jg0Ry7Ua2Ei',
  password: 'Tr0ub4dor' + '-' + 'c0rrect7',
};
const CHIAVE_PRIVATA = [
  '-----BEGIN ' + 'PRIVATE KEY-----',
  'MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7',
  'x9Zp2Lq7Vb4Nc6Mt1Ks8Wd3Hf5Jg0Ry7Ua2EiQ7Zp2Lx9Vb4Nc6',
  '-----END ' + 'PRIVATE KEY-----',
].join('\n');

function repoFinto() {
  const repo = mkdtempSync(join(tmpdir(), 'manoscritto-filtro-'));
  mkdirSync(join(repo, 'src'), { recursive: true });
  mkdirSync(join(repo, 'secrets'), { recursive: true });
  writeFileSync(join(repo, '.env'), `STRIPE_SECRET_KEY=${FINTI.stripe}\n`);
  writeFileSync(join(repo, '.env.local'), `DB_PASSWORD=${FINTI.password}\n`);
  writeFileSync(join(repo, 'secrets', 'chiave.txt'), FINTI.casuale);
  writeFileSync(join(repo, 'README.md'), '# App di prova\n');
  writeFileSync(join(repo, 'src', 'pagamenti.ts'), [
    'export function rimborso(importo: number) {',
    `  const chiave = "${FINTI.stripe}";`,
    '  return importo * 2;',
    '}',
    '',
  ].join('\n'));
  return repo;
}

test('esclude .env e le sue varianti, ovunque si trovino', () => {
  for (const p of ['.env', '.env.local', '.env.example', 'apps/web/.env.production', 'config/prod.env', '.\\.env']) {
    assert.equal(motivoEsclusione(p), 'file-env', p);
  }
});

test('esclude file di chiavi, credenziali, cartelle di segreti e dump di dati', () => {
  assert.equal(motivoEsclusione('certs/server.pem'), 'file-chiave');
  assert.equal(motivoEsclusione('ios/AuthKey_ABC.p8'), 'file-chiave');
  assert.equal(motivoEsclusione('.ssh/config'), 'cartella-segreti');
  assert.equal(motivoEsclusione('.auth/user.json'), 'cartella-segreti');
  assert.equal(motivoEsclusione('secrets/note.txt'), 'cartella-segreti');
  assert.equal(motivoEsclusione('.npmrc'), 'file-credenziali');
  assert.equal(motivoEsclusione('android/app/google-services.json'), 'file-credenziali');
  assert.equal(motivoEsclusione('backups/2026-11-01.sql'), 'dati');
  assert.equal(motivoEsclusione('tmp/prod.dump'), 'dati');
  assert.equal(motivoEsclusione('node_modules/x/index.js'), 'dipendenze');
  assert.equal(motivoEsclusione('a/../../b.ts'), 'fuori-dal-repo');
});

test('non esclude il codice normale, anche se il nome ricorda un segreto', () => {
  for (const p of ['src/env.ts', 'src/environment.ts', 'docs/secrets-policy.md', 'README.md', 'src/lib/token.ts',
    'supabase/functions/stripe-webhook/index.ts', 'supabase/migrations/20260101_add_keys.sql']) {
    assert.equal(motivoEsclusione(p), null, p);
  }
});

test('elenca: .env è tra gli esclusi, il codice tra i leggibili', () => {
  const repo = repoFinto();
  try {
    const { leggibili, esclusi } = elenca(repo);
    assert.ok(leggibili.includes('src/pagamenti.ts'));
    assert.ok(leggibili.includes('README.md'));
    assert.ok(!leggibili.some((p) => p.includes('.env')));
    assert.deepEqual(esclusi.find((e) => e.percorso === '.env'), { percorso: '.env', motivo: 'file-env' });
    assert.ok(esclusi.some((e) => e.percorso === '.env.local'));
    assert.ok(esclusi.some((e) => e.percorso.startsWith('secrets')));
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('leggiFiltrato: di .env non restituisce nemmeno una riga', () => {
  const repo = repoFinto();
  try {
    const letto = leggiFiltrato(repo, '.env');
    assert.equal(letto.escluso, 'file-env');
    assert.equal(letto.testo, undefined);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('specchio: copia il codice mascherato, non copia .env, e il registro non contiene segreti', () => {
  const repo = repoFinto();
  try {
    const esito = specchio(repo, ['.', '.env']);
    const dest = join(repo, '.manoscritto', '.cache', 'specchio');
    assert.equal(esito.dest, dest);
    assert.ok(!existsSync(join(dest, '.env')));
    assert.ok(!existsSync(join(dest, '.env.local')));
    assert.ok(!existsSync(join(dest, 'secrets')));
    const copia = readFileSync(join(dest, 'src', 'pagamenti.ts'), 'utf8');
    assert.ok(!copia.includes(FINTI.stripe));
    assert.ok(copia.includes(MARCA('stripe')));
    assert.equal(copia.split('\n').length, readFileSync(join(repo, 'src', 'pagamenti.ts'), 'utf8').split('\n').length);
    assert.deepEqual(esito.mascherati, [{ percorso: 'src/pagamenti.ts', tipo: 'stripe', riga: 2 }]);
    assert.ok(esito.esclusi.some((e) => e.percorso === '.env' && e.motivo === 'file-env'));

    const registro = readFileSync(join(repo, '.manoscritto', '.cache', 'filtro-segreti.log.jsonl'), 'utf8');
    for (const segreto of Object.values(FINTI)) assert.ok(!registro.includes(segreto));
    assert.equal(readFileSync(join(repo, '.manoscritto', '.cache', '.gitignore'), 'utf8'), '*\n');

    // Un secondo giro non deve copiare lo specchio dentro sé stesso.
    const secondo = specchio(repo, ['.']);
    assert.ok(!secondo.copiati.some((p) => p.startsWith('.manoscritto/.cache/')));
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('maschera i modelli noti e dice a quale riga', () => {
  const testo = [
    'const a = 1;',
    `const stripe = "${FINTI.stripe}";`,
    `const firma = "${FINTI.webhook}";`,
    `const jwt = "${FINTI.jwt}";`,
    `const db = "postgres://utente:${FINTI.password}@db.esempio.it:5432/app";`,
    `fetch(url, { headers: { Authorization: "Bearer ${FINTI.casuale}" } });`,
  ].join('\n');
  const { testo: pulito, mascherati } = maschera(testo);
  for (const segreto of Object.values(FINTI)) assert.ok(!pulito.includes(segreto), segreto);
  assert.equal(pulito.split('\n').length, testo.split('\n').length);
  assert.equal(pulito.split('\n')[0], 'const a = 1;');
  assert.ok(pulito.includes('postgres://utente:[SEGRETO:password]@db.esempio.it:5432/app'));
  assert.deepEqual(mascherati.map((m) => m.riga), [2, 3, 4, 5, 6]);
  assert.deepEqual(mascherati.map((m) => m.tipo), ['stripe', 'stripe-webhook', 'jwt', 'url-con-password', 'bearer']);
});

test('maschera una chiave privata su più righe senza cambiare il numero di righe', () => {
  const testo = `prima\n${CHIAVE_PRIVATA}\ndopo\n`;
  const { testo: pulito, mascherati } = maschera(testo);
  assert.equal(pulito.split('\n').length, testo.split('\n').length);
  assert.ok(!pulito.includes('MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7'));
  assert.equal(pulito.split('\n')[0], 'prima');
  assert.equal(pulito.split('\n')[5], 'dopo');
  assert.deepEqual(mascherati[0], { tipo: 'chiave-privata', riga: 2 });
});

test('il codice che cita le intestazioni di una chiave su righe diverse resta leggibile', () => {
  const codice = [
    'const pemHeader = "-----BEGIN ' + 'PRIVATE KEY-----";',
    'const pemFooter = "-----END ' + 'PRIVATE KEY-----";',
    'const corpo = pem.replace(pemHeader, "").replace(pemFooter, "");',
  ].join('\n');
  assert.deepEqual(maschera(codice), { testo: codice, mascherati: [] });
});

test('maschera una chiave privata scritta su una riga sola con gli a capo come \\n (file di account di servizio)', () => {
  const riga = `"private_key": "${CHIAVE_PRIVATA.split('\n').join('\\n')}\\n",`;
  const { testo, mascherati } = maschera(riga);
  assert.ok(!testo.includes('MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7'));
  assert.equal(mascherati[0].tipo, 'chiave-privata');
});

test('maschera i valori assegnati a nomi come password o SECRET_KEY, e le stringhe casuali', () => {
  const { testo } = maschera([
    `const STRIPE_SECRET_KEY = "${FINTI.password}";`,
    `password: '${FINTI.password}',`,
    `const sessione = ${FINTI.casuale};`,
  ].join('\n'));
  assert.ok(!testo.includes(FINTI.password));
  assert.ok(!testo.includes(FINTI.casuale));
  assert.ok(testo.includes('STRIPE_SECRET_KEY = "[SEGRETO:valore]"'));
});

test('non maschera ciò che un revisore deve poter leggere', () => {
  const innocui = [
    'const commit = "b3a35956759bf7f024af2ff061b2e0b44b438e4c";',
    'const id = "3f2504e0-4f89-11d3-9a0c-0305e82c3301";',
    'export async function handleStripeWebhookCheckoutSessionCompletedEvent2() {}',
    'const password = "password123";',
    'const apiKey = process.env.STRIPE_SECRET_KEY;',
    'const token = Deno.env.get("SERVICE_ROLE_KEY");',
    'const secret = "<la-tua-chiave-qui>";',
    'headers: { Authorization: `Bearer ${token}` }',
    '"integrity": "sha512-Zx9Yw8Vu7Ts6Rq5Po4Nm3Lk2Jh1Gf0Ed9Cb8Aa7Zx9Yw8Vu7Ts6Rq5Po4Nm3Lk2Jh1Gf0Ed9Cb8Aa7Q=="',
    'import { createClient } from "https://esm.sh/@supabase/supabase-js@2.105.4";',
    'const url = "http://localhost:3000/@utente/profilo";',
    // Tre falsi allarmi trovati provando il filtro su un repo vero (18/11/2026):
    'const TOKEN_URL = "https://oauth2.googleapis.com/token";',
    'const pemHeader = "-----BEGIN ' + 'PRIVATE KEY-----"; const pemFooter = "-----END ' + 'PRIVATE KEY-----";',
    'STAGING_DATABASE_URL=postgresql://postgres.abcdefghijklmnop:password@aws-0-eu-central-1.pooler.esempio.com:5432/postgres',
    'DATABASE_URL=postgresql://postgres:[YOUR-PASSWORD]@db.esempio.co:5432/postgres',
    'await supabase.from("payments").select("id, amount_cents, stripe_payment_intent_id").eq("booking_id", id);',
  ];
  for (const riga of innocui) {
    const { testo, mascherati } = maschera(riga);
    assert.equal(testo, riga);
    assert.deepEqual(mascherati, []);
  }
});

test('sembraCasuale distingue una chiave da un nome lungo', () => {
  assert.equal(sembraCasuale(FINTI.casuale), true);
  assert.equal(sembraCasuale('handleStripeWebhookCheckoutSessionCompletedEvent2'), false);
  assert.equal(sembraCasuale('b3a35956759bf7f024af2ff061b2e0b44b438e4c'), false);
  assert.equal(sembraCasuale('corta123ABC'), false);
  assert.ok(entropia('aaaaaaaa') === 0);
  assert.ok(entropia(FINTI.casuale) > 4);
});

test('relativoAlRepo rifiuta i percorsi che escono dal repo', () => {
  const repo = repoFinto();
  try {
    assert.equal(relativoAlRepo(repo, 'src/pagamenti.ts'), 'src/pagamenti.ts');
    assert.equal(relativoAlRepo(repo, join(repo, 'src', 'pagamenti.ts')), 'src/pagamenti.ts');
    assert.throws(() => relativoAlRepo(repo, '../altro/file.ts'), /fuori dal repo/);
    assert.throws(() => leggiFiltrato(repo, '../../etc/passwd'), /fuori dal repo/);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('da riga di comando: leggere .env esce con codice 2 e non stampa nulla', () => {
  const repo = repoFinto();
  try {
    const env = spawnSync(process.execPath, [SCRIPT, 'leggi', '--repo', repo, '.env'], { encoding: 'utf8' });
    assert.equal(env.status, 2);
    assert.equal(env.stdout, '');
    assert.match(env.stderr, /ESCLUSO \(file-env\)/);
    assert.ok(!env.stderr.includes(FINTI.stripe));

    const codice = spawnSync(process.execPath, [SCRIPT, 'leggi', '--repo', repo, 'src/pagamenti.ts', '--righe', '2-3'], { encoding: 'utf8' });
    assert.equal(codice.status, 0);
    assert.equal(codice.stdout, '2\t  const chiave = "[SEGRETO:stripe]";\n3\t  return importo * 2;\n');

    const lista = spawnSync(process.execPath, [SCRIPT, 'elenca', '--repo', repo, '--json'], { encoding: 'utf8' });
    assert.equal(lista.status, 0);
    assert.ok(JSON.parse(lista.stdout).esclusi.some((e) => e.percorso === '.env'));
  } finally { rmSync(repo, { recursive: true, force: true }); }
});
