#!/usr/bin/env node
// confronto-diretto — l'esperimento del 18/11/2026: un revisore con contesto (legge direttamente il codice, con le
// regole dell'app e le lenti come lista di controllo) contro la catena manoscritto + revisori a contesto vuoto.
// Stessa area, stesse regole, stesse lenti, stesso schema dei rilievi, tetto di spesa dichiarato.
//
// Uso: node eval/confronto-diretto.mjs --repo <repo analizzato> --copia <copia neutra del codice> --funzionalita <id> [--tetto-per-parte 6]
// La copia neutra è una copia filtrata del codice, fuori dal repo, senza i documenti che fanno da banco di prova e
// senza i risultati della catena: il revisore lavora lì dentro. Scrive in <repo>/.manoscritto/.cache/confronto/.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { sezioniDi } from '../plugin/scripts/controlla-intento.mjs';
import { tutteLeLenti, leggiTipi, CARTELLA_LENTI } from '../plugin/scripts/pacchetto-lente.mjs';
import { estraiElenco, CAMPI } from '../plugin/scripts/rilievi.mjs';
import { eseguiLotto } from '../plugin/scripts/esegui-agente.mjs';
import { verificaAncora } from '../plugin/scripts/verifica-ancore.mjs';
import { ancoreDi } from '../plugin/scripts/lib/manoscritto.mjs';

const argv = process.argv.slice(2);
const opz = { 'tetto-per-parte': '6' };
for (let i = 0; i < argv.length; i += 2) opz[argv[i].replace(/^--/, '')] = argv[i + 1];
const repo = resolve(opz.repo);
const copia = resolve(opz.copia);
const funzionalita = opz.funzionalita;
const base = join(repo, '.manoscritto');
const uscita = join(base, '.cache', 'confronto');
mkdirSync(uscita, { recursive: true });

const intento = readFileSync(join(base, 'intento.md'), 'utf8');
const sez = sezioniDi(intento);
const prendi = (nome) => { for (const [t, r] of sez) if (t.toLowerCase().startsWith(nome.toLowerCase())) return r.join('\n').trim(); return ''; };
const grafo = JSON.parse(readFileSync(join(base, 'grafo.json'), 'utf8'));
const voce = grafo.funzionalita.find((f) => f.id === funzionalita);
const lenti = tutteLeLenti();
const tipi = leggiTipi(readFileSync(join(CARTELLA_LENTI, 'tipi-difetto.md'), 'utf8'));
const condivisi = voce.file.filter((f) => !voce.parti.some((p) => p.file.includes(f)));

const richiesta = (parte) => [
  `# Revisione della parte "${parte.id}" della funzionalità "${funzionalita}"`,
  '',
  'Lavori dentro una copia del progetto: la cartella in cui ti trovi. Leggi da lì.',
  '',
  '## File della parte',
  '', ...parte.file.map((f) => `- \`${f}\``), '',
  'Codice condiviso della funzionalità (leggi ciò che questi punti di ingresso usano):', ...condivisi.map((f) => `- \`${f}\``), '',
  'Documenti del progetto da consultare per sapere cosa è voluto e cosa è già noto: `CLAUDE.md`, `docs/STATO_CORRENTE.md` (lavori aperti),',
  '`docs/DORMIENTI.md` (difetti noti su percorsi poco usati), `docs/DECISIONI_2026-09-17.md`. Le definizioni delle funzioni del database',
  'sono in `supabase/migrations/` (vale l\'ultima per data); `supabase/schema_dump.sql` è vecchio.',
  '',
  '## L\'app e le sue regole',
  '', '### Scopo', '', prendi('Scopo'), '', '### Utenti e ruoli', '', prendi('Utenti e ruoli'),
  '', '### Regole ferree (non devono mai essere violate)', '', prendi('Regole ferree'), '', '### Principi', '', prendi('Principi'),
  '', '### Fuori perimetro (non va segnalato)', '', prendi('Fuori perimetro'),
  '',
  `## Le ${lenti.length} lenti: applicale tutte, una alla volta`,
  '', ...lenti.flatMap((l) => [`### Lente \`${l.id}\` — tipi di difetto ammessi: ${l.tipi_difetto.map((t) => `\`${t}\``).join(', ')}`, '', l.testo.replace(/^# .*\n/, '').trim(), '']),
  '## Tipi di difetto', '', ...Object.entries(tipi).map(([t, d]) => `- \`${t}\` — ${d}`), '',
  '## Come consegni',
  '',
  `Scrivi i rilievi nel file \`rilievi-${parte.id}.json\` (nella cartella in cui ti trovi): un elenco JSON, al massimo 30 rilievi,`,
  'dal più grave. Ogni rilievo ha esattamente questi campi:',
  '',
  '```json',
  JSON.stringify({ lente: 'id della lente che lo ha fatto emergere', funzionalita, titolo: 'Una riga: cosa succede di sbagliato',
    descrizione: 'Cosa succede e perché è sbagliato. Se è già tra i lavori aperti, di\' dove (file e riga).', ancore: ['percorso/del/file.ts:58-62'],
    simbolo: 'nomeCheCompareInQuelleRighe', tipo_difetto: 'uno dei tipi ammessi dalla lente', conseguenza: 'Cosa subisce in concreto un utente, o quanto denaro si sposta.',
    regola_violata: 'RF-3, P-9 oppure null', gravita_proposta: 'alta | media | bassa', motivazione_gravita: 'Perché quel livello.',
    prova_possibile: 'test | misura | ragionamento', misura_proposta: 'solo se prova_possibile = misura', confidenza: 'alta | media | bassa' }, null, 2),
  '```',
].join('\n');

const lavori = voce.parti.map((parte) => {
  const ingresso = join(uscita, `${funzionalita}.${parte.id}.richiesta.md`);
  writeFileSync(ingresso, richiesta(parte), 'utf8');
  return { agente: 'manoscritto:revisore-diretto', ingresso, uscita: join(uscita, `${funzionalita}.${parte.id}.risposta.txt`), parte: parte.id,
    cwd: copia, strumenti: 'Read,Grep,Glob,Write', permessi: 'acceptEdits', tettoUsd: Number(opz['tetto-per-parte']), timeoutS: 1800 };
});
console.log(`revisore con contesto · ${lavori.length} parti · tetto ${opz['tetto-per-parte']} USD a parte · copia: ${copia}`);
const esiti = await eseguiLotto(lavori, { paralleli: 3 });

const tutti = [];
const riepilogo = [];
for (const e of esiti) {
  const file = join(copia, `rilievi-${e.parte}.json`);
  const elenco = existsSync(file) ? estraiElenco(readFileSync(file, 'utf8')) : null;
  let validi = 0;
  const ancore = { ok: 0, spostate: 0, rotte: 0 };
  for (const r of elenco ?? []) {
    const completo = CAMPI.every((c) => c in r || c === 'misura_proposta') && Array.isArray(r.ancore) && r.ancore.length > 0 && r.tipo_difetto in tipi;
    if (!completo) continue;
    validi++;
    for (const grezza of r.ancore) {
      const a = ancoreDi(`\`${String(grezza).replace(/`/g, '')}\` \`${r.simbolo}\``)[0];
      const v = a ? verificaAncora(repo, a) : { esito: 'ancora-rotta' };
      ancore[{ 'ancora-ok': 'ok', 'ancora-spostata': 'spostate', 'ancora-rotta': 'rotte' }[v.esito]]++;
    }
    tutti.push({ ...r, parte: e.parte });
  }
  riepilogo.push({ parte: e.parte, ok: e.ok, errore: e.errore ?? null, modello: e.modelli?.join(','), turni: e.turni, secondi: Math.round((e.durata_ms ?? 0) / 1000), costo_usd: e.costo_usd,
    token_ingresso: e.token ? e.token.ingresso + e.token.scritti_in_cache + e.token.letti_da_cache : null, token_uscita: e.token?.uscita ?? null,
    rilievi: elenco?.length ?? 0, validi, ancore });
}
writeFileSync(join(uscita, `${funzionalita}.rilievi.json`), JSON.stringify(tutti, null, 1), 'utf8');
writeFileSync(join(uscita, `${funzionalita}.riepilogo.json`), JSON.stringify(riepilogo, null, 1), 'utf8');
for (const r of riepilogo) console.log(`${r.parte.padEnd(14)} ${r.ok ? 'ok' : `FALLITO (${r.errore})`} · ${r.modello} · ${r.turni} turni · ${r.secondi} s · ${r.costo_usd?.toFixed(2)} USD · rilievi ${r.rilievi} (validi ${r.validi}) · ancore ok ${r.ancore.ok}, spostate ${r.ancore.spostate}, rotte ${r.ancore.rotte}`);
console.log(`totale: ${tutti.length} rilievi validi · ${riepilogo.reduce((n, r) => n + (r.costo_usd ?? 0), 0).toFixed(2)} USD`);
