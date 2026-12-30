import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registra, riepiloga, leggi } from './telemetria.mjs';
import { sezioniConNome, unisci } from './unisci-parti.mjs';
import { leggiManoscritto } from './lib/manoscritto.mjs';

test('telemetria: registra e somma per funzionalità e fase', () => {
  const repo = mkdtempSync(join(tmpdir(), 'manoscritto-telemetria-'));
  try {
    registra(repo, { fase: 'scrittura', funzionalita: 'rimborsi', parte: 'rimborso', token: 1000, chiamate: 10, durata_ms: 60000, modello: 'fable' });
    registra(repo, { fase: 'scrittura', funzionalita: 'rimborsi', parte: 'dispute', token: 500, chiamate: 5, durata_ms: 30000, modello: 'fable' });
    registra(repo, { fase: 'verifica', funzionalita: 'rimborsi', token: 200, modello: 'haiku' });
    registra(repo, { fase: 'scrittura', funzionalita: 'pagamenti', token: 7 });
    assert.equal(leggi(repo).length, 4);
    const { righe, totale } = riepiloga(repo, { funzionalita: 'rimborsi' });
    assert.deepEqual(righe.map((r) => [r.fase, r.token, r.registrazioni, r.chiamate, r.durata_ms, r.modelli]), [
      ['scrittura', 1500, 2, 15, 90000, ['fable']],
      ['verifica', 200, 1, 0, 0, ['haiku']],
    ]);
    assert.deepEqual(totale, { token: 1700, durata_ms: 90000, costo_usd: 0 });
    assert.equal(riepiloga(repo).totale.token, 1707);
    assert.throws(() => registra(repo, { fase: 'x', funzionalita: 'y', token: NaN }), /numero/);
    assert.throws(() => registra(repo, { token: 1 }), /--fase/);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('unisci-parti: le sezioni prendono il nome della parte e restano riconoscibili', () => {
  const parte = '# Titolo da scartare\n## Scopo\nRimborsa.\n\n## Flusso\n### admin\n1. Passo uno — `src/a.ts:3` `rimborsa`\n\n```\n## non è un titolo\n```\n';
  assert.equal(sezioniConNome(parte, 'rimborso').split('\n')[0], '## Scopo — rimborso');
  assert.ok(sezioniConNome(parte, 'rimborso').includes('## non è un titolo'));

  const testo = unisci({
    funzionalita: { id: 'rimborsi-cancellazioni', famiglia: 'rimborso', marcatura: ['soldi', 'accessi'] },
    parti: [{ id: 'rimborso', testo: parte }, { id: 'dispute', testo: '## Flusso\n1. Passo due — `src/b.ts:9` `chiudi`\n' }],
    oggi: '18/11/2026', commit: 'abc1234',
  });
  const righe = testo.split('\n');
  assert.equal(righe[0], '# Rimborsi cancellazioni');
  assert.equal(righe[1], 'Famiglia: rimborso · marcatura: soldi/accessi · scritta: 18/11/2026 · commit: abc1234');
  assert.equal(righe[2], 'Verifica fatti: da fare');
  const { frasi } = leggiManoscritto(testo);
  assert.deepEqual(frasi.map((f) => [f.sezione, f.problemi.length]), [['Flusso — rimborso', 0], ['Flusso — dispute', 0]]);

  const sola = unisci({ funzionalita: { id: 'privacy', famiglia: 'privacy', marcatura: [] }, parti: [{ id: 'privacy', testo: '## Scopo\nx\n' }], oggi: '18/11/2026', commit: null });
  assert.ok(sola.includes('## Scopo\nx'));
  assert.ok(sola.includes('marcatura: nessuna'));
});
