import {provinceMunicipality} from './municipalities.js';
export const MAX_RADIUS = 50;
export const TYPE_LABELS = { popular: 'Popular', solidaria: 'Solidària', dones: 'Categoria femenina', trail: 'Trail', infantil: 'Infantil' };

export function madridToday(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = type => parts.find(part => part.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function oneYearAfter(day) {
  const [year, month, date] = day.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year + 1, month, 0)).getUTCDate();
  return `${year + 1}-${String(month).padStart(2, '0')}-${String(Math.min(date, lastDay)).padStart(2, '0')}`;
}

// The weekend still ahead. The agenda starts tomorrow, so on Saturday only Sunday is left.
export function weekendOf(today) {
  const add = (day, days) => new Date(Date.parse(`${day}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const to = add(today, weekday === 0 ? 7 : 7 - weekday);
  return {from: weekday === 6 ? to : add(to, -1), to, isNext: weekday === 0};
}

export function distanceKm(a, b) {
  const rad = value => value * Math.PI / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

export function normalize(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[’']/g, '');
}

export function matchesDistance(distances, filter) {
  if (!filter || filter === 'all') return true;
  const half = km => km >= 20.9 && km <= 21.2;
  const marathon = km => km >= 42 && km < 43;
  return distances.some(km => ({ short: km <= 5, medium: km > 5 && km <= 10, long: km > 10 && km <= 15, half: half(km), marathon: marathon(km), otherLong: km > 15 && !half(km) && !marathon(km) })[filter]);
}

// A race whose only published pages were withdrawn stays in the data but not in the agenda.
export const isHidden = race => Boolean(race.withdrawal?.hiddenAt);

export function selectRaces(races, origin, filters = {}, today = madridToday()) {
  const end = oneYearAfter(today);
  const query = normalize(filters.query || '');
  const limit = MAX_RADIUS;
  const radius = filters.province && filters.radius === 'all' ? Infinity : Math.min(limit, filters.radius ?? 50);
  return races.map(race => ({ ...race, proximity: distanceKm(origin, race) }))
    .filter(race => race.date > today && race.date <= end)
    .filter(race => !filters.province || provinceMunicipality(race))
    .filter(race => race.proximity <= radius)
    .filter(race => !query || normalize(`${race.name} ${race.town}`).includes(query))
    .filter(race => !filters.month || race.date.startsWith(filters.month))
    .filter(race => !filters.type || race.type === filters.type)
    .filter(race => !filters.source || race.sourceIds.includes(filters.source))
    .filter(race => matchesDistance(race.distances, filters.distance))
    .filter(race => !filters.savedOnly || filters.savedIds?.includes(race.id))
    .sort((a, b) => filters.sort === 'near' ? a.proximity - b.proximity || a.date.localeCompare(b.date) : a.date.localeCompare(b.date) || (a.time || '23:59').localeCompare(b.time || '23:59') || a.name.localeCompare(b.name, 'ca'));
}

export function formatDistance(km) {
  return new Intl.NumberFormat('ca-ES', { maximumFractionDigits: 1 }).format(km);
}

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function icsEscape(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
}

// Fold at 75 UTF-8 octets, keeping accented characters intact (RFC 5545).
function foldLine(line) {
  let result = '', current = '', size = 0;
  for (const char of line) {
    const bytes = new TextEncoder().encode(char).length;
    if (size + bytes > 75) { result += `${current}\r\n`; current = ' '; size = 1; }
    current += char; size += bytes;
  }
  return result + current;
}

// The published start when there is one; otherwise the town. Used for maps and calendars.
export function startPlace(race) {
  const place = race.location.split(';')[0].replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  if (!place || place.includes(race.town) || race.town.includes(place)) return place || race.town;
  return `${place}, ${race.town}`;
}

// Sources publish Madrid wall time. UTC avoids shipping a time zone table in the file.
function madridInstant(day, time) {
  const wall = Date.parse(`${day}T${time}:00Z`);
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(wall);
  const get = type => Number(parts.find(part => part.type === type).value);
  return new Date(2 * wall - Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute')));
}

// The finish is never published, so timed events last a nominal two hours.
const EVENT_HOURS = 2;
const icsInstant = instant => instant.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function eventTimes(race) {
  if (race.time) {
    const start = madridInstant(race.date, race.time);
    return [`DTSTART:${icsInstant(start)}`, `DTEND:${icsInstant(new Date(start.getTime() + EVENT_HOURS * 3600000))}`];
  }
  const next = new Date(Date.parse(`${race.date}T12:00:00Z`) + 86400000);
  return [`DTSTART;VALUE=DATE:${race.date.replaceAll('-', '')}`, `DTEND;VALUE=DATE:${next.toISOString().slice(0, 10).replaceAll('-', '')}`];
}

export function makeCalendar(races, now = new Date(), language = 'ca') {
  const stamp = icsInstant(now);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', language === 'es' ? 'PRODID:-//Correr a prop//Carreras//ES' : 'PRODID:-//Correr a prop//Carreres//CA', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', language === 'es' ? 'X-WR-CALNAME:Carreras de Valencia' : 'X-WR-CALNAME:Carreres de València'];
  for (const race of races) {
    lines.push('BEGIN:VEVENT', `UID:${race.id}@correr-a-prop.local`, `DTSTAMP:${stamp}`, ...eventTimes(race), `SUMMARY:${icsEscape(race.name)}`, `LOCATION:${icsEscape(startPlace(race))}`, `DESCRIPTION:${icsEscape(`${race.time ? `Hora publicada: ${race.time} (Europe/Madrid). ${language === 'es' ? 'La duración es orientativa. ' : 'La duració és orientativa. '}` : (language === 'es' ? 'Hora pendiente de confirmar. ' : 'Hora pendent de confirmar. ')}${race.automaticNote ? `${race.automaticNote}\nNotes anteriors: ` : ''}${race.note}\n${race.url}`)}`, `URL:${race.url}`, 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR'].map(foldLine).join('\r\n') + '\r\n';
}
