import assert from 'node:assert/strict';
import test from 'node:test';
import {mergeRouteLinks} from '../scripts/sync/core.mjs';
import {findRouteLinks} from '../scripts/sync/routes.mjs';
import {dailyDeliveryDecision, dailyMessages, deliverDigest, digestMessages, raceNews, sendMessage} from '../scripts/telegram/digest.mjs';

const date = '2026-11-13';
const race = {id: 'a', name: 'Cursa A & B', town: 'Catarroja', date: '2026-12-01', time: '09:00',
  distances: [5, 10], url: 'https://example.org/carrera?a=1&b=2'};

test('prioritza el matí, recupera els retards i evita repetir el resum del dia local', () => {
  const at = (iso, state = {}, scheduled = true) => dailyDeliveryDecision(state, new Date(iso), scheduled);
  assert.equal(at('2026-11-19T08:59:00Z'), 'waiting');
  assert.equal(at('2026-11-19T09:17:00Z'), 'send');
  assert.equal(at('2026-07-19T08:17:00Z'), 'send');
  assert.equal(at('2026-11-19T18:26:00Z'), 'send');
  assert.equal(at('2026-11-19T21:00:00Z'), 'waiting');
  assert.equal(at('2026-11-19T18:26:00Z', {lastSentDay: '2026-11-19'}), 'already-sent');
  assert.equal(at('2026-11-20T09:17:00Z', {lastSentDay: '2026-11-19'}), 'send');
  assert.equal(at('2026-11-19T07:00:00Z', {}, false), 'send');
  assert.equal(at('2026-11-19T09:17:00Z', {lastSentDay: '2026-11-19', pending: {}}), 'send');
});

test('el resum diari confirma els dies sense novetats i indica consultes parcials o antigues', () => {
  const sync = {checkedAt: '2026-11-13T09:00:00Z', status: 'ok'};
  const [message] = dailyMessages([], date, sync);
  assert.match(message, /Hui no hi ha novetats/);
  assert.match(message, /Consulta completada/);
  assert.doesNotMatch(message, /Pendent d’una consulta/);
  const [partial] = dailyMessages([], date, {...sync, status: 'partial', sources: [{name: 'Multiesport', status: 'partial'}]});
  assert.match(partial, /Consulta parcial/);
  assert.match(partial, /Multiesport/);
  const [detail] = dailyMessages([], date, {...sync,status:'partial',sources:[{name:'Multiesport',status:'partial',errors:1,read:15}]});
  assert.match(detail,/Multiesport \(1 incidència; 15 fitxes llegides\)/);
  assert.match(dailyMessages([], '2026-11-14', sync)[0], /Pendent d’una consulta de hui/);
  assert.match(dailyMessages([], date, undefined)[0], /Estat de consulta desconegut/);
});

test('Telegram conserva els fragments pendents quan s’acaba l’hora de publicació', async () => {
  const pending = {catalog: 'new', parts: [{text: 'primer'}, {text: 'segon'}]};
  const state = {catalog: 'old', pending};
  const done = await deliverDigest(state, date, () => {}, async text => {
    assert.equal(text, 'primer');
    return {status: 'sent', messageId: 1};
  }, () => pending.parts[0].messageId === undefined);
  assert.equal(done, false);
  assert.equal(state.catalog, 'old');
  assert.deepEqual(state.pending.parts, [{text: 'primer', messageId: 1}, {text: 'segon'}]);
});

test('Telegram envia canvis de carrera i cancel·lacions explícites i ignora actualitzacions tècniques', () => {
  const cancelled = {...race, id: 'cancelled'};
  const deleted = {...race, id: 'deleted'};
  const expired = {...race, id: 'expired', date: '2026-11-12'};
  const before = {races: [race, cancelled, deleted, expired]};
  const after = {races: [
    {...race, date: '2026-12-02', distances: [10, 5], checkedAt: 'new'},
    {...race, id: 'new'},
  ]};
  const news = raceNews(before, after, new Set(['cancelled', 'expired']), date);
  assert.deepEqual(news.map(item => item.label), ['Nova carrera', 'Cancel·lada', 'Canvi']);
  assert.deepEqual(news.at(-1).details, ['Data: 01/12/2026 → 02/12/2026']);
  assert.match(digestMessages(news, date)[0], /Cursa A &amp; B/);
  assert.match(digestMessages(news, date)[0], /\?a=1&amp;b=2/);
  const named = raceNews({races: []}, {sources: [{id: 'fdm', name: 'Fundació Esportiva Municipal'}, {id: 'vcr', name: 'Valencia Ciudad del Running'}],
    races: [{...race, sourceIds: ['vcr', 'fdm']}]}, new Set(), date);
  assert.match(digestMessages(named, date)[0], /\nFonts: Valencia Ciudad del Running, Fundació Esportiva Municipal/);
  assert.match(digestMessages(raceNews({races: []}, {races: [{...race, sourceIds: ['fdm']}]}, new Set(), date), date)[0], /\nFont: fdm/);
  assert.deepEqual(digestMessages(raceNews(before, before, new Set(), date), date), []);
});

test('Telegram conserva fragments lliurats i reintenta un rebuig explícit', async () => {
  const state = {catalog: 'old', pending: {catalog: 'new', parts: [{text: 'primer'}, {text: 'segon'}]}};
  const saves = [];
  const save = value => saves.push(structuredClone(value));
  await assert.rejects(deliverDigest(state, date, save, async text => text === 'primer'
    ? {status: 'sent', messageId: 1} : {status: 'rejected', code: 429}), /429/);
  assert.equal(state.catalog, 'old');
  assert.equal(state.pending.parts[0].messageId, 1);
  assert.equal(state.pending.parts[1].inFlight, undefined);
  await deliverDigest(state, date, save, async text => {
    assert.equal(text, 'segon');
    return {status: 'sent', messageId: 2};
  });
  assert.deepEqual(state, {catalog: 'new', lastSentDay: date});
  assert.equal(saves[0].pending.parts[0].inFlight, true);
});

test('Telegram deixa constància d’un lliurament incert sense revelar el token', async () => {
  const state = {catalog: 'old', pending: {catalog: 'new', parts: [{text: 'resum'}]}};
  const send = message => sendMessage({token: 'secret', channel: '@agenda', message,
    fetchImpl: async () => { throw Error('secret'); }});
  await assert.rejects(deliverDigest(state, date, () => {}, send), /^Error: Lliurament incert\./);
  assert.equal(state.pending.parts[0].inFlight, true);
});

test('incorpora un GPX amb modalitat i edició acreditades i conserva els dubtes per a revisar', () => {
  const source = 'https://example.org/carrera';
  const routeLinks = findRouteLinks(`
    <a href="/track_10k_2026.gpx">Track 10K</a>
    <a href="/track_10k_2025.gpx">Track 10K</a>
    <a href="/reglament-2026.pdf">Reglament</a>
    <a href="/mapa">Recorregut</a>
    <a href="javascript:alert(1)">Track</a>
    <iframe src="https://es.wikiloc.com/wikiloc/embedv2.do?id=123456"></iframe>
  `, source);
  const existing = {...race, routes: [{url: 'https://example.org/antic.gpx', year: 2024}]};
  const pending = mergeRouteLinks(existing, {...race, sourceId: 'source', routeLinks});
  assert.deepEqual(existing.routes.map(route => route.year), [2024, 2026]);
  assert.equal(existing.routes[1].modality, '10 km');
  assert.equal(pending.length, 3);
  assert.equal(pending.at(-1).url, 'https://es.wikiloc.com/wikiloc/view.do?id=123456');
});

test('Telegram distingix una carrera recuperada d’una nova o modificada i no anuncia que s’amaga', () => {
  const hidden = {...race, withdrawal: {days: ['2026-11-10', '2026-11-11', '2026-11-12'], hiddenAt: '2026-11-12'}};
  const news = (before, after) => raceNews({races: before}, {races: after}, new Set(), date);
  assert.deepEqual(news([race], [hidden]), []);
  assert.deepEqual(news([hidden], [hidden]), []);
  assert.deepEqual(news([], [hidden]), []);
  const [same] = news([hidden], [race]);
  assert.equal(same.label, 'Torna a l’agenda');
  assert.deepEqual(same.details, ['01/12/2026', '5 / 10 km']);
  const [changed] = news([hidden], [{...race, time: '10:00'}]);
  assert.equal(changed.label, 'Torna a l’agenda amb canvis');
  assert.deepEqual(changed.details, ['Hora: 09:00 → 10:00']);
});

test('several pages of one PDF stay as separate routes', () => {
  const pdf = 'https://example.test/regulation';
  const routes = [12, 13, 14].map(page => ({url: `${pdf}#page=${page}`, sourceUrl: pdf, source: 'organització',
    kind: 'pdf', year: 2027, modality: `${page} km`}));
  const race = {id: 'pages', name: 'Pages', date: '2027-02-07', routes: structuredClone(routes)};
  const candidate = {date: '2027-02-07', distances: [12, 13, 14], sourceId: 'test',
    routeLinks: [{url: pdf, label: 'Recorregut 12 km 2027', kind: 'pdf', years: ['2027'], marked: true, sourceUrl: pdf}]};
  assert.deepEqual(mergeRouteLinks(race, candidate), []);
  assert.deepEqual(race.routes, routes);
});
