import {language, locale, t, localize} from './lib/i18n.js';
import {method as spanishMethod} from './lib/es-pages.js';
import {createRaceMap} from './lib/map.js';
import {municipalities, searchMunicipalities, townName, ofTown} from './lib/municipalities.js';
import { selectRaces, madridToday, oneYearAfter, weekendOf, matchesDistance, formatDistance, distanceKm, escapeHtml as h, makeCalendar, startPlace, isHidden, TYPE_LABELS } from './lib/races.js';
import { loadCatalog, LIVE_CATALOG_URL } from './lib/catalog.js';

const $ = selector => document.querySelector(selector);
const form = $('#filters');
const dialog = $('#info-dialog');
let data, visible = [], savedOnly = false, view = 'list', toastTimer, leavingSheet = false;
const raceMap = createRaceMap({container: $('#race-map'), renderRaces: races => `<ul class="race-rows">${races.map(race => raceRow(race, true)).join('')}</ul>`});
let saved = [];
try {
  const stored = JSON.parse(localStorage.getItem('correr-a-prop:saved') || '[]');
  if (Array.isArray(stored)) saved = stored.filter(id => typeof id === 'string');
} catch { /* The agenda also works when browser storage is unavailable. */ }
const date = day => new Date(`${day}T12:00:00Z`);
const displayDate = (day, options) => date(day).toLocaleDateString(locale, { timeZone: 'Europe/Madrid', ...options });
const longDate = day => displayDate(day, { day: 'numeric', month: 'long', year: 'numeric' });
const checkedDate = timestamp => new Date(timestamp).toLocaleString(locale, { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' });

function toast(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = t(message);
  $('#toast').classList.add('visible');
  toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 3500);
}

function filters() {
  const values = new FormData(form);
  return { query: $('#search').value.trim(), province: true, origin: values.get('origin'), radius: values.get('radius') === 'all' ? 'all' : Number(values.get('radius')), month: values.get('month'), type: values.get('type'), source: values.get('source'), sort: $('#sort').value, savedOnly, savedIds: saved };
}

function syncUrl() {
  const state = filters();
  const params = new URLSearchParams();
  for (const key of ['query', 'month', 'type', 'source']) if (state[key]) params.set(key, state[key]);
  params.set('origin', state.origin);
  params.set('radius', state.radius);
  if (state.sort !== 'date') params.set('sort', state.sort);
  if (savedOnly) params.set('saved', '1');
  if (view === 'map') params.set('view', 'map');
  if (language === 'es') params.set('lang','es');
  for (const distance of new FormData(form).getAll('distance')) params.append('distance', distance);
  try { history.replaceState(history.state, '', `${location.pathname}${params.size ? `?${params}` : ''}${location.hash}`); } catch { /* A restrictive embedded preview must not prevent filtering. */ }
}

function restoreUrl() {
  clearControls();
  const params = new URLSearchParams(location.search);
  $('#search').value = params.get('query') || '';
  for (const key of ['month', 'type', 'source', 'sort']) {
    const control = $(`#${key}`), value = params.get(key);
    if (value && [...control.options].some(option => option.value === value)) control.value = value;
  }
  let preference = {};
  try { preference = JSON.parse(localStorage.getItem('correr-a-prop:location') || '{}') || {}; } catch {}
  const origin = params.get('origin') || preference.origin || '46094';
  $('#origin').value = municipalities.some(town => town.id === origin) ? origin : '46094';
  const radius = params.get('radius') || preference.radius || '50';
  $('#radius').value = ['all', '10', '25', '50'].includes(String(radius)) ? radius : '50';
  for (const input of form.querySelectorAll('[name="distance"]')) input.checked = params.getAll('distance').includes(input.value);
  savedOnly = params.get('saved') === '1';
  view = params.get('view') === 'map' ? 'map' : 'list';
  if ($('#search').value) openSearch(true);
}

function openSearch(open) {
  $('#search-row').hidden = !open;
  $('#search-toggle').setAttribute('aria-expanded', String(open));
}

function distanceLabel(race) {
  return race.distances.map(km => formatDistance(km)).join(' / ');
}

const currentOrigin = () => municipalities.find(town => town.id === $('#origin').value);
const shortDay = day => displayDate(day, {weekday: 'short'}).replace('.', '');
const heart = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/></svg>';

function raceRow(race, showMonth = false) {
  const track = race.routes?.length ? ` · <b>${t('Recorregut')}</b>` : '';
  const mark = saved.includes(race.id) ? ` <span class="row-saved" role="img" aria-label="${t('Guardada')}">♥</span>` : '';
  return `<li translate="no"><button class="race-row" data-detail="${h(race.id)}">
    <time datetime="${race.date}"><span>${h(shortDay(race.date))}</span><strong>${Number(race.date.slice(8))}</strong>${showMonth ? `<span>${h(displayDate(race.date, {month: 'short'}).replace('.', ''))}</span>` : ''}</time>
    <span class="row-main"><strong>${h(race.name)}${mark}</strong><span>${h(race.town)}${Math.round(race.proximity) ? `, a ${Math.round(race.proximity)} km` : ''}${track}</span></span>
    <span class="row-distance">${distanceLabel(race)} km</span></button></li>`;
}

function weekendBlock(races, isNext) {
  return `<section class="weekend"><h2>${isNext ? 'El pròxim cap de setmana' : 'Este cap de setmana'}</h2><ul translate="no">${races.map(race => `<li><button data-detail="${h(race.id)}"><span><strong>${h(race.name)}</strong><span>${h(shortDay(race.date))} ${Number(race.date.slice(8))}${race.time ? `, ${race.time}` : ''} · ${h(race.town)}</span></span><b>${distanceLabel(race)} km</b></button></li>`).join('')}</ul></section>`;
}

function renderControls() {
  const origin = currentOrigin(), radius = $('#radius').value, spanish = language === 'es';
  const whole = radius === 'all';
  $('#radius-lead').textContent = whole ? (spanish ? 'en' : 'per') : (spanish ? 'a menos de' : 'a menys de');
  $('#radius-text').textContent = whole ? t('tota la província') : `${radius} km`;
  const [join, name] = whole ? [spanish ? 'desde ' : 'des de ', townName(origin)] : ofTown(origin, language);
  $('#radius-join').textContent = join;
  $('#origin-mirror').textContent = name;
  if (document.activeElement !== originSearch) originSearch.value = townName(origin);
  $('#sort').options[1].textContent = spanish ? `Más cerca de ${townName(origin)}` : `Més prop ${ofTown(origin, language).join('')}`;
  const chosen = {
    month: $('#month').value && $('#month').selectedOptions[0].textContent,
    type: $('#type').value && $('#type').selectedOptions[0].textContent
  };
  const distances = [...form.querySelectorAll('[name="distance"]:checked')];
  chosen.distance = distances.length > 1 ? `${t('Distància')} · ${distances.length}` : distances[0]?.nextElementSibling.textContent;
  for (const [key, empty] of [['month', 'Quan'], ['distance', 'Distància'], ['type', 'Tipus']]) {
    $(`#${key}-text`).textContent = chosen[key] || t(empty);
    $(`#${key}-text`).closest('.chip').classList.toggle('chip-on', Boolean(chosen[key]));
  }
  $('#more-filters').classList.toggle('chip-on', Boolean($('#source').value) || $('#sort').value !== 'date');
  $('#saved-count').textContent = saved.length;
  $('#saved-count').hidden = !saved.length;
  $('#saved-nav').setAttribute('aria-pressed', String(savedOnly));
  $('#saved-heading').hidden = !savedOnly;
  for (const button of document.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed', String(button.dataset.view === view));
  $('#race-list').hidden = view !== 'list';
  $('#race-map').hidden = view !== 'map';
}

function raceList() {
  if (!visible.length) {
    return `<div class="empty-state"><h2>${savedOnly ? 'La teua pròxima meta encara no està guardada' : 'Cap carrera amb estos filtres'}</h2><p>${savedOnly ? 'Toca el cor d’una carrera per a tindre-la ací. Només es mostren les que continuen dins del període i dels filtres.' : 'Prova a ampliar el radi o a canviar la distància i el mes. Només mostrem carreres futures amb data publicada.'}</p><button class="primary-button" data-reset>Veure totes les carreres</button></div>`;
  }
  if ($('#sort').value === 'near') return `<ul class="race-rows">${visible.map(race => raceRow(race, true)).join('')}</ul>`;
  const {from, to, isNext} = weekendOf(madridToday());
  const weekend = savedOnly ? [] : visible.filter(race => race.date >= from && race.date <= to);
  const months = new Map();
  for (const race of visible) {
    if (weekend.includes(race)) continue;
    const month = race.date.slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(race);
  }
  const thisYear = madridToday().slice(0, 4);
  return (weekend.length ? weekendBlock(weekend, isNext) : '') + [...months].map(([month, races]) =>
    `<h2 class="month-heading"><span>${h(displayDate(`${month}-01`, {month: 'long', ...(month.startsWith(thisYear) ? {} : {year: 'numeric'})}))}</span> <small>${races.length} ${races.length === 1 ? 'carrera' : 'carreres'}</small></h2><ul class="race-rows">${races.map(race => raceRow(race)).join('')}</ul>`).join('');
}

function render({ updateUrl = true } = {}) {
  if (!data) return;
  const selectedDistances = new FormData(form).getAll('distance'), origin = currentOrigin();
  visible = selectRaces(data.races, origin, filters()).filter(race => !selectedDistances.length || selectedDistances.some(distance => matchesDistance(race.distances, distance)));
  renderControls();
  $('#results-description').textContent = `${visible.length} ${visible.length === 1 ? 'carrera' : 'carreres'} · fins al ${longDate(oneYearAfter(madridToday()))}`;
  $('#export').disabled = !visible.length;
  $('#race-list').innerHTML = raceList();
  try { localStorage.setItem('correr-a-prop:location', JSON.stringify({origin: origin.id, radius: $('#radius').value})); } catch {}
  raceMap.update(visible, origin, $('#radius').value);
  localize();
  if (updateUrl) syncUrl();
}

function resetFilters() {
  clearControls();
  render();
}

function clearControls() {
  for (const control of form.querySelectorAll('input')) control.checked = control.defaultChecked;
  for (const control of form.querySelectorAll('select')) if (!['origin', 'radius'].includes(control.id)) control.selectedIndex = 0;
  $('#search').value = '';
  $('#sort').value = 'date';
  openSearch(false);
  savedOnly = false;
}

function toggleSave(id) {
  const remove = saved.includes(id);
  saved = remove ? saved.filter(item => item !== id) : [...saved, id];
  let persistent = true;
  try { localStorage.setItem('correr-a-prop:saved', JSON.stringify(saved)); } catch { persistent = false; }
  render();
  if (dialog.open && dialog.dataset.race === id) raceDetails(id, false);
  toast(remove ? 'Carrera llevada de les guardades' : `Carrera guardada${persistent ? ' en este navegador' : ' durant esta sessió'}`);
  const buttons = [...(dialog.open ? dialog : document).querySelectorAll('[data-save]')];
  buttons.find(button => button.dataset.save === id)?.focus({ preventScroll: true });
}

function openDialog(content, raceId = '', show = true) {
  $('#dialog-content').innerHTML = content;
  localize($('#dialog-content'));
  dialog.dataset.race = raceId;
  if (show && !dialog.open) {dialog.showModal(); dialog.scrollTop = 0;}
}

function raceRoutes(race) {
  if (!race.routes?.length) return '';
  const edition = Number(race.date.slice(0, 4));
  const formats = {gpx: 'Descarregar GPX', tcx: 'Descarregar TCX', fit: 'Descarregar FIT',
    pdf: 'Veure el plànol en PDF', map: 'Veure el mapa', wikiloc: 'Obrir en Wikiloc'};
  const routes = [...race.routes].sort((a, b) => (b.year === edition) - (a.year === edition) || b.year - a.year);
  const items = routes.map(route => {
    const label = route.year < edition ? 'Edició anterior · el recorregut pot haver canviat'
      : route.year === edition ? 'Edició actual' : 'Confirma l’edició amb l’organització';
    // Some viewers ignore the page in the link, so the label names it too.
    const page = route.kind === 'pdf' && route.url.match(/#page=(\d+)$/)?.[1];
    return `<li><strong>${h(route.modality)}</strong> <span>${route.year} · ${label}</span>
      <span class="route-links"><a href="${h(route.url)}" target="_blank" rel="noopener noreferrer">${formats[route.kind]}${page ? ` (pàg. ${page})` : ''} ↗</a>
      <a href="${h(route.sourceUrl)}" target="_blank" rel="noopener noreferrer">Font de ${h(route.source)} ↗</a></span></li>`;
  });
  const guide = routes.some(route => ['gpx', 'tcx', 'fit', 'wikiloc'].includes(route.kind))
    ? '<p>Si tens el fitxer del track, pots <a href="https://support.garmin.com/es-ES/?faq=wKuZXCaZRP4mWPX5aRz5h5" target="_blank" rel="noopener noreferrer">importar-lo a Garmin Connect ↗</a> i enviar-lo al rellotge.</p>' : '';
  return `<h3>Recorreguts</h3><ul class="route-list">${items.join('')}</ul>${guide}`;
}

const icon = path => `<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
function directionsUrl(race) {
  const place = startPlace(race);
  const destination = race.town === 'València' && place.endsWith('València') ? place : `${place}, València`;
  return `https://www.google.com/maps/dir/?${new URLSearchParams({api: '1', destination})}`;
}

function raceDetails(id, show = true) {
  const race = data.races.find(item => item.id === id);
  if (!race) return;
  const origin = currentOrigin(), isSaved = saved.includes(id);
  const away = Math.round(distanceKm(origin, race));
  const near = h(race.town) + (away ? `, a ${away} km ${h(language === 'es' ? `de ${townName(origin)}` : ofTown(origin, language).join(''))}` : '');
  const day = displayDate(race.date, {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'});
  openDialog(`<p class="sheet-date">${h(day)}${race.time ? `, ${race.time}` : ' · Hora pendent de confirmar'}</p>
    <h2 id="dialog-title" translate="no">${h(race.name)}</h2>
    <p class="sheet-place" translate="no">${near}</p><p class="sheet-facts"><strong translate="no">${distanceLabel(race)} km</strong> · ${TYPE_LABELS[race.type]}</p>
    <div class="sheet-actions"><button data-save="${h(race.id)}" aria-pressed="${isSaved}">${heart}${isSaved ? 'Guardada' : 'Guardar'}</button><button data-calendar="${h(race.id)}">${icon('M4 6h16v14H4zM4 10h16M8 3v5M16 3v5')}Calendari</button><button data-share="${h(race.id)}">${icon('M12 15V4M8 8l4-4 4 4M5 13v7h14v-7')}Compartir</button><a href="${h(directionsUrl(race))}" target="_blank" rel="noopener noreferrer">${icon('M12 21s7-6.200 7-11.500a7 7 0 0 0-14 0C5 14.800 12 21 12 21zM12 7.500v4')}Com arribar</a></div>
    ${race.automaticNote ? `<p class="review-summary" translate="no">${h(race.automaticNote)}</p>` : ''}
    ${raceRoutes(race)}
    <h3>Eixida</h3><p>${h(race.location)}</p>
    <h3>Fonts d’esta convocatòria</h3><ul class="source-links">${race.sources.map(source => `<li><a href="${h(source.url)}" target="_blank" rel="noopener noreferrer">${h(source.label)} ↗</a></li>`).join('')}</ul>
    <details class="sheet-notes"><summary>Notes i revisió</summary><p translate="no">${language === 'es' ? '<small>Notas del catálogo (idioma original):</small><br>' : ''}${h(race.note)}</p><p>${race.verification === 'automatic' ? 'Incorporada automàticament' : 'Revisada manualment'} el ${h(longDate(race.verifiedAt))}.${race.automation?.checkedAt ? ` Última consulta automàtica: ${h(checkedDate(race.automation.checkedAt))}.` : ''} Confirma les condicions i els dorsals disponibles a la font.</p><p>El fitxer de calendari comença a la primera hora publicada i dura dues hores orientatives. Si no hi ha hora, ocupa el dia complet.</p></details>
    <div class="sheet-main"><a class="primary-button" href="${h(race.url)}" target="_blank" rel="noopener noreferrer">Veure la convocatòria oficial</a></div>`, id, show);
}

// The phone's back button closes the sheet instead of leaving the agenda.
function openRace(id) {
  raceDetails(id);
  if (dialog.open) try { history.pushState({race: id}, ''); } catch { /* The sheet also works without history. */ }
}

async function shareRace(id) {
  const race = data.races.find(item => item.id === id), url = new URL(location.pathname, location.href);
  url.searchParams.set('race', id);
  if (language === 'es') url.searchParams.set('lang', 'es');
  try {
    if (navigator.share) await navigator.share({title: race.name, text: `${race.name} · ${longDate(race.date)} · ${race.town}`, url: url.href});
    else {await navigator.clipboard.writeText(url.href); toast('Enllaç copiat');}
  } catch (error) {if (error.name !== 'AbortError') toast('No s’ha pogut compartir l’enllaç');}
}

function showSources() {
  if (!data) return;
  const pending = [...data.pending, ...(data.automaticPending || [])];
  const health = source => {
    const check = data.sync?.sources.find(item => item.id === source.id);
    if (!check) return '';
    const label = {ok:'Consulta automàtica correcta',partial:'Consulta parcial: algunes fitxes conserven les dades anteriors',error:'Consulta fallida: conservem les últimes dades bones'}[check.status];
    return `<p class="source-health ${check.status === 'ok' ? '' : 'stale'}">${h(label)} · ${check.read} fitxes llegides</p>`;
  };
  openDialog(`<h2 id="dialog-title">Una agenda amb fonts.</h2><p>Prioritzem Cronorunner i Sportmaniacs. Revisió manual de partida: ${h(longDate(data.manualReviewAt || data.updatedAt))}.${data.sync ? ` Última consulta automàtica: ${h(checkedDate(data.sync.checkedAt))}.` : ''}</p>${data.review ? `<p class="review-summary">${h(data.review.summary)}</p>` : ''}${data.sources.map(source => `<div class="source-item"><h3><a href="${h(source.url)}" target="_blank" rel="noopener noreferrer">${h(source.name)} ↗</a></h3><p>${h(source.description)}</p>${health(source)}${source.note ? `<small>${h(source.note)}</small>` : ''}</div>`).join('')}${pending.length ? '<h3>Pendents de verificació · fora de l’agenda</h3>' : ''}${pending.map(item => `<div class="source-item"><h3>${h(item.name)}</h3><p>${h(item.reason)}</p><p>${item.sources.map(source => `<a href="${h(source.url)}" target="_blank" rel="noopener noreferrer">${h(source.label)} ↗</a>`).join(' · ')}</p></div>`).join('')}<p>Coordenades de noves poblacions: <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames · CC BY ↗</a>, contrastades amb les coordenades ja revisades del catàleg.</p>`);
}

function showMethod() {
  if (!data) return;
  openDialog(`<h2 id="dialog-title">A prop, i encara per córrer.</h2><p>Una selecció de carreres a peu amb convocatòria publicada. No és un calendari exhaustiu de totes les proves de la província.</p><h3>Què vol dir «a prop»?</h3><p>Carreres amb convocatòria publicada als municipis de la província de València. Pots veure tota la província o aplicar un radi des del poble que tries. El radi es calcula en línia recta entre centres aproximats de poblacions amb la fórmula de Haversine. La llista inclou els 266 municipis i les coordenades provenen de GeoNames (CC BY 4.0). El poble i el radi es recorden en este navegador.</p><h3>Quin període cobrim?</h3><p>Des de demà fins a un any després de hui, segons l’hora d’Europe/Madrid. Excloem tot el dia actual per a no mostrar proves que ja hagen acabat. El límit es mou cada dia.</p><h3>Com es revisen les dades?</h3><p>La selecció de partida es va revisar manualment el ${h(longDate(data.manualReviewAt || data.updatedAt))}. Consultem diàriament els calendaris i les fitxes per a incorporar convocatòries i detectar canvis. Les dates passades s’oculten automàticament. Si una font falla o una dada és ambigua, conservem les dades bones i deixem el cas pendent. No s’han inventat dates de 2027 a partir d’edicions anteriors.</p><p>Els esdeveniments amb diverses distàncies compten com una cita. Incloem ruta, trail i proves infantils identificades com a tals. Mostrem les distàncies de carrera, excloent marxes, triatlons, natació i competicions híbrides amb obstacles. Els abonaments de circuit no compten com una carrera addicional. Les hores desconegudes es marquen com a pendents. Els ajustos manuals de reglament es conserven davant de xifres arrodonides del calendari.</p><h3>I les carreres guardades?</h3><p>Es guarden només en este navegador, sense compte ni servidor. Pots exportar les carreres visibles a un fitxer .ics. Cada esdeveniment comença a la primera hora publicada i dura dues hores orientatives; si encara no hi ha hora, ocupa el dia complet.</p>`);
}

function downloadCalendar(races) {
  if (!races.length) return;
  const blob = new Blob([makeCalendar(races, new Date(), language)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url;
  link.download = races.length === 1 ? `${races[0].id}.ics` : 'carreres-a-prop.ics';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Calendari descarregat · comprova l’hora de la teua modalitat');
}

document.addEventListener('click', event => {
  const save = event.target.closest('[data-save]');
  const detail = event.target.closest('[data-detail]');
  const calendar = event.target.closest('[data-calendar]');
  const share = event.target.closest('[data-share]');
  if (save) toggleSave(save.dataset.save);
  else if (detail) openRace(detail.dataset.detail);
  else if (share) shareRace(share.dataset.share);
  else if (calendar) downloadCalendar(data.races.filter(race => race.id === calendar.dataset.calendar));
  else if (event.target.closest('[data-reset]')) resetFilters();
  for (const menu of form.querySelectorAll('.chip-menu[open]')) if (!menu.contains(event.target)) menu.open = false;
});
document.addEventListener('keydown', event => {
  const menu = event.key === 'Escape' && form.querySelector('.chip-menu[open]');
  if (menu) {menu.open = false; menu.querySelector('summary').focus();}
});
const originSearch = $('#origin-search'), originOptions = $('#origin-options');
let originActive = -1;
const originName = () => townName(currentOrigin());
function activateOrigin(index) {
  const options = originOptions.querySelectorAll('[role="option"]');
  options[originActive]?.classList.remove('active');
  originActive = options.length ? (index + options.length) % options.length : -1;
  const option = options[originActive];
  if (!option) {originSearch.removeAttribute('aria-activedescendant'); return;}
  option.classList.add('active');
  originSearch.setAttribute('aria-activedescendant', option.id);
  // Scroll only the list, not the page.
  if (option.offsetTop < originOptions.scrollTop) originOptions.scrollTop = option.offsetTop;
  else if (option.offsetTop + option.offsetHeight > originOptions.scrollTop + originOptions.clientHeight) originOptions.scrollTop = option.offsetTop + option.offsetHeight - originOptions.clientHeight;
}
function openOrigins(query) {
  const towns = searchMunicipalities(query), current = $('#origin').value;
  originOptions.innerHTML = towns.map(town => `<li role="option" translate="no" id="origin-${town.id}" data-town="${town.id}" aria-selected="${town.id === current}">${h(townName(town))}</li>`).join('')
    || `<li class="town-empty" role="presentation">${t('Cap municipi amb este nom')}</li>`;
  originOptions.hidden = false;
  // The town can sit near the right edge: shift the list so that it stays on screen.
  originOptions.style.left = '0px';
  originOptions.style.left = `${Math.min(0, document.documentElement.clientWidth - 20 - originOptions.getBoundingClientRect().right)}px`;
  originSearch.setAttribute('aria-expanded', 'true');
  originOptions.scrollTop = 0;
  originActive = -1;
  activateOrigin(query ? 0 : Math.max(0, towns.findIndex(town => town.id === current)));
}
function closeOrigins() {
  originOptions.hidden = true;
  originSearch.setAttribute('aria-expanded', 'false');
  originSearch.removeAttribute('aria-activedescendant');
}
function chooseOrigin(id) {
  $('#origin').value = id;
  originSearch.value = originName();
  closeOrigins();
  render();
}
originSearch.addEventListener('focus', () => {
  if (!data) return;
  originSearch.select();
  openOrigins('');
  // Leave room for the list above the on-screen keyboard.
  if (matchMedia('(max-width: 760px)').matches) originSearch.scrollIntoView({block: 'start'});
});
originSearch.addEventListener('click', () => {if (data && originOptions.hidden) openOrigins('');});
originSearch.addEventListener('input', () => {if (data) {$('#origin-mirror').textContent = originSearch.value; openOrigins(originSearch.value);}});
// Leaving without choosing keeps the previous town.
originSearch.addEventListener('blur', () => {if (data) {closeOrigins(); renderControls();}});
originSearch.addEventListener('change', event => event.stopPropagation());
originSearch.addEventListener('keydown', event => {
  if (!data || event.isComposing) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (originOptions.hidden) openOrigins('');
    else activateOrigin(originActive + (event.key === 'ArrowDown' ? 1 : -1));
  } else if (event.key === 'Enter') {
    event.preventDefault();
    const option = originOptions.hidden ? null : originOptions.querySelector('.active');
    if (option) {chooseOrigin(option.dataset.town); originSearch.blur();}
  } else if (event.key === 'Escape' && !originOptions.hidden) {
    event.preventDefault();
    closeOrigins();
    originSearch.value = originName();
  }
});
// Keep the focus in the field while the list is tapped or scrolled.
originOptions.addEventListener('mousedown', event => event.preventDefault());
originOptions.addEventListener('click', event => {
  const option = event.target.closest('[data-town]');
  if (option) {chooseOrigin(option.dataset.town); originSearch.blur();}
});
form.addEventListener('change', () => render());
form.addEventListener('submit', event => event.preventDefault());
form.addEventListener('reset', event => { event.preventDefault(); resetFilters(); });
$('#search').addEventListener('input', () => render());
$('#sort').addEventListener('change', () => render());
$('#saved-nav').addEventListener('click', () => {savedOnly = !savedOnly; render();});
$('#saved-filter').addEventListener('click', () => {savedOnly = false; render(); $('#saved-nav').focus();});
$('#search-toggle').addEventListener('click', () => {
  const open = $('#search-row').hidden;
  openSearch(open);
  if (open) $('#search').focus();
  else if ($('#search').value) {$('#search').value = ''; render();}
});
for (const button of document.querySelectorAll('[data-view]')) button.addEventListener('click', () => {view = button.dataset.view; renderControls(); syncUrl();});
$('#sources-open').addEventListener('click', showSources);
$('#method-open').addEventListener('click', showMethod);
$('#dialog-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  const id = dialog.dataset.race;
  if (!id) return;
  if (history.state?.race) {leavingSheet = true; history.back();}
  else syncUrl();
  // Saving from the sheet redraws the list, so the row that opened it has to be found again.
  [...document.querySelectorAll('[data-detail]')].find(row => row.dataset.detail === id && row.offsetParent)?.focus({preventScroll: true});
});
dialog.addEventListener('click', event => { if (event.target === dialog) { const bounds = dialog.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close(); } });
$('#export').addEventListener('click', () => downloadCalendar(visible));
window.addEventListener('popstate', () => {
  if (!data) return;
  if (leavingSheet) {leavingSheet = false; syncUrl(); return;}
  if (history.state?.race) raceDetails(history.state.race);
  else if (dialog.open && dialog.dataset.race) dialog.close();
  else {restoreUrl(); render({updateUrl: false});}
});

async function init() {
  try {
    let storage;
    try { storage = localStorage; } catch { /* Browser storage is optional. */ }
    const local = ['localhost', '127.0.0.1', '::1'].includes(location.hostname);
    const loaded = await loadCatalog({ localUrl: new URL('./data/races.json', import.meta.url), remoteUrl: local ? null : LIVE_CATALOG_URL, storage });
    data = loaded.data;
    const knownIds = new Set(data.races.map(race => race.id));
    saved = [...new Set(saved)].filter(id => knownIds.has(id));
    // Saved ids are checked first, so a withdrawn race is still saved if it returns.
    data.races = data.races.filter(race => !isHidden(race));
    const upcoming = selectRaces(data.races, data.origin, {province: true, radius: 'all'});
    const months = [...new Set(upcoming.map(race => race.date.slice(0, 7)))];
    for (const month of months) $('#month').add(new Option(displayDate(`${month}-01`, { month: 'long', year: 'numeric' }), month));
    for (const source of data.sources) $('#source').add(new Option(source.name, source.id));
    const latestCheck = data.sync?.checkedAt;
    $('#data-status').textContent = `${upcoming.length} cites amb data publicada · ${latestCheck ? `Consulta diària: ${checkedDate(latestCheck)}` : `Revisat el ${longDate(data.updatedAt)}`}`;
    if (data.sync && data.sync.status !== 'ok') {
      $('#data-status').classList.add('stale');
      $('#data-status').textContent += data.sync.status === 'error' ? ' · Consulta fallida: conservem les dades anteriors' : ' · Algunes fonts conserven dades anteriors';
    }
    if (['cached', 'bundled'].includes(loaded.mode)) {
      $('#data-status').classList.add('stale');
      $('#data-status').textContent += ' · Còpia de reserva: actualització no disponible';
    }
    if (latestCheck ? Date.now() - Date.parse(latestCheck) > 3 * 86400000 : (date(madridToday()) - date(data.updatedAt)) / 86400000 > 30) {
      $('#data-status').classList.add('stale');
      $('#data-status').textContent += ' · Cal revisar les fonts';
    }
    restoreUrl(); render({ updateUrl: false });
    const linked = history.state?.race || new URLSearchParams(location.search).get('race');
    if (linked && data.races.some(race => race.id === linked)) raceDetails(linked);
    else if (linked) toast('Esta carrera ja no està en l’agenda');
  } catch (error) {
    console.error('No s’ha pogut carregar el calendari', error);
    $('#data-status').textContent = 'El calendari no s’ha pogut carregar';
    $('#results-description').textContent = 'Error en carregar les dades';
    $('#race-list').innerHTML = '<div class="empty-state"><h2>No hem pogut preparar l’agenda</h2><p>Comprova la connexió i torna-ho a provar.</p><button class="primary-button" id="retry">Tornar a carregar</button></div>';
    $('#retry').addEventListener('click', () => location.reload());
    localize();
  }
}
init();
