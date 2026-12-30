import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { elenca } from './filtro-segreti.mjs';
import { fattiDi, risolviImport, unitaDi, inventario, indice } from './inventario.mjs';
import { controllaGrafo, calcolaCollegamenti, componiGrafo, fileDi } from './grafo.mjs';

const FILE = {
  'supabase/functions/checkout/index.ts': `
    import { prezzo } from "../_shared/prezzi.ts";
    const { data } = await supabase.from("bookings").select("*").eq("id", id);
    await supabase.from("payments").insert({ booking_id: id });
    await stripe.checkout.sessions.create({ mode: "payment" });`,
  'supabase/functions/rimborso/index.ts': `
    import { prezzo } from "../_shared/prezzi.ts";
    import { quota } from "./quota.ts";
    const p = await supabase.from("payments").select("*");
    await supabase
      .from("refunds")
      .insert({ payment_id: p.id });
    await stripe.refunds.create({ payment_intent: p.pi }, { idempotencyKey: k });
    await supabase.functions.invoke("notifica", { body: {} });`,
  'supabase/functions/rimborso/quota.ts': 'export const quota = (n: number) => n;',
  'supabase/functions/rimborso/index.test.ts': 'await supabase.from("tabella_solo_nei_test").delete();',
  'supabase/functions/notifica/index.ts': 'await fetch("https://api.resend.com/emails"); await supabase.rpc("log_event", {});',
  'supabase/functions/_shared/prezzi.ts': 'export const prezzo = async () => supabase.from("price_rules").select("*");',
  'src/pages/Checkout.tsx': 'import { x } from "../lib/api"; await supabase.functions.invoke("checkout");',
  'src/lib/api.ts': 'export const x = 1;',
  '.env': 'SEGRETO=1',
};

function repoFinto() {
  const repo = mkdtempSync(join(tmpdir(), 'manoscritto-grafo-'));
  for (const [percorso, testo] of Object.entries(FILE)) {
    mkdirSync(dirname(join(repo, percorso)), { recursive: true });
    writeFileSync(join(repo, percorso), testo);
  }
  return repo;
}

test('fattiDi distingue lettura e scrittura, e riconosce rpc, invocazioni e servizi esterni', () => {
  const f = fattiDi(FILE['supabase/functions/rimborso/index.ts']);
  assert.deepEqual(f.legge, ['payments']);
  assert.deepEqual(f.scrive, ['refunds']);            // anche con la catena spezzata su più righe
  assert.deepEqual(f.invoca, ['notifica']);
  assert.deepEqual(f.esterni, ['stripe.refunds.create']);
  assert.deepEqual(f.importa, ['../_shared/prezzi.ts', './quota.ts']);
  const n = fattiDi(FILE['supabase/functions/notifica/index.ts']);
  assert.deepEqual([n.rpc, n.esterni], [['log_event'], ['api.resend.com']]);
});

test('unitaDi e risolviImport', () => {
  assert.equal(unitaDi('supabase/functions/admin-process-refund/handler.ts'), 'function:admin-process-refund');
  assert.equal(unitaDi('supabase/functions/_shared/prezzi.ts'), null);
  assert.equal(unitaDi('src/pages/host/Wallet.tsx'), 'pagina:host/Wallet');
  assert.equal(unitaDi('src/lib/api.ts'), null);
  const esistenti = new Set(['src/lib/api.ts', 'src/lib/util/index.ts']);
  assert.equal(risolviImport('src/pages/Checkout.tsx', '../lib/api', esistenti), 'src/lib/api.ts');
  assert.equal(risolviImport('src/pages/Checkout.tsx', '../lib/util', esistenti), 'src/lib/util/index.ts');
  assert.equal(risolviImport('src/pages/Checkout.tsx', 'react', esistenti), null);
});

test('inventario: ogni unità somma i fatti dei suoi file e del codice condiviso a cui arriva; i test non contano', () => {
  const repo = repoFinto();
  try {
    const inv = inventario(repo);
    assert.deepEqual(Object.keys(inv.unita).sort(), ['function:checkout', 'function:notifica', 'function:rimborso', 'pagina:Checkout']);
    const r = inv.unita['function:rimborso'];
    assert.deepEqual(r.file.sort(), ['supabase/functions/rimborso/index.ts', 'supabase/functions/rimborso/quota.ts']);
    assert.deepEqual(r.tramite, ['supabase/functions/_shared/prezzi.ts']);
    assert.deepEqual(r.legge, ['payments', 'price_rules']);
    assert.deepEqual(r.scrive, ['refunds']);
    assert.ok(!JSON.stringify(inv).includes('tabella_solo_nei_test'));
    assert.ok(!JSON.stringify(inv).includes('SEGRETO'));
    assert.match(indice(inv).find((l) => l.startsWith('function:rimborso')), /scrive=refunds · legge=payments,price_rules · invoca=notifica · esterni=stripe\.refunds\.create/);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

const GRAFO = {
  versione: 1, commit: 'abc1234',
  funzionalita: [
    { id: 'pagamento', famiglia: 'checkout', marcatura: ['soldi'], file: ['supabase/functions/checkout/', 'src/pages/Checkout.tsx'], manoscritto: 'funzionalita/pagamento.md' },
    { id: 'rimborso', famiglia: 'rimborso', marcatura: ['soldi'], file: ['supabase/functions/rimborso/'], manoscritto: 'funzionalita/rimborso.md' },
    { id: 'notifiche', famiglia: 'notifica', marcatura: ['dati'], file: ['supabase/functions/notifica/index.ts'], manoscritto: 'funzionalita/notifiche.md' },
  ],
  collegamenti: [],
};

test('controllaGrafo: un grafo valido, con tutte le unità assegnate', () => {
  const repo = repoFinto();
  try {
    const { leggibili } = elenca(repo);
    const esito = controllaGrafo(GRAFO, { leggibili, unita: inventario(repo).unita });
    assert.deepEqual(esito.errori, []);
    assert.deepEqual(esito.riepilogo, { funzionalita: 3, file_assegnati: 6, unita: 4, unita_non_assegnate: 0 });
    assert.ok(fileDi(GRAFO.funzionalita[1], leggibili).has('supabase/functions/rimborso/index.test.ts')); // la cartella porta con sé i test
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('controllaGrafo: errori di formato e unità rimaste fuori', () => {
  const repo = repoFinto();
  try {
    const { leggibili } = elenca(repo);
    const rotto = { versione: 1, funzionalita: [
      { id: 'Pagamento', famiglia: '', marcatura: ['importante'], file: ['non/esiste/'], manoscritto: 'pagamento.md' },
      { id: 'rimborso', famiglia: 'rimborso', marcatura: ['soldi'], file: ['supabase/functions/rimborso/'], manoscritto: 'funzionalita/rimborso.md' },
    ] };
    const esito = controllaGrafo(rotto, { leggibili, unita: inventario(repo).unita });
    assert.equal(esito.errori.length, 5);
    assert.ok(esito.avvisi.some((a) => /Manca "commit"/.test(a)));
    assert.deepEqual(esito.unita_non_assegnate, ['function:checkout', 'function:notifica', 'pagina:Checkout']);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('componiGrafo: dalle unità ai file; il nome intero vince sul modello; i file condivisi restano fuori', () => {
  const repo = repoFinto();
  try {
    const inv = inventario(repo);
    const mappa = { funzionalita: [
      { id: 'pagamento', famiglia: 'checkout', marcatura: ['soldi'], unita: ['function:checkout', 'pagina:*'] },
      { id: 'rimborso', famiglia: 'rimborso', marcatura: ['soldi'], unita: ['function:rimborso'] },
      { id: 'resto', famiglia: 'altro', marcatura: [], unita: ['function:*'] },
    ] };
    const { grafo, errori, condivisi } = componiGrafo(mappa, { inv, commit: 'abc1234' });
    assert.deepEqual(errori, []);
    assert.equal(condivisi, 1); // _shared/prezzi.ts serve a pagamento e a rimborso: non è di nessuno dei due
    assert.deepEqual(grafo.funzionalita.map((f) => [f.id, f.file]), [
      ['pagamento', ['src/lib/api.ts', 'src/pages/Checkout.tsx', 'supabase/functions/checkout/']], // api.ts ci arriva solo la pagina
      ['rimborso', ['supabase/functions/rimborso/']],
      ['resto', ['supabase/functions/notifica/']],
    ]);
    assert.deepEqual(controllaGrafo(grafo, { leggibili: elenca(repo).leggibili, unita: inv.unita }).errori, []);

    const doppia = componiGrafo({ funzionalita: [
      { id: 'a', famiglia: 'x', unita: ['function:checkout'] }, { id: 'b', famiglia: 'x', unita: ['function:checkout', 'function:non-esiste'] },
    ] }, { inv });
    assert.equal(doppia.errori.length, 2);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('calcolaCollegamenti: chiamata da invocazione ed entità dalle tabelle in comune', () => {
  const repo = repoFinto();
  try {
    const { leggibili } = elenca(repo);
    const { collegamenti } = calcolaCollegamenti(GRAFO, { leggibili, inv: inventario(repo) });
    assert.deepEqual(collegamenti, [
      { da: 'pagamento', a: 'rimborso', tipo: 'entita', peso: 0.33 },   // payments in comune su tre tabelle
      { da: 'rimborso', a: 'notifiche', tipo: 'chiamata', peso: 0.33 }, // rimborso invoca la function notifica
    ]);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});
