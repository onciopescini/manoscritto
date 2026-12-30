import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leggiControlli, matrice, comeMarkdown } from './matrice-controlli.mjs';
import { leggiManoscritto } from './lib/manoscritto.mjs';
import { soloControlli } from './pacchetto-lente.mjs';
import { aggiungi } from './unisci-parti.mjs';

const BASE = `# Rimborsi
Famiglia: rimborso · marcatura: soldi · scritta: 18/11/2026 · commit: abc
Verifica fatti: 1 frasi · 1 vere · 0 corrette · 0 non verificate

## Flusso — admin
1. Rimborsa — \`src/admin.ts:10\` \`rimborsa\`  [vera]
`;
const ADMIN = `## Controlli in ingresso

### rimborso dell'admin
- Chi può chiamare: presente — 403 se non è admin — \`src/admin.ts:5-8\` \`isAdmin\`
- Soglia di approvazione: presente — sopra 50 aspetta un'approvazione — \`src/admin.ts:20\` \`SOGLIA\`
- Stati della prenotazione ammessi: assente — cercato \`status\` nel file: nessuna lettura — \`src/admin.ts:1-40\` \`rimborsa\`
`;
const HOST = `## Controlli in ingresso

### rimborso dell'host
- Chi può chiamare: presente — solo l'host della prenotazione — \`src/host.ts:5\` \`host_id\`
- Soglia di approvazione: assente — nessuna soglia: cercato \`SOGLIA\` e \`quarantine\` — \`src/host.ts:1-60\` \`rimborsa\`
- Stati della prenotazione ammessi: assente nel server — il blocco sta solo nella pagina — \`src/host.ts:1-60\` \`rimborsa\`
`;

test('aggiungi: le sezioni nuove vanno in fondo con il nome della parte, e ciò che era verificato resta com\'è', () => {
  const testo = aggiungi(BASE, [{ parte: 'admin', testo: ADMIN }, { parte: 'host', testo: HOST }]);
  assert.ok(testo.startsWith(BASE.trimEnd()));
  assert.ok(testo.includes('## Controlli in ingresso — admin') && testo.includes('## Controlli in ingresso — host'));
  const { frasi } = leggiManoscritto(testo);
  assert.equal(frasi.length, 7);
  assert.equal(frasi[0].marca, 'vera');
  assert.ok(frasi.slice(1).every((f) => f.problemi.length === 0 && f.sezione.startsWith('Controlli in ingresso')));
});

test('matrice: un controllo presente su una strada e assente sull\'altra è un\'asimmetria', () => {
  const testo = aggiungi(BASE, [{ parte: 'admin', testo: ADMIN }, { parte: 'host', testo: HOST }]).replace('`SOGLIA`\n', '`SOGLIA`  [vera]\n');
  const celle = leggiControlli(testo);
  assert.equal(celle.length, 6);
  assert.deepEqual(celle[1], { parte: 'admin', ingresso: 'rimborso dell\'admin', controllo: 'Soglia di approvazione', stato: 'presente', dove: null,
    nota: 'sopra 50 aspetta un\'approvazione', ancore: ['src/admin.ts:20'], verificata: true });
  assert.equal(celle[5].dove, 'nel server');
  const righe = matrice(celle);
  assert.deepEqual(righe.map((r) => [r.controllo, r.presenti.length, r.assenti.length, r.asimmetrico]), [
    ['Chi può chiamare', 2, 0, false],
    ['Soglia di approvazione', 1, 1, true],
    ['Stati della prenotazione ammessi', 0, 2, false],
  ]);
  const md = comeMarkdown('rimborsi', righe);
  assert.match(md, /3 controlli · 6 celle · 1 celle "assente" su controlli che un'altra strada applica/);
  assert.match(md, /## Stati della prenotazione ammessi — assente ovunque/);
  assert.match(md, /- rimborso dell'host \(host\) — nessuna soglia: cercato `SOGLIA` e `quarantine` \(non verificata\) — `src\/host\.ts:1-60`/);
});

test('soloControlli: nella sezione dei controlli in ingresso si tiene tutto, anche le assenze', () => {
  const testo = '## Controlli in ingresso — host\n### rimborso dell\'host\n- Finestra di tempo: assente — nessun confronto con la data — `a.ts:1` `x`\n## Flusso — host\n### rimborso dell\'host\n1. Scrive la riga — `a.ts:2` `y`\n2. Rifiuta con 400 — `a.ts:3` `z`';
  const tenuto = soloControlli(testo);
  assert.ok(tenuto.includes('Finestra di tempo: assente'));
  assert.ok(tenuto.includes('Rifiuta con 400') && !tenuto.includes('Scrive la riga'));
});
