import {formatDistance, isHidden, madridToday, oneYearAfter} from '../../lib/races.js';

const html = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const dayLabel = day => day.split('-').reverse().join('/');
const distanceLabel = distances => distances.map(formatDistance).join(' / ') + ' km';
const distanceKey = distances => [...distances].sort((a, b) => a - b).join(',');
const sourceNames = (race, catalogs) => [...new Set((race.sourceIds || []).map(id =>
  catalogs.flatMap(catalog => catalog.sources || []).find(source => source.id === id)?.name || id))];

export function dailyDeliveryDecision(state, now = new Date(), scheduled = true) {
  const today = madridToday(now);
  if (state.lastSentDay === today && !state.pending) return 'already-sent';
  const hour = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23'
  }).format(now));
  if (scheduled && (hour < 10 || hour >= 22)) return 'waiting';
  return 'send';
}

export function raceNews(before, after, cancelledIds, today) {
  const previous = new Map(before.races.map(race => [race.id, race]));
  const current = new Map(after.races.map(race => [race.id, race]));
  const end = oneYearAfter(today);
  const upcoming = race => race.date > today && race.date <= end;
  const news = [];
  const add = item => news.push({...item, sources: sourceNames(item.race, [after, before])});
  for (const race of current.values()) {
    if (!upcoming(race) || isHidden(race)) continue;
    const old = previous.get(race.id);
    if (!old) {
      add({race, label: 'Nova carrera', details: [dayLabel(race.date), distanceLabel(race.distances)]});
      continue;
    }
    const details = [];
    if (old.date !== race.date) details.push(`Data: ${dayLabel(old.date)} → ${dayLabel(race.date)}`);
    if (old.time !== race.time) details.push(`Hora: ${old.time || 'pendent'} → ${race.time || 'pendent'}`);
    if (distanceKey(old.distances) !== distanceKey(race.distances)) {
      details.push(`Distància: ${distanceLabel(old.distances)} → ${distanceLabel(race.distances)}`);
    }
    if (isHidden(old)) {
      add({race, label: details.length ? 'Torna a l’agenda amb canvis' : 'Torna a l’agenda',
        details: details.length ? details : [dayLabel(race.date), distanceLabel(race.distances)]});
    } else if (details.length) add({race, label: 'Canvi', details});
  }
  for (const id of cancelledIds) {
    const race = previous.get(id);
    if (race && race.date >= today && race.date <= end && !current.has(id)) {
      add({race, label: 'Cancel·lada', details: [dayLabel(race.date)]});
    }
  }
  return news.sort((a, b) => a.race.date.localeCompare(b.race.date) || a.race.name.localeCompare(b.race.name, 'ca'));
}

export function digestMessages(news, today) {
  const heading = `<b>Novetats de Córrer a prop · ${dayLabel(today)}</b>`;
  const messages = [];
  let message = heading;
  for (const {race, label, details, sources = []} of news) {
    const url = new URL(race.url);
    if (url.protocol !== 'https:') throw Error('Enllaç de convocatòria invàlid');
    const name = html(race.name.slice(0, 280));
    const entry = `\n\n<b>${label}</b> · <a href="${html(url.href)}">${name}</a>\n${html([race.town, ...details].join(' · '))}`
      + (sources.length ? `\n${html(`${sources.length > 1 ? 'Fonts' : 'Font'}: ${sources.join(', ')}`)}` : '');
    if (message.length + entry.length > 4000 && message !== heading) {
      messages.push(message);
      message = heading;
    }
    message += entry;
  }
  if (message !== heading) messages.push(message);
  return messages;
}

export function dailyMessages(news, today, sync) {
  const messages = digestMessages(news, today);
  const checked = new Date(sync?.checkedAt || '');
  const valid = Number.isFinite(checked.getTime());
  const current = valid && madridToday(checked) === today;
  const status = {ok: 'Consulta completada', partial: 'Consulta parcial', error: 'Consulta fallida'}[sync?.status]
    || 'Estat de consulta desconegut';
  const details = [status];
  if (valid) details.push(new Intl.DateTimeFormat('ca-ES', {
    timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short'
  }).format(checked) + ' · hora de València');
  if (!current) details.push('Pendent d’una consulta de hui.');
  const failures = (sync?.sources || []).filter(source => source.status !== 'ok').map(source =>
    Number.isInteger(source.errors) && source.errors > 0
      ? `${source.name} (${source.errors} ${source.errors === 1 ? 'incidència' : 'incidències'}${Number.isInteger(source.read) ? `; ${source.read} fitxes llegides` : ''})`
      : source.name);
  if (failures.length) details.push('Fonts amb incidències · ' + failures.join(', '));
  const heading = messages.length ? '<b>Estat de l’actualització</b>'
    : `<b>Resum diari de Córrer a prop · ${dayLabel(today)}</b>\n\nHui no hi ha novetats detectades en l’agenda.`;
  const summary = heading + '\n\n' + html(details.join('\n'))
    + '\n\n<a href="https://carreresprop.vercel.app/">Consulta l’agenda</a>';
  if (messages.length && messages.at(-1).length + summary.length + 2 <= 4000) {
    messages[messages.length - 1] += '\n\n' + summary;
  } else messages.push(summary);
  return messages;
}

export async function sendMessage({token, channel, message, fetchImpl = fetch}) {
  let response;
  let body;
  try {
    response = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      redirect: 'error',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({chat_id: channel, text: message, parse_mode: 'HTML', link_preview_options: {is_disabled: true}}),
      signal: AbortSignal.timeout(15000)
    });
    body = await response.json();
  } catch {
    return {status: 'uncertain'};
  }
  if (response.ok && body?.ok === true && Number.isSafeInteger(body.result?.message_id)) {
    return {status: 'sent', messageId: body.result.message_id};
  }
  if (body?.ok === false && response.status >= 400 && response.status < 500) {
    return {status: 'rejected', code: response.status};
  }
  return {status: 'uncertain'};
}

export async function deliverDigest(state, today, save, send, canSend = () => true) {
  for (const part of state.pending.parts) {
    if (part.messageId !== undefined) continue;
    if (!canSend()) return false;
    part.inFlight = true;
    save(state);
    const result = await send(part.text);
    if (result.status === 'uncertain') throw Error('Lliurament incert. Revisa el canal abans de resoldre el fragment pendent.');
    delete part.inFlight;
    if (result.status === 'sent') part.messageId = result.messageId;
    save(state);
    if (result.status === 'rejected') throw Error(`Telegram ha rebutjat l’enviament (HTTP ${result.code}). Es tornarà a intentar.`);
  }
  state.catalog = state.pending.catalog;
  state.lastSentDay = today;
  delete state.pending;
  save(state);
  return true;
}
