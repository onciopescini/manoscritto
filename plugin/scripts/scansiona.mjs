#!/usr/bin/env node
// scansiona — una scansione completa di una funzionalità (master §4.1): triage con tutte le lenti, filtri,
// passata profonda sui rilievi che la meritano, registro dei buchi e report.
// I modelli lavorano solo in due punti (triage e passata profonda, più l'arbitro dei casi ambigui del backlog),
// come processi separati e isolati. Tutto il resto è deterministico.
//
// Uso: node scansiona.mjs <funzionalità> --repo <cartella> [--parte <id>] [--tetto-usd 3] [--massimo-token 45000] [--senza-profonda]
// Scrive in <repo>/.manoscritto/: buchi.json, buchi.md, domande.md, zona-grigia.md, scansioni/<data>.md.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { leggiFiltrato } from './filtro-segreti.mjs';
import { ancoreDi } from './lib/manoscritto.mjs';
import { sezioniDi } from './controlla-intento.mjs';
import { tutteLeLenti, leggiTipi, pacchettiPerLente, CARTELLA_LENTI } from './pacchetto-lente.mjs';
import { estraiElenco, validaRilievi, CAMPI } from './rilievi.mjs';
import { eseguiLotto } from './esegui-agente.mjs';
import { deduplica, leggiMarcatura, elementiToccati, gravita, fileDiBacklog, vociDiBacklog, confrontaBacklog } from './filtri.mjs';
import { leggiRegistro, scriviRegistro, statoIniziale, unisciScansione } from './stati.mjs';
import { scriviReport } from './report.mjs';
import { registra } from './telemetria.mjs';

const CONTESTO_PROFONDA = 60; // righe attorno a ogni ancora che la passata profonda riceve
const ESITI_PROFONDA = ['confermato', 'smentito', 'da-misurare', 'zona-grigia'];
const ancora = (grezza) => ancoreDi(`\`${String(grezza).replace(/`/g, '')}\``)[0];
const somma = (lista, campo) => lista.reduce((n, x) => n + (x[campo] ?? 0), 0);
const tokenIn = (e) => (e.token ? e.token.ingresso + e.token.scritti_in_cache + e.token.letti_da_cache : 0);

/** Quali buchi meritano la passata profonda (§9): gravità alta, o confidenza alta, o visti da almeno due lenti. */
export function daApprofondire(buco) {
  return buco.backlog.esito !== 'tracciato' && (buco.gravita === 'alta' || buco.confidenza === 'alta' || buco.lenti.length >= 2);
}

/** Il documento che riceve la passata profonda per un buco: regole, rilievo, codice con più contesto. */
export function pacchettoProfonda({ repo, buco, intento, tipi }) {
  const sez = sezioniDi(intento);
  const prendi = (nome) => { for (const [t, r] of sez) if (t.toLowerCase().startsWith(nome.toLowerCase())) return r.join('\n').trim(); return ''; };
  const perFile = new Map();
  for (const a of buco.ancore.map(ancora).filter(Boolean)) perFile.set(a.percorso, [...(perFile.get(a.percorso) ?? []), [Math.max(1, a.da - CONTESTO_PROFONDA), a.a + CONTESTO_PROFONDA]]);
  const codice = [];
  const mostrati = {};
  for (const [file, lista] of perFile) {
    const letto = leggiFiltrato(repo, file);
    if (letto.escluso) continue;
    const righe = letto.testo.split('\n');
    lista.sort((x, y) => x[0] - y[0]);
    const uniti = [];
    for (const [da, a] of lista) { const u = uniti[uniti.length - 1]; if (u && da <= u[1] + 1) u[1] = Math.max(u[1], a); else uniti.push([da, a]); }
    mostrati[file] = [];
    for (const [da, fine] of uniti) {
      const a = Math.min(fine, righe.length);
      mostrati[file].push([da, a]);
      codice.push(`### \`${file}\` righe ${da}-${a}`, '', '```', ...righe.slice(da - 1, a).map((r, i) => `${String(da + i).padStart(5)} | ${r}`), '```', '');
    }
  }
  const rilievo = Object.fromEntries(CAMPI.map((c) => [c, buco[c] ?? null]));
  const regole = [...prendi('Regole ferree').matchAll(/^\s*-\s+(RF-\d+):/gm)].map((m) => m[1]);
  const testo = [
    `# Rilievo da confermare o smentire — ${buco.funzionalita}`,
    '',
    'Tutto ciò che puoi usare è in questo documento.',
    '',
    '## 1. L\'app e le sue regole',
    '', '### Scopo', '', prendi('Scopo'), '', '### Utenti e ruoli', '', prendi('Utenti e ruoli'),
    '', '### Regole ferree', '', prendi('Regole ferree'), '', '### Principi', '', prendi('Principi'),
    '', '### Fuori perimetro', '', prendi('Fuori perimetro'),
    '',
    '## 2. Il rilievo della prima lettura',
    '',
    `Trovato dalle lenti: ${buco.lenti.join(', ')}.${buco.uniti?.length ? ` Altri revisori lo hanno descritto così: ${buco.uniti.map((u) => `"${u.titolo}"`).join('; ')}.` : ''}`,
    '', '```json', JSON.stringify(rilievo, null, 2), '```',
    '',
    '## 3. Il codice',
    '', ...codice,
    '## 4. Come rispondi',
    '',
    'Rispondi solo con questo oggetto JSON, senza testo prima o dopo:',
    '',
    '```json',
    JSON.stringify({
      esito: 'confermato | smentito | da-misurare | zona-grigia',
      motivo: 'Una riga: perché, citando la riga di codice che lo decide.',
      comportamento_atteso: 'Una riga: cosa dovrebbe fare il codice in questo caso (null se smentito).',
      rilievo: { '…': 'il rilievo qui sopra con tutti i campi, corretti e precisati da te (null se smentito)' },
    }, null, 2),
    '```',
    '',
    '- `confermato`: il codice fa ciò che il rilievo dice e la conseguenza è concreta.',
    '- `smentito`: il codice mostrato lo esclude. Cita la riga.',
    '- `da-misurare`: dipende da un servizio esterno o da quante righe reali esistono. Metti in `rilievo.misura_proposta` la prova che lo deciderebbe e `prova_possibile: "misura"`.',
    '- `zona-grigia`: il caso esiste ma non ha una conseguenza concreta per un utente.',
    `- Nel rilievo: \`lente\` e \`funzionalita\` restano come sono; \`ancore\` solo tra le righe della sezione 3; \`tipo_difetto\` uno tra ${Object.keys(tipi).map((t) => `\`${t}\``).join(', ')}; \`regola_violata\` una tra ${regole.join(', ')} oppure null.`,
  ].join('\n');
  return { testo, indice: { lente: buco.lente, funzionalita: buco.funzionalita, tipi: Object.keys(tipi), regole, file: mostrati } };
}

/** Legge la risposta della passata profonda. */
export function leggiProfonda(risposta, indice, vocabolario) {
  const testo = String(risposta);
  let j = null;
  for (const c of [testo.trim(), /```(?:json)?\s*([\s\S]*?)```/.exec(testo)?.[1], testo.slice(testo.indexOf('{'), testo.lastIndexOf('}') + 1)]) {
    if (!c) continue;
    try { j = JSON.parse(c); break; } catch { /* prossimo */ }
  }
  if (!j || !ESITI_PROFONDA.includes(j.esito)) return { ok: false, errore: 'risposta non leggibile' };
  if (j.esito === 'smentito') return { ok: true, esito: 'smentito', motivo: String(j.motivo ?? ''), rilievo: null, comportamento_atteso: null };
  const v = validaRilievi([j.rilievo], indice, { vocabolario });
  return { ok: true, esito: j.esito, motivo: String(j.motivo ?? ''), comportamento_atteso: j.comportamento_atteso ?? null,
    rilievo: v.validi[0] ?? null, scarto: v.scartati[0]?.errori.join('; ') ?? null };
}

async function principale(argv) {
  const opz = { repo: process.cwd(), parte: [], 'tetto-usd': '3', 'massimo-token': '45000' };
  const liberi = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--senza-profonda') opz.senzaProfonda = true;
    else if (argv[i] === '--parte') opz.parte.push(argv[++i]);
    else if (argv[i].startsWith('--')) opz[argv[i].slice(2)] = argv[++i];
    else liberi.push(argv[i]);
  }
  const funzionalita = liberi[0];
  if (!funzionalita) { console.error('uso: scansiona.mjs <funzionalità> --repo <cartella> [--parte <id>]… [--tetto-usd 3] [--senza-profonda]'); return 64; }
  const repo = resolve(opz.repo);
  const base = join(repo, '.manoscritto');
  const tetto = Number(opz['tetto-usd']);
  const inizio = Date.now();
  const adesso = new Date();
  const id = `${adesso.getFullYear()}-${String(adesso.getMonth() + 1).padStart(2, '0')}-${String(adesso.getDate()).padStart(2, '0')}-${String(adesso.getHours()).padStart(2, '0')}${String(adesso.getMinutes()).padStart(2, '0')}`;
  const lavoro = join(base, '.cache', 'scansioni', id);
  mkdirSync(lavoro, { recursive: true });

  const intento = readFileSync(join(base, 'intento.md'), 'utf8');
  const grafo = JSON.parse(readFileSync(join(base, 'grafo.json'), 'utf8'));
  const voce = grafo.funzionalita.find((f) => f.id === funzionalita);
  if (!voce) { console.error(`"${funzionalita}" non è nel grafo`); return 1; }
  const parti = opz.parte.length ? opz.parte : (voce.parti?.map((p) => p.id) ?? [null]);
  const scelte = typeof opz.lente === 'string' ? opz.lente.split(',') : null; // --lente a,b : solo alcune lenti
  const lenti = tutteLeLenti().filter((l) => !scelte || scelte.includes(l.id));
  if (lenti.length === 0) { console.error(`nessuna lente corrisponde a "${opz.lente}"`); return 1; }
  const tipi = leggiTipi(readFileSync(join(CARTELLA_LENTI, 'tipi-difetto.md'), 'utf8'));
  const errori = [];
  let costo = 0;
  const oltreTetto = () => costo >= tetto;
  console.log(`scansione ${id} · ${funzionalita} · parti: ${parti.filter(Boolean).join(', ') || 'intera'} · tetto ${tetto.toFixed(2)} USD`);

  // ── 1. Triage: un pacchetto (o più) per lente e per parte ──────────────────────────────────────────────
  const lavori = [];
  for (const parte of parti) {
    for (const lente of lenti) {
      // Una lente di confronto guarda tutta la funzionalità in un pacchetto solo: si prepara una volta, non per parte.
      if (lente.confronto && parte !== parti[0]) continue;
      const diParte = lente.confronto ? null : parte;
      let pacchetti = [];
      try { pacchetti = pacchettiPerLente({ repo, funzionalita, parte: diParte, lente, tipi, massimoToken: Number(opz['massimo-token']) }); } catch (e) { errori.push(`${lente.id}/${diParte}: ${e.message}`); }
      pacchetti.forEach((p, n) => {
        const nome = `${diParte ?? 'tutto'}.${lente.id}-${String(n + 1).padStart(2, '0')}`;
        writeFileSync(join(lavoro, `${nome}.md`), p.testo, 'utf8');
        lavori.push({ agente: `manoscritto:${lente.agente}`, ingresso: join(lavoro, `${nome}.md`), uscita: join(lavoro, `${nome}.risposta.txt`), lente: lente.id, parte: diParte, indice: p.indice });
      });
    }
  }
  console.log(`triage: ${lavori.length} pacchetti · circa ${somma(lavori.map((l) => l.indice), 'token_stimati').toLocaleString('it-IT')} token in ingresso`);
  const esitiTriage = await eseguiLotto(lavori, { paralleli: 8, fermaSe: oltreTetto, avanzamento: (e) => { costo += e.costo_usd ?? 0; } });

  const rilievi = [];
  const perLente = lenti.map((l) => ({ lente: l.id, pacchetti: 0, validi: 0, scartati: 0, costo_usd: 0 }));
  for (const e of esitiTriage) {
    const riga = perLente.find((l) => l.lente === e.lente);
    riga.pacchetti++;
    riga.costo_usd += e.costo_usd ?? 0;
    if (!e.ok) { errori.push(`triage ${basename(e.ingresso)}: ${e.errore ?? 'nessuna risposta'}`); continue; }
    registra(repo, { fase: 'triage', funzionalita, parte: e.parte ?? undefined, lente: e.lente, modello: e.modelli.join(','), chiamate: e.turni, durata_ms: e.durata_ms, costo_usd: e.costo_usd, token: tokenIn(e) + e.token.uscita, dettaglio: e.token, scansione: id });
    const v = validaRilievi(estraiElenco(readFileSync(e.uscita, 'utf8')), e.indice, { vocabolario: tipi });
    riga.validi += v.validi.length;
    riga.scartati += v.scartati.length;
    for (const s of v.scartati) errori.push(`rilievo scartato (${e.lente}): ${String(s.rilievo?.titolo ?? '').slice(0, 60)} — ${s.errori.join('; ')}`);
    rilievi.push(...v.validi);
  }

  // ── 2. Filtri: deduplica, gravità, backlog ────────────────────────────────────────────────────────────
  const marcatura = leggiMarcatura(intento);
  const voci = vociDiBacklog(repo, fileDiBacklog(intento));
  const cache = new Map();
  const buchi = deduplica(rilievi).map((b) => {
    const g = gravita(b, elementiToccati(repo, b, marcatura, { cache }));
    return { ...b, gravita: g.gravita, nota_gravita: g.nota, backlog: confrontaBacklog(b, voci) };
  });
  const ambigui = buchi.filter((b) => b.backlog.esito === 'ambiguo');
  let esitoArbitro = null;
  if (ambigui.length && !oltreTetto()) {
    const testo = ['# Buchi da confrontare con il backlog', '', ...ambigui.flatMap((b) => [
      `## Buco ${b.impronta}`, '', `Titolo: ${b.titolo}`, `Cosa succede: ${b.descrizione}`, `Dove: ${b.ancore.join(', ')} (simbolo ${b.simbolo})`, '',
      'Voci di backlog candidate:', ...b.backlog.candidate.map((c) => `- riferimento: ${c.riferimento}\n  testo: ${c.testo}`), '',
    ])].join('\n');
    writeFileSync(join(lavoro, 'backlog-ambigui.md'), testo, 'utf8');
    [esitoArbitro] = await eseguiLotto([{ agente: 'manoscritto:arbitro-backlog', ingresso: join(lavoro, 'backlog-ambigui.md'), uscita: join(lavoro, 'backlog-ambigui.risposta.txt') }]);
    costo += esitoArbitro.costo_usd ?? 0;
    if (esitoArbitro.ok) {
      for (const m of readFileSync(join(lavoro, 'backlog-ambigui.risposta.txt'), 'utf8').matchAll(/\{[^{}\n]*"impronta"[^{}\n]*\}/g)) {
        try {
          const r = JSON.parse(m[0]);
          const b = ambigui.find((x) => x.impronta === r.impronta);
          if (b) b.backlog = r.tracciato === true ? { ...b.backlog, esito: 'tracciato', riferimento: r.riferimento ?? b.backlog.riferimento, deciso_da: 'modello piccolo' } : { ...b.backlog, esito: 'nuovo', riferimento: null, deciso_da: 'modello piccolo' };
        } catch { /* riga non leggibile */ }
      }
    } else errori.push(`arbitro del backlog: ${esitoArbitro.errore ?? 'nessuna risposta'}`);
  }
  for (const b of buchi) if (b.backlog.esito === 'ambiguo') b.backlog = { ...b.backlog, esito: 'nuovo', riferimento: null, deciso_da: 'non deciso: trattato come nuovo' };

  // ── 3. Passata profonda ───────────────────────────────────────────────────────────────────────────────
  const scelti = opz.senzaProfonda ? [] : buchi.filter(daApprofondire);
  const lavoriProfonda = scelti.map((b) => {
    const p = pacchettoProfonda({ repo, buco: b, intento, tipi });
    writeFileSync(join(lavoro, `profonda.${b.impronta}.md`), p.testo, 'utf8');
    return { agente: 'manoscritto:goldfish-profonda', ingresso: join(lavoro, `profonda.${b.impronta}.md`), uscita: join(lavoro, `profonda.${b.impronta}.risposta.txt`), impronta: b.impronta, indice: p.indice };
  });
  console.log(`dopo i filtri: ${buchi.length} buchi (${buchi.filter((b) => b.backlog.esito === 'tracciato').length} già nel backlog) · passata profonda su ${lavoriProfonda.length} · speso finora ${costo.toFixed(2)} USD`);
  const esitiProfonda = await eseguiLotto(lavoriProfonda, { paralleli: 4, fermaSe: oltreTetto, avanzamento: (e) => { costo += e.costo_usd ?? 0; } });
  const conta = { confermato: 0, smentito: 0, 'da-misurare': 0, 'zona-grigia': 0 };
  for (const e of esitiProfonda) {
    const b = buchi.find((x) => x.impronta === e.impronta);
    if (!e.ok) { errori.push(`profonda ${e.impronta}: ${e.errore ?? 'nessuna risposta'}`); continue; }
    registra(repo, { fase: 'profonda', funzionalita, modello: e.modelli.join(','), chiamate: e.turni, durata_ms: e.durata_ms, costo_usd: e.costo_usd, token: tokenIn(e) + e.token.uscita, dettaglio: e.token, scansione: id });
    const p = leggiProfonda(readFileSync(e.uscita, 'utf8'), e.indice, tipi);
    if (!p.ok) { errori.push(`profonda ${e.impronta}: ${p.errore}`); continue; }
    conta[p.esito]++;
    b.esito_profonda = p.esito;
    b.motivo_esito = p.motivo;
    b.comportamento_atteso = p.comportamento_atteso;
    if (p.rilievo) { // i campi precisati dalla passata profonda sostituiscono quelli del triage; l'impronta resta quella
      Object.assign(b, p.rilievo);
      const g = gravita(b, elementiToccati(repo, b, marcatura, { cache }));
      Object.assign(b, { gravita: g.gravita, nota_gravita: g.nota });
    } else if (p.scarto) errori.push(`profonda ${e.impronta}: rilievo precisato non valido (${p.scarto}); tenuto quello del triage`);
  }

  // ── 4. Registro e report ──────────────────────────────────────────────────────────────────────────────
  for (const b of buchi) {
    b.stato = statoIniziale({ esitoProfonda: b.esito_profonda ?? null, provaPossibile: b.prova_possibile, gravita: b.gravita, confidenza: b.confidenza });
    b.prova = { grado: 'debole' }; // ragionamento, finché un test non lo dimostra (M5)
  }
  const registro = leggiRegistro(repo);
  const unione = unisciScansione(registro, buchi, { scansione: id });
  scriviRegistro(repo, registro);

  const passata = (nome, esiti) => ({ nome, modello: [...new Set(esiti.flatMap((e) => e.modelli ?? []))].join(', ') || '—', processi: esiti.filter((e) => e.ok).length,
    ingresso: esiti.reduce((n, e) => n + tokenIn(e), 0), uscita: esiti.reduce((n, e) => n + (e.token?.uscita ?? 0), 0), costo_usd: somma(esiti, 'costo_usd'), durata_ms: somma(esiti, 'durata_ms') });
  if (oltreTetto()) errori.push(`tetto di spesa raggiunto (${tetto.toFixed(2)} USD): alcuni processi non sono stati lanciati`);
  const scansione = {
    id, funzionalita, parti: parti.filter(Boolean), commit: grafo.commit, lenti: lenti.map((l) => ({ id: l.id, versione: l.versione })),
    durata_ms: Date.now() - inizio, costo_usd: costo, tetto_usd: tetto,
    passate: [passata('triage', esitiTriage), ...(esitoArbitro ? [passata('arbitro del backlog', [esitoArbitro])] : []), passata('profonda', esitiProfonda)],
    per_lente: perLente,
    rilievi_validi: rilievi.length, rilievi_scartati: somma(perLente, 'scartati'), dopo_deduplica: buchi.length, uniti: rilievi.length - buchi.length,
    noti: buchi.filter((b) => b.backlog.esito === 'tracciato').length, ambigui: ambigui.length,
    approfonditi: esitiProfonda.filter((e) => e.ok).length, confermati: conta.confermato, smentiti: conta.smentito, da_misurare: conta['da-misurare'], zona_grigia: conta['zona-grigia'],
    nuovi: unione.nuovi.length, rivisti: unione.rivisti.length, taciuti: unione.taciuti.length, test: [], errori,
  };
  scriviReport(repo, registro, scansione);
  writeFileSync(join(lavoro, 'scansione.json'), JSON.stringify(scansione, null, 1), 'utf8');

  console.log(`rilievi validi ${rilievi.length} → buchi ${buchi.length} · profonda: confermati ${conta.confermato}, smentiti ${conta.smentito}, da misurare ${conta['da-misurare']}, zona grigia ${conta['zona-grigia']}`);
  console.log(`registro: ${unione.nuovi.length} nuovi, ${unione.rivisti.length} rivisti, ${unione.taciuti.length} non riproposti · errori ${errori.length}`);
  console.log(`costo ${costo.toFixed(2)} USD · ${Math.round((Date.now() - inizio) / 1000)} s · report in ${base}`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principale(process.argv.slice(2)).then((codice) => { process.exitCode = codice; }, (e) => { console.error(`scansiona: ${e.stack ?? e.message}`); process.exitCode = 1; });
}
