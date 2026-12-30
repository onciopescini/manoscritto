import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { controllaIntento, MASSIMO_REGOLE } from './controlla-intento.mjs';

const MODELLO = readFileSync(fileURLToPath(new URL('../templates/intento.md', import.meta.url)), 'utf8');

const BUONO = `# Intento — App di prova
Aggiornato: 18/11/2026 · confermato da: Founder

## Scopo
Chi cerca una scrivania la prenota e la paga; chi la offre riceve il compenso.

## Utenti e ruoli
- ospite: prenota e paga
- host: pubblica spazi e riceve i compensi
- admin: gestisce rimborsi e moderazione

## Regole ferree (livello 0, massimo 10)
- RF-1: Un utente non può leggere le prenotazioni di un altro utente. · idea di test: con la chiave dell'utente B leggo la prenotazione di A e ricevo zero righe.
- RF-2: La somma rimborsata non supera mai la somma pagata. · idea di test: due rimborsi parziali che insieme superano il pagamento, il secondo viene rifiutato.

## Principi (livello 1)
- P-1: Nel dubbio sui soldi, si ferma l'operazione e si avvisa un admin.

## Marcatura
| Elemento | Tipo | Marcatura |
|---|---|---|
| payments | tabella | soldi |
| profiles | tabella | dati |
| \`admin-process-refund\` | function | soldi, accessi |

## Backlog
- \`BACKLOG.md\`: una voce per riga, con codice E123

## Fuori perimetro
- testi e traduzioni
`;

const con = (da, a) => BUONO.replace(da, a);

test('un intento completo è valido, e il riepilogo conta giusto', () => {
  const { errori, avvisi, riepilogo } = controllaIntento(BUONO);
  assert.deepEqual(errori, []);
  assert.deepEqual(avvisi, []);
  assert.deepEqual(riepilogo, {
    ruoli: 3, regole_ferree: 2, principi: 1, marcati: 3,
    per_marcatura: { soldi: 2, dati: 1, accessi: 1 }, backlog: 1, fuori_perimetro: 1,
  });
});

test('il modello vuoto non passa: è pieno di segnaposto', () => {
  const { errori } = controllaIntento(MODELLO);
  assert.ok(errori.some((e) => /segnaposto/.test(e)));
  assert.ok(errori.some((e) => /RF-1/.test(e)));
});

test('una regola ferrea senza idea di test è un errore', () => {
  const { errori } = controllaIntento(con(/ · idea di test: due rimborsi[^\n]*/, ''));
  assert.deepEqual(errori, ['RF-2: manca "· idea di test: ...".']);
});

test(`più di ${MASSIMO_REGOLE} regole ferree è un errore`, () => {
  const tante = Array.from({ length: 11 }, (_, i) => `- RF-${i + 1}: Regola numero ${i + 1}. · idea di test: prova ${i + 1}.`).join('\n');
  const { errori } = controllaIntento(con(/- RF-1:[\s\S]*?\n\n## Principi/, `${tante}\n\n## Principi`));
  assert.ok(errori.some((e) => /sono 11: il massimo è 10/.test(e)));
});

test('due regole con lo stesso numero, e una senza identificativo', () => {
  assert.ok(controllaIntento(con('- RF-2:', '- RF-1:')).errori.some((e) => /stesso numero/.test(e)));
  assert.ok(controllaIntento(con('- RF-2:', '- Regola:')).errori.some((e) => /senza identificativo/.test(e)));
});

test('una parola vaga in una regola ferrea dà un avviso, non un errore', () => {
  const { errori, avvisi } = controllaIntento(con('La somma rimborsata non supera mai', 'La somma rimborsata non dovrebbe superare'));
  assert.deepEqual(errori, []);
  assert.ok(avvisi.some((a) => /RF-2: contiene una parola vaga/.test(a)));
});

test('la marcatura accetta solo soldi, dati, accessi', () => {
  const { errori } = controllaIntento(con('| payments | tabella | soldi |', '| payments | tabella | importante |'));
  assert.ok(errori.some((e) => /Marcatura di "payments"/.test(e)));
});

test('senza nessun elemento "soldi" c\'è un avviso', () => {
  const testo = BUONO.replace('| payments | tabella | soldi |\n', '').replace('soldi, accessi', 'accessi');
  const { errori, avvisi } = controllaIntento(testo);
  assert.deepEqual(errori, []);
  assert.ok(avvisi.some((a) => /Nessun elemento è marcato "soldi"/.test(a)));
});

test('una sezione mancante è un errore', () => {
  const { errori } = controllaIntento(con(/## Fuori perimetro[\s\S]*$/, ''));
  assert.deepEqual(errori, ['Manca la sezione "## Fuori perimetro".']);
});

test('con --repo controlla che i file di backlog esistano', () => {
  const repo = mkdtempSync(join(tmpdir(), 'manoscritto-intento-'));
  try {
    assert.ok(controllaIntento(BUONO, { repo }).errori.some((e) => /"BACKLOG.md" non esiste/.test(e)));
    writeFileSync(join(repo, 'BACKLOG.md'), '- E1 qualcosa\n');
    assert.deepEqual(controllaIntento(BUONO, { repo }).errori, []);
  } finally { rmSync(repo, { recursive: true, force: true }); }
});

test('la riga "Aggiornato" con segnaposto è solo un avviso: manca la conferma del founder', () => {
  const { errori, avvisi } = controllaIntento(con('Aggiornato: 18/11/2026 · confermato da: Founder', 'Aggiornato: <data> · confermato da: <founder>'));
  assert.deepEqual(errori, []);
  assert.ok(avvisi.some((a) => /non ha confermato/.test(a)));
});
