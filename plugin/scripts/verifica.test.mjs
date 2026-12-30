import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { leggiManoscritto, ancoreDi } from './lib/manoscritto.mjs';
import { verificaAncora, verificaManoscritto, correggiSpostate } from './verifica-ancore.mjs';
import { preparaPacchetti, leggiVerdetti, applicaVerdetti, applicaCorrezioni, quadro, chiudi, GIRI_MASSIMI } from './verifica-frasi.mjs';

const ANCORE = fileURLToPath(new URL('./verifica-ancore.mjs', import.meta.url));

const CODICE = [
  'import { stripe } from "./stripe.ts";',                     // 1
  '',                                                          // 2
  'export function computeHostRefund(amount: number) {',       // 3
  '  const fee = Math.round(amount * 0.05);',                  // 4
  '  return amount - fee;',                                    // 5
  '}',                                                         // 6
  '',                                                          // 7
  'export async function refund(paymentId: string) {',         // 8
  '  const total = computeHostRefund(1000);',                  // 9
  '  await stripe.refunds.create({ payment_intent: paymentId, amount: total });', // 10
  '  return { status: "refund_pending" };',                    // 11
  '}',                                                         // 12
  ...Array.from({ length: 60 }, (_, i) => `// riga di riempimento ${i + 13}`), // 13..72
  'export const LIMITE_FINALE = 50;',                          // 73
].join('\n');

const MANOSCRITTO = `# Rimborso
Famiglia: rimborso · marcatura: soldi · scritta: 18/11/2026 · commit: abc1234

## Scopo
Restituisce al cliente quanto ha pagato.
- questa riga di elenco nello scopo non è un'affermazione sul codice

## Punti di ingresso
- \`src/refund.ts:8\` \`refund\` — chiamata dall'admin

## Flusso
1. Calcola la quota dell'host togliendo il 5% — \`src/refund.ts:3-5\` \`computeHostRefund\`
2. Chiama Stripe per creare il rimborso — \`src/refund.ts:20\` \`stripe.refunds.create\`
3. Risponde con lo stato in attesa — \`src/refund.ts:11\` \`refund_completed\`
4. Applica un limite finale — \`src/refund.ts:5\` \`LIMITE_FINALE\`
5. Legge la chiave dal file di ambiente — \`.env:1\` \`STRIPE_KEY\`
6. Questo passo non cita nessuna riga.

## Casi gestiti
- Il passo usa una funzione senza dire quale — \`src/refund.ts:9\`

## Decisioni e promesse trovate
- "Il rimborso sopra 50 € aspetta un admin" — fonte: \`docs/decisioni.md:2\` — nel codice: no
`;

function repoFinto() {
  const repo = mkdtempSync(join(tmpdir(), 'manoscritto-verifica-'));
  mkdirSync(join(repo, 'src'));
  mkdirSync(join(repo, 'docs'));
  mkdirSync(join(repo, '.manoscritto', 'funzionalita'), { recursive: true });
  writeFileSync(join(repo, 'src', 'refund.ts'), CODICE);
  writeFileSync(join(repo, 'docs', 'decisioni.md'), '# Decisioni\nIl rimborso sopra 50 € aspetta un admin.\n');
  writeFileSync(join(repo, '.env'), 'STRIPE_KEY=finta\n');
  const file = join(repo, '.manoscritto', 'funzionalita', 'rimborso.md');
  writeFileSync(file, MANOSCRITTO);
  return { repo, file };
}
const pulisci = (repo) => rmSync(repo, { recursive: true, force: true });

test('ancoreDi riconosce percorso, intervallo e simbolo', () => {
  assert.deepEqual(ancoreDi('x — `supabase/functions/a-b/handler.ts:58-62` `computeHostRefund` e `docs/x.md:7`'), [
    { percorso: 'supabase/functions/a-b/handler.ts', da: 58, a: 62, simbolo: 'computeHostRefund', posizione: 'supabase/functions/a-b/handler.ts:58-62' },
    { percorso: 'docs/x.md', da: 7, a: 7, simbolo: null, posizione: 'docs/x.md:7' },
  ]);
  assert.deepEqual(ancoreDi('niente `ancore` qui, nemmeno `10:30` o `localhost:3000`'), []);
  assert.equal(ancoreDi('un file senza estensione: `.env:1` `STRIPE_KEY`')[0].percorso, '.env');
});

test('leggiManoscritto: conta solo le frasi sul codice e segnala ciò che il formato vieta', () => {
  const { nome, frasi } = leggiManoscritto(MANOSCRITTO);
  assert.equal(nome, 'Rimborso');
  assert.equal(frasi.length, 9); // 1 ingresso + 6 flusso + 1 caso + 1 promessa; l'elenco nello Scopo è escluso
  assert.deepEqual(frasi.find((f) => f.testo.includes('non cita nessuna riga')).problemi, ['senza-ancora']);
  assert.deepEqual(frasi.find((f) => f.testo.includes('senza dire quale')).problemi, ['senza-simbolo']);
  assert.deepEqual(frasi.find((f) => f.sezione.startsWith('Decisioni')).problemi, []); // un documento non ha simbolo
});

test('verificaAncora: ok, spostata, rotta', () => {
  const { repo } = repoFinto();
  try {
    const a = (da, fine, simbolo, percorso = 'src/refund.ts') => verificaAncora(repo, { percorso, da, a: fine, simbolo });
    assert.equal(a(3, 5, 'computeHostRefund').esito, 'ancora-ok');
    assert.equal(a(6, 6, 'computeHostRefund').esito, 'ancora-ok');                 // dentro la tolleranza di 3 righe
    assert.deepEqual(a(20, 20, 'stripe.refunds.create').nuova, { da: 10, a: 10 }); // spostata di 10 righe
    assert.equal(a(20, 20, 'stripe.refunds.create').esito, 'ancora-spostata');
    assert.deepEqual(a(5, 5, 'LIMITE_FINALE'), { esito: 'ancora-spostata', nuova: { da: 73, a: 73 }, righeFile: 73 }); // lontana ma unica
    assert.equal(a(60, 60, 'computeHostRefund').esito, 'ancora-rotta');            // lontana e non unica: ambigua
    assert.equal(a(11, 11, 'refund_completed').esito, 'ancora-rotta');             // il simbolo non esiste
    assert.equal(a(1, 1, 'x', 'src/non-esiste.ts').esito, 'ancora-rotta');
    assert.match(a(1, 1, 'STRIPE_KEY', '.env').motivo, /file-env/);                // il filtro dei segreti vale anche qui
    assert.equal(verificaAncora(repo, { percorso: 'docs/decisioni.md', da: 2, a: 2, simbolo: null }).esito, 'ancora-ok');
    assert.equal(verificaAncora(repo, { percorso: 'docs/decisioni.md', da: 9, a: 9, simbolo: null }).esito, 'ancora-rotta');
  } finally { pulisci(repo); }
});

test('verificaManoscritto e correggiSpostate: le ancore spostate si riscrivono, le rotte restano', () => {
  const { repo } = repoFinto();
  try {
    const prima = verificaManoscritto(repo, MANOSCRITTO);
    assert.deepEqual(prima.riepilogo, {
      frasi: 9, ancore: 8, ok: 4, spostate: 2, rotte: 2,
      frasi_senza_ancora: 1, frasi_senza_simbolo: 1, frasi_con_ancora_abbreviata: 0, quota_ok: 0.5,
    });
    const { testo, corrette } = correggiSpostate(MANOSCRITTO, prima);
    assert.equal(corrette, 2);
    assert.ok(testo.includes('`src/refund.ts:10` `stripe.refunds.create`'));
    assert.ok(testo.includes('`src/refund.ts:73` `LIMITE_FINALE`'));
    const dopo = verificaManoscritto(repo, testo).riepilogo;
    assert.deepEqual([dopo.ok, dopo.spostate, dopo.rotte], [6, 0, 2]);
  } finally { pulisci(repo); }
});

test('da riga di comando: --correggi riscrive il file ed esce con 1 sotto la soglia', () => {
  const { repo, file } = repoFinto();
  try {
    const giro = spawnSync(process.execPath, [ANCORE, file, '--repo', repo, '--correggi'], { encoding: 'utf8' });
    assert.equal(giro.status, 1);
    assert.match(giro.stdout, /frasi 9 · ancore 8 · ok 6 · spostate 0 · rotte 2 · valide 75\.0% · righe corrette 2/);
    assert.match(giro.stdout, /riga 17: senza-ancora/);
    assert.ok(readFileSync(file, 'utf8').includes('`src/refund.ts:10`'));
  } finally { pulisci(repo); }
});

test('leggiVerdetti accetta righe JSON in mezzo ad altro testo, oppure un array', () => {
  const sparso = 'Ecco i verdetti:\n{"id":"aaa","esito":"Vera","motivo":"ok"}\ntesto\n{"id":"bbb","esito":"falsa","motivo":"toglie il 5%, non il 10%"}\n';
  assert.deepEqual(leggiVerdetti(sparso).map((v) => [v.id, v.esito]), [['aaa', 'vera'], ['bbb', 'falsa']]);
  assert.equal(leggiVerdetti('[{"id":"x","esito":"non verificabile"}]')[0].esito, 'non verificabile');
});

test('giro completo: pacchetti, verdetti, correzione, chiusura', () => {
  const { repo, file } = repoFinto();
  try {
    // 1. ancore: le spostate si correggono da sole
    writeFileSync(file, correggiSpostate(MANOSCRITTO, verificaManoscritto(repo, MANOSCRITTO)).testo);
    const { frasi } = leggiManoscritto(readFileSync(file, 'utf8'));
    const id = (pezzo) => frasi.find((f) => f.testo.includes(pezzo)).id;

    // 2. pacchetti: solo le frasi con ancore valide (9 meno 2 rotte meno 1 senza ancora)
    const { pacchetti, frasi: quante } = preparaPacchetti(repo, file, { dimensione: 4 });
    assert.equal(quante, 6);
    assert.equal(pacchetti.length, 2);
    const primo = readFileSync(pacchetti[0], 'utf8');
    assert.ok(primo.includes(`## Frase ${id('chiamata dall')}`));
    assert.ok(primo.includes('    8 | export async function refund(paymentId: string) {'));
    assert.ok(!primo.includes('finta')); // nessuna riga di .env finisce in un pacchetto

    // 3. verdetti: una frase è falsa, una non verificabile, il resto vero
    const verdetti = [
      { id: id('chiamata dall'), esito: 'vera', motivo: '' },
      { id: id('togliendo il 5%'), esito: 'vera', motivo: '' },
      { id: id('Chiama Stripe'), esito: 'falsa', motivo: 'non è un rimborso completo' },
      { id: id('limite finale'), esito: 'non verificabile', motivo: 'la riga definisce solo una costante' },
      { id: id('senza dire quale'), esito: 'vera', motivo: '' },
      { id: id('aspetta un admin'), esito: 'vera', motivo: '' },
      { id: 'inventato', esito: 'vera', motivo: '' },
    ];
    assert.deepEqual(applicaVerdetti(repo, file, verdetti), { registrati: 6, sconosciuti: ['inventato'], non_validi: [] });
    let q = quadro(repo, file);
    assert.deepEqual(q.riepilogo, { frasi: 9, vere: 4, corrette: 0, nonVerificate: 1, daVerificare: 0, daCorreggere: 4 });

    // 4. l'elefante corregge la frase falsa; la frase corretta torna "da verificare"
    const nuova = 'Chiama Stripe per creare un rimborso dell\'importo calcolato — `src/refund.ts:10` `stripe.refunds.create`';
    assert.deepEqual(applicaCorrezioni(repo, file, [{ id: id('Chiama Stripe'), testo: nuova }]), { sostituite: 1, sconosciute: [], rifiutate: [] });
    assert.equal(preparaPacchetti(repo, file).frasi, 1);
    const idNuovo = leggiManoscritto(readFileSync(file, 'utf8')).frasi.find((f) => f.testo.includes('importo calcolato')).id;
    applicaVerdetti(repo, file, [{ id: idNuovo, esito: 'vera', motivo: '' }]);
    q = quadro(repo, file);
    assert.equal(q.riepilogo.corrette, 1);
    assert.equal(q.riepilogo.daCorreggere, 3);

    // 5. chiusura: ciò che non è vero resta "non verificato", e il riepilogo va in testa
    assert.deepEqual(chiudi(repo, file), { frasi: 9, vere: 4, corrette: 1, nonVerificate: 4, quota_vere: 0.4444 });
    const finale = readFileSync(file, 'utf8');
    assert.equal(finale.split('\n')[2], 'Verifica fatti: 9 frasi · 4 vere · 1 corrette · 4 non verificate');
    assert.ok(finale.includes('`src/refund.ts:3-5` `computeHostRefund`  [vera]'));
    assert.ok(finale.includes('`stripe.refunds.create`  [corretta]'));
    assert.ok(finale.includes('`refund_completed`  [non verificato]'));
    assert.ok(finale.includes('Questo passo non cita nessuna riga.  [non verificato]'));

    // chiudere due volte non cambia nulla
    chiudi(repo, file);
    assert.equal(readFileSync(file, 'utf8'), finale);
    assert.ok(existsSync(join(repo, '.manoscritto', '.cache', 'verifica', 'rimborso', 'stato.json')));
  } finally { pulisci(repo); }
});

test('da riga di comando: applica legge il manoscritto giusto anche senza --dimensione', () => {
  const { repo, file } = repoFinto();
  try {
    const FRASI = fileURLToPath(new URL('./verifica-frasi.mjs', import.meta.url));
    const f = leggiManoscritto(readFileSync(file, 'utf8')).frasi.find((x) => x.testo.includes('togliendo il 5%'));
    const verdetti = join(repo, 'verdetti-01.json');
    writeFileSync(verdetti, JSON.stringify({ id: f.id, esito: 'vera', motivo: '' }) + '\n');
    const giro = spawnSync(process.execPath, [FRASI, 'applica', file, '--repo', repo, verdetti], { encoding: 'utf8' });
    assert.equal(giro.status, 0);
    assert.match(giro.stdout, /"registrati":1/);
    assert.match(giro.stdout, /frasi 9 · vere 1 /);
  } finally { pulisci(repo); }
});

test(`dopo ${GIRI_MASSIMI} correzioni una frase non si corregge più`, () => {
  const { repo, file } = repoFinto();
  try {
    let testo = 'Risponde con lo stato in attesa';
    for (let giro = 1; giro <= GIRI_MASSIMI + 1; giro++) {
      const f = leggiManoscritto(readFileSync(file, 'utf8')).frasi.find((x) => x.testo.includes(testo));
      testo = `Tentativo ${giro} di descrivere lo stato`;
      const esito = applicaCorrezioni(repo, file, [{ id: f.id, testo: `${testo} — \`src/refund.ts:11\` \`refund_completed\`` }]);
      if (giro <= GIRI_MASSIMI) assert.equal(esito.sostituite, 1);
      else assert.deepEqual(esito.rifiutate, [f.id]);
    }
    const voce = quadro(repo, file).voci.find((v) => v.testo.includes(`Tentativo ${GIRI_MASSIMI} `));
    assert.equal(voce.condizione, 'non verificato');
  } finally { pulisci(repo); }
});
