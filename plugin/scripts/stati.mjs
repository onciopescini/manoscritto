// stati — il ciclo di vita di un buco (master §8.7) e il registro in cui vive: <repo>/.manoscritto/buchi.json.
// `buchi.md` è la vista per il founder e si rigenera da qui (report.mjs). Nessun modello.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';

export const STATI = ['aperto', 'da-misurare', 'confermato', 'rischio-accettato', 'chiuso', 'riaperto', 'non-confermato', 'zona-grigia'];
export const SCADENZA_RISCHIO_GIORNI = 90;

// Le transizioni di §8.7. Chiave: stato di partenza → evento → stato di arrivo.
export const TRANSIZIONI = {
  aperto: { 'founder-bug': 'confermato', 'founder-rischio': 'rischio-accettato', 'founder-non-bug': 'non-confermato', 'test-passa': 'non-confermato' },
  // Il founder è l'arbitro finale (§11): può decidere anche un buco che aspetta una misura. Aggiunta a §8.7.
  'da-misurare': { 'misura-conferma': 'aperto', 'misura-smentisce': 'non-confermato', 'founder-bug': 'confermato', 'founder-rischio': 'rischio-accettato', 'founder-non-bug': 'non-confermato' },
  confermato: { 'test-passa': 'chiuso' },
  chiuso: { 'test-fallisce': 'riaperto' },
  riaperto: { 'test-passa': 'chiuso', 'founder-rischio': 'rischio-accettato' },
  'rischio-accettato': { scadenza: 'aperto', 'file-cambiati': 'aperto' },
  'non-confermato': {},
  'zona-grigia': {},
};

const fileDi = (repo) => join(resolve(repo), '.manoscritto', 'buchi.json');

export function leggiRegistro(repo) {
  return existsSync(fileDi(repo)) ? JSON.parse(readFileSync(fileDi(repo), 'utf8')) : { versione: 1, buchi: {} };
}
export function scriviRegistro(repo, registro) {
  mkdirSync(join(resolve(repo), '.manoscritto'), { recursive: true });
  writeFileSync(fileDi(repo), JSON.stringify(registro, null, 1) + '\n', 'utf8');
}

/** Lo stato con cui un rilievo entra nel registro dopo i filtri e la passata profonda. */
export function statoIniziale({ esitoProfonda = null, provaPossibile = 'ragionamento', gravita = 'media', confidenza = 'media' }) {
  if (esitoProfonda === 'smentito') return 'non-confermato';
  if (esitoProfonda === 'zona-grigia') return 'zona-grigia';
  if (esitoProfonda === 'da-misurare' || provaPossibile === 'misura') return 'da-misurare';
  if (!esitoProfonda && gravita === 'bassa' && confidenza === 'bassa') return 'zona-grigia'; // senza conseguenza provata e mai approfondito
  return 'aperto';
}

/** Applica un evento. Il silenzio non è un evento: senza evento lo stato resta com'è. */
export function applica(buco, evento, { quando = new Date().toISOString(), nota = '' } = {}) {
  const arrivo = TRANSIZIONI[buco.stato]?.[evento];
  if (!arrivo) throw new Error(`da "${buco.stato}" l'evento "${evento}" non è ammesso`);
  const nuovo = { ...buco, stato: arrivo, aggiornato: quando, storia: [...(buco.storia ?? []), { quando, da: buco.stato, a: arrivo, evento, nota }] };
  if (arrivo === 'rischio-accettato') nuovo.scade = new Date(new Date(quando).getTime() + SCADENZA_RISCHIO_GIORNI * 86400000).toISOString().slice(0, 10);
  else delete nuovo.scade;
  return nuovo;
}

/**
 * Porta nel registro i buchi di una scansione. Un buco già presente non viene riproposto se è stato deciso
 * (rischio accettato, non confermato, chiuso): si aggiorna solo la data in cui è stato rivisto.
 */
export function unisciScansione(registro, buchi, { quando = new Date().toISOString(), scansione }) {
  const esito = { nuovi: [], rivisti: [], taciuti: [] };
  for (const b of buchi) {
    const vecchio = registro.buchi[b.impronta];
    if (!vecchio) {
      registro.buchi[b.impronta] = { ...b, scoperto: quando, aggiornato: quando, scansioni: [scansione], storia: [{ quando, da: null, a: b.stato, evento: 'scansione', nota: scansione }] };
      esito.nuovi.push(b.impronta);
    } else {
      vecchio.scansioni = [...new Set([...(vecchio.scansioni ?? []), scansione])];
      vecchio.rivisto = quando;
      if (['rischio-accettato', 'non-confermato', 'chiuso', 'zona-grigia'].includes(vecchio.stato)) esito.taciuti.push(b.impronta);
      else { Object.assign(vecchio, { lenti: [...new Set([...(vecchio.lenti ?? []), ...b.lenti])], ancore: b.ancore, backlog: b.backlog ?? vecchio.backlog }); esito.rivisti.push(b.impronta); }
    }
  }
  return esito;
}
