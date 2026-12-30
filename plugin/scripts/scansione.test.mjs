import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { impronta, deduplica, leggiMarcatura, elementiToccati, gravita, fileDiBacklog, vociDiBacklog, confrontaBacklog, indiziDi } from './filtri.mjs';
import { statoIniziale, applica, unisciScansione, TRANSIZIONI, STATI } from './stati.mjs';
import { buchiMd, domandeMd, zonaGrigiaMd, promptDiCorrezione, scansioneMd } from './report.mjs';
import { classifica, registraEsito, scheda } from './prova.mjs';

const R = (cambi = {}) => ({
  lente: 'pagamenti-rimborsi', funzionalita: 'rimborsi', titolo: 'Il rimborso dell\'host parte senza attesa di approvazione sopra la soglia',
  descrizione: 'Il percorso dell\'host chiama il fornitore subito.', ancore: ['supabase/functions/host-process-refund/handler.ts:900-905'], simbolo: 'createHostRefund',
  tipo_difetto: 'input-non-validato', conseguenza: 'Un host rimborsa 500 € senza che un admin approvi.', regola_violata: 'RF-3',
  gravita_proposta: 'alta', motivazione_gravita: 'Tocca soldi.', prova_possibile: 'test', misura_proposta: null, confidenza: 'media', ...cambi,
});

test('impronta: stabile, di 12 caratteri, indipendente dalle righe', () => {
  const a = impronta('rimborsi', 'input-non-validato', 'createHostRefund');
  assert.match(a, /^[0-9a-f]{12}$/);
  assert.equal(a, impronta('rimborsi', 'input-non-validato', ' createHostRefund() '));
  assert.notEqual(a, impronta('rimborsi', 'doppia-esecuzione', 'createHostRefund'));
  assert.notEqual(a, impronta('pagamenti', 'input-non-validato', 'createHostRefund'));
});

test('deduplica: stessa impronta, oppure stesse righe viste da un\'altra lente, diventano un buco solo', () => {
  const buchi = deduplica([
    R({ gravita_proposta: 'media' }),
    R({ lente: 'concorrenza-doppi-invii', gravita_proposta: 'alta', confidenza: 'alta' }),                       // stessa impronta
    R({ lente: 'promesse-non-mantenute', tipo_difetto: 'promessa-non-costruita', simbolo: 'HITL_THRESHOLD',        // altra impronta, stesse righe
      ancore: ['supabase/functions/host-process-refund/handler.ts:903'] }),
    R({ lente: 'permessi-autorizzazioni', tipo_difetto: 'accesso-eccessivo', simbolo: 'is_admin', ancore: ['supabase/migrations/001.sql:10-20'] }),
  ]);
  assert.equal(buchi.length, 2);
  assert.deepEqual([...buchi[0].lenti].sort(), ['concorrenza-doppi-invii', 'pagamenti-rimborsi', 'promesse-non-mantenute']);
  assert.equal(buchi[0].gravita_proposta, 'alta'); // resta il rilievo più grave e più sicuro
  assert.deepEqual(buchi[0].uniti.map((u) => u.per).sort(), ['impronta', 'stesse righe']);
  assert.deepEqual(buchi[1].lenti, ['permessi-autorizzazioni']);
});

const INTENTO = `# Intento — Prova
Aggiornato: 18/11/2026 · confermato da: Founder

## Marcatura
| Elemento | Tipo | Marcatura |
|---|---|---|
| \`payments\` | tabella | soldi |
| \`host-process-refund\` | function | soldi, accessi |
| \`is_admin\` | rpc | accessi |

## Backlog
- \`docs/STATO.md\`: voci numerate
- \`docs/DORMIENTI.md\`: tabella
`;

test('gravità: alta se tocca un elemento marcato; altrimenti il revisore può alzare di un solo livello', () => {
  const marcatura = leggiMarcatura(INTENTO);
  assert.equal(marcatura.length, 3);
  const dentro = elementiToccati(null, R(), marcatura);
  assert.deepEqual(dentro.map((t) => t.elemento), ['host-process-refund']);
  assert.deepEqual(gravita(R(), dentro), { gravita: 'alta', base: 'alta', tocca: ['soldi', 'accessi'], nota: 'tocca soldi, accessi (host-process-refund)' });

  const perNome = elementiToccati(null, R({ ancore: ['src/x.ts:1'], simbolo: 'is_admin' }), marcatura);
  assert.deepEqual(perNome.map((t) => t.elemento), ['is_admin']);
  assert.deepEqual(elementiToccati(null, R({ ancore: ['src/x.ts:1'], simbolo: 'is_admin_panel' }), marcatura), []); // parola intera

  const fuori = R({ ancore: ['src/pages/Help.tsx:10'], simbolo: 'HelpPage' });
  assert.equal(gravita({ ...fuori, gravita_proposta: 'media' }, []).gravita, 'media');
  assert.equal(gravita({ ...fuori, gravita_proposta: 'alta' }, []).gravita, 'alta');          // media → alta: un livello
  assert.match(gravita({ ...fuori, gravita_proposta: 'alta' }, []).nota, /alzata di un livello dal revisore/);
  const indiretto = { ...fuori, tipo_difetto: 'fatto-falso', gravita_proposta: 'alta' };
  assert.equal(gravita(indiretto, []).gravita, 'media');                                      // bassa → media, non alta
  assert.equal(gravita({ ...indiretto, gravita_proposta: 'bassa' }, []).gravita, 'bassa');
  assert.equal(gravita({ ...R(), gravita_proposta: 'bassa' }, dentro).gravita, 'alta');       // il revisore non abbassa
});

function repoConBacklog() {
  const repo = mkdtempSync(join(tmpdir(), 'manoscritto-backlog-'));
  mkdirSync(join(repo, 'docs'));
  writeFileSync(join(repo, 'docs', 'STATO.md'), [
    '# Stato', '',
    '12. **`host-process-refund` non passa dalla quarantena**: createHostRefund chiama il fornitore senza soglia — corsia 5 · trigger: scattato · chiude: soglia come per l\'admin.',
    '13. **Il calendario non si aggiorna dopo la cancellazione** — corsia 3 · trigger: primo host esterno · chiude: test sul ricollegamento.',
    '14. Breve.',
  ].join('\n'));
  writeFileSync(join(repo, 'docs', 'DORMIENTI.md'), [
    '| Data | File o funzione | Rilievo | Innesco | Da dove |', '|---|---|---|---|---|',
    '| 2/11 | `host-process-refund/handler.ts` | **Notifica doppia** al secondo tentativo di approvazione | il primo host esterno | disegno |',
  ].join('\n'));
  return repo;
}

test('confronto con il backlog: tracciato, ambiguo, nuovo', () => {
  const repo = repoConBacklog();
  try {
    assert.deepEqual(fileDiBacklog(INTENTO), ['docs/STATO.md', 'docs/DORMIENTI.md']);
    const voci = vociDiBacklog(repo, fileDiBacklog(INTENTO));
    assert.equal(voci.length, 3); // due voci numerate e una riga di tabella; l'intestazione e la voce breve non contano
    assert.deepEqual(indiziDi(R()).file, ['host-process-refund']);

    const tracciato = confrontaBacklog(R(), voci);
    assert.equal(tracciato.esito, 'tracciato');
    assert.equal(tracciato.riferimento, 'docs/STATO.md:3 (voce 12)');

    const ambiguo = confrontaBacklog(R({ simbolo: 'sendApprovalNotice', titolo: 'La seconda approvazione manda un altro avviso' }), voci);
    assert.equal(ambiguo.esito, 'ambiguo'); // stesso file, ma non è detto che sia la stessa cosa: decide il modello piccolo
    assert.ok(ambiguo.candidate.length >= 1);

    const nuovo = confrontaBacklog(R({ ancore: ['supabase/migrations/001.sql:10'], simbolo: 'is_admin', titolo: 'Chiunque diventa admin con un valore di profilo' }), voci);
    assert.deepEqual([nuovo.esito, nuovo.riferimento], ['nuovo', null]);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('stati: ingresso nel registro e transizioni di §8.7', () => {
  assert.equal(statoIniziale({ esitoProfonda: 'confermato', provaPossibile: 'test' }), 'aperto');
  assert.equal(statoIniziale({ esitoProfonda: 'smentito' }), 'non-confermato');
  assert.equal(statoIniziale({ esitoProfonda: 'da-misurare' }), 'da-misurare');
  assert.equal(statoIniziale({ provaPossibile: 'misura' }), 'da-misurare');
  assert.equal(statoIniziale({ gravita: 'bassa', confidenza: 'bassa' }), 'zona-grigia');
  assert.equal(statoIniziale({ gravita: 'media', confidenza: 'bassa' }), 'aperto');
  for (const s of Object.keys(TRANSIZIONI)) assert.ok(STATI.includes(s));

  let b = { impronta: 'abc', stato: 'aperto' };
  b = applica(b, 'founder-bug', { quando: '2026-11-18T10:00:00.000Z' });
  assert.equal(b.stato, 'confermato');
  b = applica(b, 'test-passa');
  assert.equal(b.stato, 'chiuso');
  b = applica(b, 'test-fallisce');
  assert.equal(b.stato, 'riaperto');
  assert.equal(b.storia.length, 3);
  assert.throws(() => applica({ stato: 'chiuso' }, 'founder-bug'), /non è ammesso/);
  assert.throws(() => applica({ stato: 'aperto' }, 'silenzio'), /non è ammesso/); // il silenzio non è un evento

  const rischio = applica({ stato: 'aperto' }, 'founder-rischio', { quando: '2026-11-18T10:00:00.000Z' });
  assert.deepEqual([rischio.stato, rischio.scade], ['rischio-accettato', '2027-02-16']); // 90 giorni
  assert.equal(applica(rischio, 'file-cambiati').scade, undefined);
  assert.equal(applica({ stato: 'aperto' }, 'test-passa').stato, 'non-confermato');
});

const buco = (cambi = {}) => ({ ...R(), impronta: 'aaa111bbb222', lenti: ['pagamenti-rimborsi'], gravita: 'alta', stato: 'aperto', scoperto: '2026-11-18T10:00:00.000Z',
  backlog: { esito: 'nuovo', riferimento: null }, comportamento_atteso: 'Sopra 50 € il rimborso dell\'host aspetta un admin.', ...cambi });

test('unisciScansione: un buco già deciso non viene riproposto', () => {
  const registro = { versione: 1, buchi: {} };
  assert.deepEqual(unisciScansione(registro, [buco(), buco({ impronta: 'ccc' })], { scansione: 's1' }), { nuovi: ['aaa111bbb222', 'ccc'], rivisti: [], taciuti: [] });
  registro.buchi.ccc = applica(registro.buchi.ccc, 'founder-rischio');
  const secondo = unisciScansione(registro, [buco({ lenti: ['concorrenza-doppi-invii'] }), buco({ impronta: 'ccc' }), buco({ impronta: 'ddd' })], { scansione: 's2' });
  assert.deepEqual(secondo, { nuovi: ['ddd'], rivisti: ['aaa111bbb222'], taciuti: ['ccc'] });
  assert.deepEqual(registro.buchi.aaa111bbb222.lenti, ['pagamenti-rimborsi', 'concorrenza-doppi-invii']);
  assert.equal(registro.buchi.ccc.stato, 'rischio-accettato');
});

test('report: buchi.md separa nuovi e noti; domande.md ha tutte le alte e al massimo 5 delle altre', () => {
  const registro = { versione: 1, buchi: {} };
  const metti = (b) => { registro.buchi[b.impronta] = b; };
  metti(buco({ prova: { grado: 'forte', test: 'tests/manoscritto/aaa111bbb222.test.ts' } }));
  metti(buco({ impronta: 'noto00000001', titolo: 'Già scritto nel backlog', backlog: { esito: 'tracciato', riferimento: 'docs/STATO.md:3 (voce 12)' } }));
  metti(buco({ impronta: 'grigio000001', titolo: 'Caso senza conseguenza', stato: 'zona-grigia', gravita: 'bassa' }));
  metti(buco({ impronta: 'smentito0001', titolo: 'Non regge', stato: 'non-confermato', motivo_esito: 'la riga 12 controlla già lo stato' }));
  metti(buco({ impronta: 'misura000001', titolo: 'Dipende dal fornitore', stato: 'da-misurare', gravita: 'media', prova_possibile: 'misura', misura_proposta: 'prova in ambiente di test' }));
  for (let i = 0; i < 7; i++) metti(buco({ impronta: `media000000${i}`, titolo: `Buco medio ${i}`, gravita: 'media' }));

  const b = buchiMd(registro, { oggi: '2026-11-18T12:00:00.000Z' });
  assert.match(b, /Aggiornato: 18\/11\/2026 · nuovi: 9 \(alti 1, medi 8, bassi 0\) · già nel backlog: 1 · non confermati: 1/);
  assert.ok(b.indexOf('aaa111bbb222') < b.indexOf('media0000000'));             // le alte prima
  assert.ok(b.indexOf('## Già nel backlog') < b.indexOf('| `noto00000001`'));
  assert.match(b, /\| `noto00000001` .* \| docs\/STATO\.md:3 \(voce 12\) \|/);
  assert.match(b, /\| forte \| aperto \| nuovo \| `tests\/manoscritto\/aaa111bbb222\.test\.ts` \|/);
  assert.match(b, /da misurare: prova in ambiente di test/);
  assert.ok(!b.includes('grigio000001'));
  assert.match(b, /- `smentito0001` Non regge — la riga 12 controlla già lo stato/);
  assert.match(b, /### aaa111bbb222/);

  const p = promptDiCorrezione(registro.buchi.aaa111bbb222);
  assert.match(p, /oggi fallisce per questo motivo\. Dopo la correzione deve passare\. Non modificare il test\./);
  assert.match(p, /Comportamento atteso: Sopra 50 €/);
  assert.match(promptDiCorrezione(registro.buchi.misura000001), /Prima di correggere fai questa misura/);

  const d = domandeMd(registro);
  assert.equal((d.match(/^### /gm) ?? []).length, 6);                           // 1 alta + 5 delle 8 altre
  assert.match(d, /6 domande \(1 di gravità alta\) · rinviate alla prossima scansione: 3/);
  assert.ok(!d.includes('noto00000001') && !d.includes('smentito0001') && !d.includes('grigio000001'));
  assert.match(d, /A\) è un bug, lo correggo   B\) è un bug, accetto il rischio   C\) non è un bug, perché: ___   D\) altro: ___/);

  assert.match(zonaGrigiaMd(registro), /1 voci[\s\S]*grigio000001/);
});

test('prova: l\'esito di un test si legge dal codice di uscita e dall\'uscita', () => {
  assert.equal(classifica(0, 'ok | 1 passed | 0 failed'), 'passa');
  assert.equal(classifica(1, 'error: AssertionError: Values are not equal\nFAILED | 0 passed | 1 failed'), 'fallisce');
  assert.equal(classifica(1, 'error: Module not found "file:///x/y.ts"'), 'non-eseguibile');
  assert.equal(classifica(1, 'error: Uncaught (in promise) TypeError: x is not a function'), 'non-eseguibile');
  assert.equal(classifica(1, 'qualcosa è andato storto'), 'non-eseguibile'); // nel dubbio non è una prova
});

test('prova: un test che fallisce è prova forte; uno che passa smentisce il buco aperto e chiude quello confermato', () => {
  const registro = { versione: 1, buchi: { a: buco({ impronta: 'a' }), b: buco({ impronta: 'b' }), c: buco({ impronta: 'c', stato: 'confermato' }), d: buco({ impronta: 'd', stato: 'chiuso' }), e: buco({ impronta: 'e' }) } };
  const r = (esito) => ({ esito, file: 'tests/manoscritto/x.test.ts', uscita: 'ultima riga' });
  assert.deepEqual([registraEsito(registro, 'a', r('fallisce')).prova.grado, registro.buchi.a.stato], ['forte', 'aperto']);
  assert.equal(registraEsito(registro, 'b', r('passa')).stato, 'non-confermato');
  assert.equal(registraEsito(registro, 'c', r('passa')).stato, 'chiuso');
  assert.equal(registraEsito(registro, 'd', r('fallisce')).stato, 'riaperto');
  assert.deepEqual([registraEsito(registro, 'e', r('non-eseguibile')).prova.grado, registro.buchi.e.stato], ['media', 'aperto']);
  const s = scheda(registro.buchi.a, { deno: { segno: '// manoscritto: deno', esempio: 'x/y.test.ts' } });
  assert.match(s, /File da scrivere \(uno solo\): `tests\/manoscritto\/a\.test\.ts`/);
  assert.match(s, /Comportamento atteso \(è ciò che il test deve asserire\): Sopra 50 €/);
});

test('report: il registro di una scansione riporta passate, lenti e costi', () => {
  const testo = scansioneMd({
    id: '2026-11-18-1400', funzionalita: 'rimborsi', parti: ['rimborso'], commit: 'abc1234', lenti: [{ id: 'pagamenti-rimborsi', versione: '1' }],
    durata_ms: 90000, costo_usd: 0.42, tetto_usd: 2,
    passate: [{ nome: 'triage', modello: 'haiku', processi: 9, ingresso: 300000, uscita: 20000, costo_usd: 0.2, durata_ms: 60000 }],
    per_lente: [{ lente: 'pagamenti-rimborsi', pacchetti: 3, validi: 4, scartati: 1, costo_usd: 0.05 }],
    rilievi_validi: 4, rilievi_scartati: 1, dopo_deduplica: 3, uniti: 1, noti: 1, ambigui: 0, approfonditi: 2, confermati: 1, smentiti: 1, da_misurare: 0, zona_grigia: 0,
    nuovi: 2, rivisti: 0, taciuti: 0, test: [], errori: [],
  });
  assert.match(testo, /costo: 0\.42 USD \(tetto dichiarato 2\.00 USD\)/);
  assert.match(testo, /\| triage \| haiku \| 9 \| 300\.000 \| 20\.000 \| 0\.2000 \| 60 \|/);
  assert.match(testo, /Passata profonda su 2: confermati 1, smentiti 1/);
});
