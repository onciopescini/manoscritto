import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tutteLeLenti, leggiTipi, estraiSezioni, intervalliCitati, componiPacchetto, MASSIMO_RILIEVI } from './pacchetto-lente.mjs';
import { estraiElenco, validaRilievi, CAMPI } from './rilievi.mjs';
import { leggiEsito } from './esegui-agente.mjs';
import { SEZIONI_CODICE, SEZIONE_PROMESSE } from './lib/manoscritto.mjs';

const TIPI = leggiTipi(readFileSync(fileURLToPath(new URL('../lenti/tipi-difetto.md', import.meta.url)), 'utf8'));

test('le lenti sono 8, in forma duale, e usano solo tipi e sezioni che esistono', () => {
  const lenti = tutteLeLenti();
  assert.equal(lenti.length, 8);
  assert.equal(Object.keys(TIPI).length, 13);
  assert.equal(new Set(lenti.map((l) => l.id)).size, 8);
  assert.deepEqual(lenti.filter((l) => l.confronto).map((l) => [l.id, l.agente]), [['strade-parallele', 'goldfish-grande']]);
  assert.ok(lenti.filter((l) => !l.confronto).every((l) => l.agente === 'goldfish-triage'));
  for (const l of lenti) {
    assert.ok(l.tipi_difetto.length > 0, l.id);
    for (const t of l.tipi_difetto) assert.ok(t in TIPI, `${l.id}: tipo ${t}`);
    for (const s of l.sezioni) assert.ok([...SEZIONI_CODICE, SEZIONE_PROMESSE].includes(s), `${l.id}: sezione ${s}`);
    for (const pezzo of ['**Domanda chiave.**', '**Cosa cercare.**', '**Esempio vero.**', '**Falso positivo da non segnalare.**', '**Alternativa corretta:**']) {
      assert.ok(l.testo.includes(pezzo), `${l.id}: manca ${pezzo}`);
    }
  }
});

test('gli esempi delle lenti sono generici: nessun nome che identifica il repo da cui sono nati', () => {
  for (const l of tutteLeLenti()) {
    assert.doesNotMatch(l.testo, /workover|stripe|supabase|resend|telegram|slot_locks|hitl|\bE\d{3}\b|\.ts:\d+|[0-9a-f]{8}\b/i, l.id);
  }
});

const INTENTO = `# Intento — Prova
Aggiornato: 18/11/2026 · confermato da: Founder

## Scopo
Prenotare e pagare.

## Utenti e ruoli
- ospite: paga

## Regole ferree (livello 0, massimo 10)
- RF-1: Un rimborso non supera il pagato. · idea di test: due rimborsi.
- RF-2: Solo l'admin rimborsa. · idea di test: chiamata da ospite.

## Principi (livello 1)
- P-1: Nel dubbio si ferma.

## Marcatura
| Elemento | Tipo | Marcatura |
|---|---|---|
| \`refunds\` | tabella | soldi |
| \`profiles\` | tabella | dati |

## Backlog
- \`BACKLOG.md\`: una voce per riga

## Fuori perimetro
- testi
`;
const MANOSCRITTO = `# Rimborsi
Famiglia: rimborso · marcatura: soldi · scritta: 18/11/2026 · commit: abc

## Scopo — admin
Rimborsa.

## Flusso — admin
1. Scrive in refunds l'importo chiesto — \`src/refund.ts:10-11\` \`refunds\`  [vera]
2. Chiama il fornitore — \`src/refund.ts:30\` \`crea\`  [non verificato]

## Decisioni e promesse trovate — admin
- "sopra 50 aspetta un admin" — fonte: \`src/refund.ts:2\` — nel codice: no  [vera]

## Flusso — host
1. Altra parte — \`src/host.ts:1\` \`host\`  [vera]
`;

function repoFinto() {
  const repo = mkdtempSync(join(tmpdir(), 'manoscritto-lenti-'));
  mkdirSync(join(repo, 'src'));
  mkdirSync(join(repo, '.manoscritto', 'funzionalita'), { recursive: true });
  writeFileSync(join(repo, 'src', 'refund.ts'), Array.from({ length: 40 }, (_, i) => `riga ${i + 1}${i === 9 ? ' refunds' : ''}${i === 29 ? ' crea' : ''}`).join('\n'));
  writeFileSync(join(repo, 'src', 'host.ts'), 'host\n');
  writeFileSync(join(repo, '.env'), 'SEGRETO=canarino\n');
  writeFileSync(join(repo, '.manoscritto', 'intento.md'), INTENTO);
  writeFileSync(join(repo, '.manoscritto', 'funzionalita', 'rimborsi.md'), MANOSCRITTO);
  return repo;
}

test('estraiSezioni prende solo le sezioni della lente e della parte; intervalliCitati unisce le righe vicine', () => {
  const s = estraiSezioni(MANOSCRITTO, ['Flusso'], 'admin');
  assert.ok(s.includes('Scrive in refunds') && !s.includes('Altra parte') && !s.includes('sopra 50'));
  assert.ok(estraiSezioni(MANOSCRITTO, ['Flusso']).includes('Altra parte'));
  assert.deepEqual([...intervalliCitati('`a.ts:10-11` `x` e `a.ts:14` `y` e `a.ts:40` `z` e `b.ts:2` `w`', 3)], [['a.ts', [[7, 17], [37, 43]]], ['b.ts', [[1, 5]]]]);
});

test('il pacchetto contiene ciò che §5.4 prevede e nient\'altro', () => {
  const repo = repoFinto();
  try {
    const lente = tutteLeLenti().find((l) => l.id === 'pagamenti-rimborsi');
    const { testo, indice } = componiPacchetto({ repo, funzionalita: 'rimborsi', parte: 'admin', lente, tipi: TIPI });
    // dentro: regole, marcatura pertinente, la descrizione della parte, le righe citate col margine, la lente, lo schema
    for (const dentro of ['RF-1: Un rimborso non supera il pagato', 'P-1: Nel dubbio si ferma', '| `refunds` | tabella | soldi |',
      'Scrive in refunds l\'importo chiesto', '    7 | riga 7', '   33 | riga 33', '# Lente 2 — Pagamenti e rimborsi', '`importo-divergente`', 'RF-1, RF-2']) {
      assert.ok(testo.includes(dentro), dentro);
    }
    // fuori: l'altra parte, le sezioni non della lente, le tabelle non toccate, le righe non citate, i segreti, il backlog
    for (const fuori of ['Altra parte', 'sopra 50 aspetta', '`profiles`', 'riga 20', 'canarino', 'BACKLOG.md', 'test-che-non-fallisce']) {
      assert.ok(!testo.includes(fuori), fuori);
    }
    assert.deepEqual(indice.file, { 'src/refund.ts': [[7, 14], [27, 33]] });
    assert.deepEqual(indice.regole, ['RF-1', 'RF-2']);
    assert.deepEqual(indice.tipi, lente.tipi_difetto);
    assert.throws(() => componiPacchetto({ repo, funzionalita: 'rimborsi', parte: 'host', lente: tutteLeLenti()[6], tipi: TIPI }), /nessuna sezione/);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

const INDICE = { lente: 'pagamenti-rimborsi', funzionalita: 'rimborsi', tipi: ['importo-divergente', 'doppia-esecuzione'], regole: ['RF-1', 'RF-2'], file: { 'src/refund.ts': [[7, 14], [27, 33]] } };
const BUONO = {
  lente: 'pagamenti-rimborsi', funzionalita: 'rimborsi', titolo: 'Il rimborso scrive l\'importo chiesto senza confrontarlo con il pagato',
  descrizione: 'La riga in refunds prende l\'importo dal corpo della richiesta.', ancore: ['src/refund.ts:10-11'], simbolo: 'refunds',
  tipo_difetto: 'importo-divergente', conseguenza: 'Un rimborso di 120 € su un pagamento di 100 €.', regola_violata: 'RF-1',
  gravita_proposta: 'alta', motivazione_gravita: 'Tocca soldi (tabella refunds).', prova_possibile: 'test', misura_proposta: null, confidenza: 'media',
};

test('estraiElenco legge il JSON anche dentro un blocco di codice o tra altro testo', () => {
  assert.deepEqual(estraiElenco('[]'), []);
  assert.equal(estraiElenco('Ecco:\n```json\n[{"a":1}]\n```\n')[0].a, 1);
  assert.equal(estraiElenco('Rilievi: [{"a":2}] fine')[0].a, 2);
  assert.equal(estraiElenco('nessun elenco qui'), null);
});

test('validaRilievi: un rilievo completo passa, e i campi sono quelli di §6.3', () => {
  assert.equal(CAMPI.length, 14);
  const { validi, scartati, avvisi } = validaRilievi([BUONO], INDICE, { vocabolario: TIPI });
  assert.deepEqual([validi.length, scartati.length, avvisi.length], [1, 0, 0]);
  assert.deepEqual(validaRilievi([], INDICE, { vocabolario: TIPI }), { validi: [], scartati: [], avvisi: [] });
});

test('validaRilievi scarta ciò che esce dallo schema o dal pacchetto', () => {
  const con = (cambi) => validaRilievi([{ ...BUONO, ...cambi }], INDICE, { vocabolario: TIPI }).scartati[0]?.errori.join(' | ') ?? '';
  assert.match(con({ ancore: ['src/altro.ts:5'] }), /ancora fuori dal pacchetto: il file "src\/altro.ts"/);
  assert.match(con({ ancore: ['src/refund.ts:20'] }), /le righe 20-20 .* non erano mostrate/);
  assert.match(con({ ancore: [] }), /nessuna ancora/);
  assert.match(con({ tipo_difetto: 'codice-brutto' }), /tipo di difetto sconosciuto/);
  assert.match(con({ tipo_difetto: 'accesso-eccessivo' }), /non è un tipo di questa lente/);
  assert.match(con({ regola_violata: 'RF-9' }), /regola "RF-9" inesistente/);
  assert.match(con({ prova_possibile: 'misura', misura_proposta: '' }), /manca "misura_proposta"/);
  assert.match(con({ gravita_proposta: 'critica' }), /gravità "critica"/);
  assert.match(con({ lente: 'altra' }), /lente "altra"/);
  assert.match(con({ conseguenza: ' ' }), /"conseguenza" è vuoto/);
  assert.match(con({ extra: 1 }), /campo non previsto "extra"/);
  const senza = { ...BUONO }; delete senza.confidenza;
  assert.match(validaRilievi([senza], INDICE, { vocabolario: TIPI }).scartati[0].errori.join(), /manca il campo "confidenza"/);
  assert.equal(validaRilievi('non un elenco', INDICE).scartati[0].errori[0], 'la risposta non è un elenco JSON');
  // "misura_proposta" può mancare se la prova non è una misura (trovato sul caso vero: 3 rilievi buoni scartati)
  const senzaMisura = { ...BUONO }; delete senzaMisura.misura_proposta;
  assert.equal(validaRilievi([senzaMisura], INDICE, { vocabolario: TIPI }).validi[0].misura_proposta, null);
});

test('validaRilievi avvisa sui rilievi di forma e sui troppi rilievi, e accetta "null" scritto come testo', () => {
  const forma = validaRilievi([{ ...BUONO, titolo: 'La funzione è troppo lunga, serve un refactoring' }], INDICE, { vocabolario: TIPI });
  assert.match(forma.avvisi[0], /sembra un rilievo di forma/);
  const tanti = validaRilievi(Array.from({ length: MASSIMO_RILIEVI + 1 }, () => BUONO), INDICE, { vocabolario: TIPI });
  assert.match(tanti.avvisi[0], /il massimo chiesto era 8/);
  assert.equal(validaRilievi([{ ...BUONO, regola_violata: 'null' }], INDICE, { vocabolario: TIPI }).validi[0].regola_violata, null);
});

test('leggiEsito ricava risposta, token per tipo e costo dall\'uscita di claude', () => {
  const uscita = 'avviso prima del JSON\n' + JSON.stringify({
    type: 'result', subtype: 'success', is_error: false, result: '[]', num_turns: 1, duration_ms: 8502, total_cost_usd: 0.0123,
    usage: { input_tokens: 4, cache_creation_input_tokens: 43387, cache_read_input_tokens: 19402, output_tokens: 963 },
    modelUsage: { 'claude-haiku-5-5': {} },
  });
  assert.deepEqual(leggiEsito(uscita), {
    ok: true, risposta: '[]', turni: 1, durata_ms: 8502, costo_usd: 0.0123, modelli: ['claude-haiku-5-5'],
    token: { ingresso: 4, scritti_in_cache: 43387, letti_da_cache: 19402, uscita: 963 },
  });
  assert.equal(leggiEsito('{"subtype":"error_max_turns","is_error":true}').ok, false);
  assert.throws(() => leggiEsito('niente'), /nessun JSON/);
});
