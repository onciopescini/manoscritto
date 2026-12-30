// report — genera dal registro i file che il founder legge (master §7.3, §7.4, §7.5). Nessun modello.

import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { LIVELLI } from './filtri.mjs';

export const MASSIMO_DOMANDE_NON_ALTE = 5;
const perGravita = (a, b) => LIVELLI.indexOf(b.gravita) - LIVELLI.indexOf(a.gravita) || String(a.scoperto).localeCompare(String(b.scoperto)) || a.impronta.localeCompare(b.impronta);
const cella = (v) => String(v ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
const giorno = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const eNoto = (b) => b.backlog && b.backlog.esito === 'tracciato';

function prova(b) {
  if (b.stato === 'da-misurare' || b.prova_possibile === 'misura') return `da misurare: ${b.misura_proposta ?? 'misura da definire'}`;
  return b.prova?.grado ?? 'debole';
}
const stato = (b) => (b.stato === 'rischio-accettato' && b.scade ? `rischio-accettato (scade ${giorno(b.scade)})` : b.stato);

/** Il prompt di correzione, pronto da incollare in Claude Code. */
export function promptDiCorrezione(b) {
  const righe = [
    `Correggi questo difetto nella funzionalità "${b.funzionalita}".`,
    '',
    `Cosa succede oggi: ${b.descrizione}`,
    `Dove: ${b.ancore.map((a) => `\`${a}\``).join(', ')} (simbolo \`${b.simbolo}\`)`,
    `Conseguenza: ${b.conseguenza}`,
  ];
  if (b.comportamento_atteso) righe.push(`Comportamento atteso: ${b.comportamento_atteso}`);
  if (b.regola_violata) righe.push(`Regola dell'app violata: ${b.regola_violata} (vedi .manoscritto/intento.md)`);
  righe.push('');
  if (b.prova?.test) righe.push(`Prova: il test \`${b.prova.test}\` oggi fallisce per questo motivo. Dopo la correzione deve passare. Non modificare il test.`);
  else if (b.stato === 'da-misurare' || b.prova_possibile === 'misura') righe.push(`Prima di correggere fai questa misura e fermati a riferire l'esito: ${b.misura_proposta ?? 'misura da definire'}`);
  else righe.push('Prima scrivi un test che fallisce oggi per questo motivo, poi correggi finché passa.');
  righe.push('Fai la correzione più piccola che basta, senza cambiare il comportamento altrove, e spiega in tre righe cosa hai cambiato.');
  return righe.join('\n');
}

export function buchiMd(registro, { oggi = new Date().toISOString() } = {}) {
  const tutti = Object.values(registro.buchi).filter((b) => b.stato !== 'zona-grigia').sort(perGravita);
  const riga = (b) => `| \`${b.impronta}\` | ${cella(b.funzionalita)} | ${cella(b.lenti.join(', '))} | ${cella(b.titolo)} | ${b.gravita} | ${cella(prova(b))} | ${cella(stato(b))} | ${eNoto(b) ? cella(b.backlog.riferimento) : 'nuovo'} | ${b.prova?.test ? `\`${b.prova.test}\`` : '—'} | [prompt](#${b.impronta}) |`;
  const testa = ['| impronta | funzionalità | lenti | titolo | gravità | prova | stato | backlog | test | prompt |', '|---|---|---|---|---|---|---|---|---|---|'];
  const nuovi = tutti.filter((b) => !eNoto(b) && b.stato !== 'non-confermato');
  const noti = tutti.filter((b) => eNoto(b) && b.stato !== 'non-confermato');
  const smentiti = tutti.filter((b) => b.stato === 'non-confermato');
  const conta = (lista, g) => lista.filter((b) => b.gravita === g).length;
  return [
    '# Buchi',
    `Aggiornato: ${giorno(oggi)} · nuovi: ${nuovi.length} (alti ${conta(nuovi, 'alta')}, medi ${conta(nuovi, 'media')}, bassi ${conta(nuovi, 'bassa')}) · già nel backlog: ${noti.length} · non confermati: ${smentiti.length}`,
    '',
    'Ordinati per gravità e poi per data. Un buco si chiude solo quando il suo test passa.',
    '',
    '## Nuovi',
    '', ...(nuovi.length ? [...testa, ...nuovi.map(riga)] : ['Nessun buco nuovo.']),
    '',
    '## Già nel backlog',
    '', ...(noti.length ? [...testa, ...noti.map(riga)] : ['Nessuno.']),
    '',
    '## Non confermati',
    '', ...(smentiti.length ? smentiti.map((b) => `- \`${b.impronta}\` ${cella(b.titolo)} — ${cella(b.motivo_esito ?? 'non confermato')}`) : ['Nessuno.']),
    '',
    '## Prompt di correzione',
    '', ...[...nuovi, ...noti].flatMap((b) => [`### ${b.impronta}`, '', `${b.titolo} · gravità ${b.gravita} · ${b.lenti.join(', ')}`, '', '```text', promptDiCorrezione(b), '```', '']),
  ].join('\n');
}

/** Le domande per il founder: tutte le alte, più al massimo 5 delle altre. Solo buchi nuovi e ancora senza risposta. */
export function domandeMd(registro, { oggi = new Date().toISOString() } = {}) {
  const inAttesa = Object.values(registro.buchi).filter((b) => ['aperto', 'da-misurare'].includes(b.stato) && !eNoto(b) && !b.risposta).sort(perGravita);
  const alte = inAttesa.filter((b) => b.gravita === 'alta');
  const altre = inAttesa.filter((b) => b.gravita !== 'alta');
  const scelte = [...alte, ...altre.slice(0, MASSIMO_DOMANDE_NON_ALTE)];
  const rinviate = altre.length - Math.min(altre.length, MASSIMO_DOMANDE_NON_ALTE);
  return [
    '# Domande',
    `Aggiornato: ${giorno(oggi)} · ${scelte.length} domande (${alte.length} di gravità alta) · rinviate alla prossima scansione: ${rinviate}`,
    '',
    'Per rispondere scrivi una lettera dopo "Risposta:". Lasciare vuoto non cambia nulla: il buco resta com\'è.',
    '',
    ...scelte.flatMap((b) => [
      `### ${b.impronta} — ${b.titolo} (${b.gravita})`,
      `Cosa succede: ${cella(b.conseguenza)}`,
      `Domanda: ${b.stato === 'da-misurare' ? `Questo dipende da una misura (${cella(b.misura_proposta ?? 'da definire')}). La facciamo?` : 'È un difetto da correggere?'}`,
      'A) è un bug, lo correggo   B) è un bug, accetto il rischio   C) non è un bug, perché: ___   D) altro: ___',
      `Comportamento atteso proposto: ${cella(b.comportamento_atteso ?? 'da definire con te')} → confermi? sì / no, invece: ___`,
      'Risposta: ',
      '',
    ]),
  ].join('\n');
}

export function zonaGrigiaMd(registro, { oggi = new Date().toISOString() } = {}) {
  const grigi = Object.values(registro.buchi).filter((b) => b.stato === 'zona-grigia').sort(perGravita);
  return [
    '# Zona grigia',
    `Aggiornato: ${giorno(oggi)} · ${grigi.length} voci`,
    '',
    'Casi non gestiti senza una conseguenza concreta provata. Non sono tra i buchi e non generano domande.',
    '',
    ...(grigi.length ? grigi.map((b) => `- \`${b.impronta}\` **${cella(b.titolo)}** (${b.lenti.join(', ')}) — ${cella(b.motivo_esito ?? b.conseguenza)} — ${b.ancore.map((a) => `\`${a}\``).join(', ')}`) : ['Nessuna voce.']),
    '',
  ].join('\n');
}

export function scansioneMd(s) {
  const riga = (v) => `| ${v.map(cella).join(' | ')} |`;
  return [
    `# Scansione ${s.id}`,
    '',
    `Funzionalità: ${s.funzionalita}${s.parti?.length ? ` (parti: ${s.parti.join(', ')})` : ''} · commit del repo: ${s.commit ?? 'non noto'} · lenti: ${s.lenti.map((l) => `${l.id} v${l.versione}`).join(', ')}`,
    `Durata: ${Math.round(s.durata_ms / 1000)} s · costo: ${s.costo_usd.toFixed(2)} USD${s.tetto_usd ? ` (tetto dichiarato ${s.tetto_usd.toFixed(2)} USD)` : ''}`,
    '',
    '## Passate',
    '', riga(['Passata', 'Modello', 'Processi', 'Token in ingresso', 'Token in uscita', 'Costo USD', 'Secondi']), '|---|---|---|---|---|---|---|',
    ...s.passate.map((p) => riga([p.nome, p.modello, p.processi, p.ingresso.toLocaleString('it-IT'), p.uscita.toLocaleString('it-IT'), p.costo_usd.toFixed(4), Math.round(p.durata_ms / 1000)])),
    '',
    '## Rilievi per lente (triage)',
    '', riga(['Lente', 'Pacchetti', 'Rilievi validi', 'Scartati', 'Costo USD']), '|---|---|---|---|---|',
    ...s.per_lente.map((l) => riga([l.lente, l.pacchetti, l.validi, l.scartati, l.costo_usd.toFixed(4)])),
    '',
    '## Dai rilievi ai buchi',
    '',
    `- Rilievi validi: ${s.rilievi_validi} · scartati dal controllo dello schema: ${s.rilievi_scartati}`,
    `- Dopo la deduplica: ${s.dopo_deduplica} (${s.uniti} rilievi uniti ad altri)`,
    `- Già nel backlog: ${s.noti} · casi ambigui decisi dal modello piccolo: ${s.ambigui}`,
    `- Passata profonda su ${s.approfonditi}: confermati ${s.confermati}, smentiti ${s.smentiti}, da misurare ${s.da_misurare}, zona grigia ${s.zona_grigia}`,
    `- Buchi nuovi entrati nel registro: ${s.nuovi} · già presenti e rivisti: ${s.rivisti} · già decisi e non riproposti: ${s.taciuti}`,
    '',
    '## Test generati',
    '', ...(s.test?.length ? s.test.map((t) => `- \`${t.file}\` (${t.impronta}): ${t.esito}`) : ['Nessuno in questa scansione.']),
    '',
    '## Errori',
    '', ...(s.errori?.length ? s.errori.map((e) => `- ${e}`) : ['Nessuno.']),
    '',
  ].join('\n');
}

/** Scrive buchi.md, domande.md, zona-grigia.md e, se c'è, il registro della scansione. */
export function scriviReport(repo, registro, scansione = null) {
  const base = join(resolve(repo), '.manoscritto');
  writeFileSync(join(base, 'buchi.md'), buchiMd(registro), 'utf8');
  writeFileSync(join(base, 'domande.md'), domandeMd(registro), 'utf8');
  writeFileSync(join(base, 'zona-grigia.md'), zonaGrigiaMd(registro), 'utf8');
  if (scansione) {
    mkdirSync(join(base, 'scansioni'), { recursive: true });
    writeFileSync(join(base, 'scansioni', `${scansione.id}.md`), scansioneMd(scansione), 'utf8');
  }
}
