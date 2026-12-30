import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leggiRisposte, applicaRisposte, precisione } from './esiti.mjs';
import { domandeMd } from './report.mjs';

const buco = (impronta, cambi = {}) => ({
  impronta, funzionalita: 'rimborsi', lente: 'pagamenti-rimborsi', lenti: ['pagamenti-rimborsi'], titolo: `Buco ${impronta}`, descrizione: 'd',
  ancore: ['src/a.ts:1'], simbolo: 's', conseguenza: 'Un host riceve 40 € in più.', gravita: 'alta', stato: 'aperto', scoperto: '2026-11-18T10:00:00.000Z',
  backlog: { esito: 'nuovo', riferimento: null }, comportamento_atteso: 'Il bonifico si ferma.', prova_possibile: 'test', ...cambi,
});
const ID = ['aaaaaaaaaaa1', 'aaaaaaaaaaa2', 'aaaaaaaaaaa3', 'aaaaaaaaaaa4', 'aaaaaaaaaaa5', 'aaaaaaaaaaa6'];
const registroNuovo = () => ({ versione: 1, buchi: Object.fromEntries(ID.map((id, i) => [id, buco(id, i === 5 ? { stato: 'da-misurare' } : {})])) });

test('le risposte si leggono dal file che il report genera', () => {
  const registro = registroNuovo();
  let testo = domandeMd(registro);
  assert.deepEqual(leggiRisposte(testo), []); // nessuna risposta scritta: il silenzio non è una risposta
  const rispondi = (id, risposta) => { testo = testo.replace(new RegExp(`(### ${id}[\\s\\S]*?\\nRisposta: )`), `$1${risposta}`); };
  rispondi(ID[0], 'A');
  rispondi(ID[1], 'b) per ora va bene così');
  rispondi(ID[2], 'C perché il blocco lo fa già il database');
  rispondi(ID[3], 'D ne parliamo');
  rispondi(ID[4], 'forse');
  testo = testo.replace(new RegExp(`(### ${ID[0]}[\\s\\S]*?invece: )___`), '$1il bonifico aspetta la fine della disputa');
  assert.deepEqual(leggiRisposte(testo).map((r) => [r.impronta, r.lettera, r.nota, r.atteso ?? null, r.errore ?? null]), [
    [ID[0], 'A', '', 'il bonifico aspetta la fine della disputa', null],
    [ID[1], 'B', 'per ora va bene così', null, null],
    [ID[2], 'C', 'perché il blocco lo fa già il database', null, null],
    [ID[3], 'D', 'ne parliamo', null, null],
    [ID[4], null, 'forse', null, 'la risposta non comincia con A, B, C o D'],
  ]);
});

test('applicaRisposte: A conferma, B accetta il rischio, C smentisce, D non cambia lo stato', () => {
  const registro = registroNuovo();
  const esito = applicaRisposte(registro, [
    { impronta: ID[0], lettera: 'A', nota: '', atteso: 'il bonifico aspetta la fine della disputa' },
    { impronta: ID[1], lettera: 'B', nota: 'per ora va bene' },
    { impronta: ID[2], lettera: 'C', nota: 'lo fa già il database' },
    { impronta: ID[3], lettera: 'D', nota: 'ne parliamo' },
    { impronta: ID[4], lettera: 'C', nota: '' },
    { impronta: ID[5], lettera: 'A', nota: '' },
    { impronta: 'ffffffffffff', lettera: 'A', nota: '' },
  ], { quando: '2026-11-19T09:00:00.000Z' });
  assert.deepEqual(esito.applicate.map((a) => [a.lettera, a.da, a.a]), [
    ['A', 'aperto', 'confermato'], ['B', 'aperto', 'rischio-accettato'], ['C', 'aperto', 'non-confermato'], ['D', 'aperto', 'aperto'], ['A', 'da-misurare', 'confermato'],
  ]);
  assert.deepEqual(esito.saltate.map((s) => s.motivo), ['la risposta C vuole il perché: serve a non riproporre lo stesso errore', 'impronta non trovata nel registro']);
  assert.equal(registro.buchi[ID[0]].comportamento_atteso, 'il bonifico aspetta la fine della disputa');
  assert.equal(registro.buchi[ID[1]].scade, '2027-02-17');
  assert.equal(registro.buchi[ID[2]].motivo_esito, 'il founder: lo fa già il database');
  assert.deepEqual(esito.precisione, { bug: 3, non_bug: 1, valore: 0.75 }); // A, B, A contro C; la D non conta

  // rilanciare con le stesse risposte non cambia nulla
  const secondo = applicaRisposte(registro, [{ impronta: ID[0], lettera: 'C', nota: 'ho cambiato idea' }]);
  assert.deepEqual([secondo.applicate.length, secondo.saltate[0].motivo], [0, 'già registrata']);
  assert.equal(registro.buchi[ID[0]].stato, 'confermato');

  // le domande già risposte non tornano in domande.md; quella saltata sì
  const dopo = domandeMd(registro);
  assert.ok(!dopo.includes(ID[0]) && !dopo.includes(ID[3]));
  assert.ok(dopo.includes(ID[4]));
});

test('precisione: senza risposte non c\'è un numero', () => {
  assert.deepEqual(precisione(registroNuovo()), { bug: 0, non_bug: 0, valore: null });
});
