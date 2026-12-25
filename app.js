import {language, locale, t, localize} from './lib/i18n.js';
import {method as spanishMethod} from './lib/es-pages.js';
import {createRaceMap} from './lib/map.js';
import {municipalities, searchMunicipalities} from './lib/municipalities.js';
import { selectRaces, madridToday, oneYearAfter, matchesDistance, formatDistance, escapeHtml as h, makeCalendar, isHidden, TYPE_LABELS } from './lib/races.js';
import { loadCatalog, LIVE_CATALOG_URL } from './lib/catalog.js';

const $ = selector => document.querySelector(selector);
const form = $('#filters');
const dialog = $('#info-dialog');
let data, visible = [], savedOnly = false, toastTimer;
const raceMap = createRaceMap({container: $('#race-map'), status: $('#map-status'), onSelect: id => raceDetails(id)});
let mapActive = false;
$('#map-toggle').addEventListener('click', async () => {
  const button = $('#map-toggle');
  button.disabled = true;
  try {
    if (mapActive) {raceMap.hide(); mapActive = false;}
    else {await raceMap.show(); mapActive = true;}
    button.setAttribute('aria-expanded', String(mapActive));
    button.textContent = t(mapActive ? 'Amagar mapa' : 'Carregar mapa');
  } catch (error) {console.error('No s’ha pogut obrir el mapa:', error); raceMap.hide(); $('#map-status').textContent = t('No s’ha pogut obrir el mapa. Torna-ho a provar o consulta la llista.');}
  finally {button.disabled = false;}
});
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
  if (language === 'es') params.set('lang','es');
  for (const distance of new FormData(form).getAll('distance')) params.append('distance', distance);
  try { history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}${location.hash}`); } catch { /* A restrictive embedded preview must not prevent filtering. */ }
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
}

function distanceLabel(race) {
  return race.distances.map(km => formatDistance(km)).join(' / ');
}

function card(race) {
  const isSaved = saved.includes(race.id);
  return `<article class="race-card" aria-labelledby="title-${h(race.id)}">
    <time class="date-tile" datetime="${race.date}" aria-label="${h(longDate(race.date))}"><span class="weekday">${h(displayDate(race.date, { weekday: 'short' }).replace('.', ''))}</span><strong>${race.date.slice(8)}</strong><span class="month">${h(displayDate(race.date, { month: 'short' }).replace('.', ''))}</span></time>
    <div><h3 style="margin:0"><button class="race-title" translate="no" id="title-${h(race.id)}" data-detail="${h(race.id)}">${h(race.name)}</button></h3>
      <div class="race-info" translate="no"><span>⌖ ${h(race.town)}</span><span>~${formatDistance(race.proximity)} km de ${h(municipalities.find(town => town.id === $('#origin').value)?.name || 'Catarroja')}</span></div>
      <div class="race-tags"><span class="tag tag-${race.type}">${TYPE_LABELS[race.type]}</span><span class="tag verified-tag">✓ Data publicada</span></div></div>
    <div class="race-right"><div class="race-distance">${distanceLabel(race)} <small>km</small></div><button class="detail-link" data-detail="${h(race.id)}" aria-label="Veure detalls de ${h(race.name)}">Veure carrera <span aria-hidden="true">↗</span></button></div>
    <button class="save-button" data-save="${h(race.id)}" aria-label="${isSaved ? 'Llevar de guardades' : 'Guardar'}: ${h(race.name)}" aria-pressed="${isSaved}"><span aria-hidden="true">${isSaved ? '♥' : '♡'}</span></button>
  </article>`;
}

function render({ updateUrl = true } = {}) {
  if (!data) return;
  const selectedDistances = new FormData(form).getAll('distance');
  visible = selectRaces(data.races, municipalities.find(town => town.id === $('#origin').value) || data.origin, filters()).filter(race => !selectedDistances.length || selectedDistances.some(distance => matchesDistance(race.distances, distance)));
  $('#saved-count').textContent = saved.length;
  $('#saved-nav').setAttribute('aria-pressed', String(savedOnly));
  $('#saved-filter').setAttribute('aria-pressed', String(savedOnly));
  $('#saved-filter').textContent = `${savedOnly ? '♥' : '♡'} Només guardades`;
  $('#agenda-title').firstChild.textContent = savedOnly ? 'Les teues carreres ' : 'Carreres a l’horitzó ';
  $('#result-count').textContent = visible.length;
  const today = madridToday();
  $('#results-description').textContent = `${visible.length} ${visible.length === 1 ? 'carrera' : 'carreres'} · fins al ${longDate(oneYearAfter(today))}`;
  $('#export').disabled = !visible.length;
  if (!visible.length) {
    $('#race-list').innerHTML = `<div class="empty-state"><div class="empty-icon" aria-hidden="true">${savedOnly ? '♡' : '⌕'}</div><h3>${savedOnly ? 'La teua pròxima meta encara no està guardada' : 'Cap carrera amb estos filtres'}</h3><p>${savedOnly ? 'Toca el cor d’una carrera per a tindre-la ací. Només es mostren les que continuen dins del període i dels filtres.' : 'Prova a ampliar el radi o a canviar la distància i el mes. Només mostrem carreres futures amb data publicada.'}</p><button class="primary-button" data-reset>Veure totes les carreres →</button></div>`;
  } else if ($('#sort').value === 'near') {
    $('#race-list').innerHTML = visible.map(card).join('');
  } else {
    let currentMonth = '';
    $('#race-list').innerHTML = visible.map(race => {
      const month = race.date.slice(0, 7);
      let heading = '';
      if (month !== currentMonth) {
        const count = visible.filter(item => item.date.startsWith(month)).length;
        heading = `<h3 class="month-heading">${h(displayDate(race.date, { month: 'long', year: 'numeric' }))}<small>${count} ${count === 1 ? 'carrera' : 'carreres'}</small></h3>`;
        currentMonth = month;
      }
      return heading + card(race);
    }).join('');
  }
  const origin = municipalities.find(town => town.id === $('#origin').value);
  if (document.activeElement !== originSearch) originSearch.value = origin.name;
  $('#origin-coordinates').textContent = origin.name;
  $('#art-origin').textContent = origin.name + ' ↗';
  $('#sort').options[1].textContent = 'Més prop de ' + origin.name;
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
  if (show && !dialog.open) dialog.showModal();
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
    return `<li><strong>${h(route.modality)} · ${route.year}</strong> · ${label}<br>
      <a href="${h(route.url)}" target="_blank" rel="noopener noreferrer">${formats[route.kind]} ↗</a>
      · <a href="${h(route.sourceUrl)}" target="_blank" rel="noopener noreferrer">Font de ${h(route.source)} ↗</a></li>`;
  });
  const guide = routes.some(route => ['gpx', 'tcx', 'fit', 'wikiloc'].includes(route.kind))
    ? '<p>Si tens el fitxer del track, pots <a href="https://support.garmin.com/es-ES/?faq=wKuZXCaZRP4mWPX5aRz5h5" target="_blank" rel="noopener noreferrer">importar-lo a Garmin Connect ↗</a> i enviar-lo al rellotge.</p>' : '';
  return `<h3>Recorreguts</h3><ul>${items.join('')}</ul>${guide}`;
}

function raceDetails(id, show = true) {
  const race = data.races.find(item => item.id === id);
  if (!race) return;
  openDialog(`<h2 id="dialog-title" translate="no">${h(race.name)}</h2><span class="tag tag-${race.type}">${TYPE_LABELS[race.type]}</span>
    <div class="dialog-detail-grid"><div><span>Data</span>${h(longDate(race.date))}</div><div><span>Distància</span>${distanceLabel(race)} km</div><div><span>Hora publicada</span>${race.time || 'Pendent de confirmar'}</div><div><span>Població</span>${h(race.town)}</div></div>
    ${raceRoutes(race)}
    <p><b>Eixida:</b> ${h(race.location)}</p>${race.automaticNote ? `<p class="review-summary" translate="no">${h(race.automaticNote)}</p>` : ''}<p translate="no">${language === 'es' ? '<small>Notas del catálogo (idioma original):</small><br>' : ''}${h(race.note)}</p><h3>Fonts d’esta convocatòria</h3><ul>${race.sources.map(source => `<li><a href="${h(source.url)}" target="_blank" rel="noopener noreferrer">${h(source.label)} ↗</a></li>`).join('')}</ul><p>${race.verification === 'automatic' ? 'Incorporada automàticament' : 'Revisada manualment'} el ${h(longDate(race.verifiedAt))}.${race.automation?.checkedAt ? ` Última consulta automàtica: ${h(checkedDate(race.automation.checkedAt))}.` : ''} Confirma les condicions i els dorsals disponibles a la font.</p>
    <div class="dialog-actions"><a class="primary-button" href="${h(race.url)}" target="_blank" rel="noopener noreferrer">Consultar la convocatòria ↗</a><button class="secondary-button" data-calendar="${h(race.id)}">↓ Afegir al calendari</button><button class="secondary-button" data-save="${h(race.id)}" aria-pressed="${saved.includes(id)}">${saved.includes(id) ? '♥ Guardada' : '♡ Guardar'}</button></div><p style="font-size:10px">El fitxer de calendari guarda el dia complet; els horaris publicats apareixen en la descripció.</p>`, id, show);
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
  openDialog(`<h2 id="dialog-title">A prop, i encara per córrer.</h2><p>Una selecció de carreres a peu amb convocatòria publicada. No és un calendari exhaustiu de totes les proves de la província.</p><h3>Què vol dir «a prop»?</h3><p>Carreres amb convocatòria publicada als municipis de la província de València. Pots veure tota la província o aplicar un radi des del poble que tries. El radi es calcula en línia recta entre centres aproximats de poblacions amb la fórmula de Haversine. La llista inclou els 266 municipis i les coordenades provenen de GeoNames (CC BY 4.0). El poble i el radi es recorden en este navegador.</p><h3>Quin període cobrim?</h3><p>Des de demà fins a un any després de hui, segons l’hora d’Europe/Madrid. Excloem tot el dia actual per a no mostrar proves que ja hagen acabat. El límit es mou cada dia.</p><h3>Com es revisen les dades?</h3><p>La selecció de partida es va revisar manualment el ${h(longDate(data.manualReviewAt || data.updatedAt))}. Consultem diàriament els calendaris i les fitxes per a incorporar convocatòries i detectar canvis. Les dates passades s’oculten automàticament. Si una font falla o una dada és ambigua, conservem les dades bones i deixem el cas pendent. No s’han inventat dates de 2027 a partir d’edicions anteriors.</p><p>Els esdeveniments amb diverses distàncies compten com una cita. Incloem ruta, trail i proves infantils identificades com a tals. Mostrem les distàncies de carrera, excloent marxes, triatlons, natació i competicions híbrides amb obstacles. Els abonaments de circuit no compten com una carrera addicional. Les hores desconegudes es marquen com a pendents. Els ajustos manuals de reglament es conserven davant de xifres arrodonides del calendari.</p><h3>I les carreres guardades?</h3><p>Es guarden només en este navegador, sense compte ni servidor. Pots exportar les carreres visibles a un fitxer .ics. Es creen esdeveniments de dia complet per a evitar confusions entre modalitats i horaris.</p>`);
}

function downloadCalendar(races) {
  if (!races.length) return;
  const blob = new Blob([makeCalendar(races, new Date(), language)], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url;
  link.download = races.length === 1 ? `${races[0].id}.ics` : 'carreres-catarroja.ics';
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Calendari descarregat · esdeveniments de dia complet');
}

document.addEventListener('click', event => {
  const save = event.target.closest('[data-save]');
  const detail = event.target.closest('[data-detail]');
  const calendar = event.target.closest('[data-calendar]');
  if (save) toggleSave(save.dataset.save);
  else if (detail) raceDetails(detail.dataset.detail);
  else if (calendar) downloadCalendar(data.races.filter(race => race.id === calendar.dataset.calendar));
  else if (event.target.closest('[data-reset]')) resetFilters();
});
const originSearch = $('#origin-search'), originOptions = $('#origin-options');
let originActive = -1;
const originName = () => municipalities.find(town => town.id === $('#origin').value).name;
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
  originOptions.innerHTML = towns.map(town => `<li role="option" translate="no" id="origin-${town.id}" data-town="${town.id}" aria-selected="${town.id === current}">${h(town.name)}</li>`).join('')
    || `<li class="town-empty" role="presentation">${t('Cap municipi amb este nom')}</li>`;
  originOptions.hidden = false;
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
originSearch.addEventListener('input', () => {if (data) openOrigins(originSearch.value);});
// Leaving without choosing keeps the previous town.
originSearch.addEventListener('blur', () => {if (data) {closeOrigins(); originSearch.value = originName();}});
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
for (const id of ['saved-nav', 'saved-filter']) $(`#${id}`).addEventListener('click', () => { savedOnly = !savedOnly; render(); if (id === 'saved-nav') $('#agenda').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); });
for (const id of ['sources-open', 'sidebar-sources']) $(`#${id}`).addEventListener('click', showSources);
for (const id of ['method-open', 'footer-method']) $(`#${id}`).addEventListener('click', showMethod);
$('#dialog-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => { if (event.target === dialog) { const bounds = dialog.getBoundingClientRect(); if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close(); } });
$('#export').addEventListener('click', () => downloadCalendar(visible));
window.addEventListener('popstate', () => { if (data) { restoreUrl(); render({ updateUrl: false }); } });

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
    if (matchMedia('(max-width: 760px)').matches) $('#filter-details').open = false;
    restoreUrl(); render({ updateUrl: false });
  } catch (error) {
    console.error('No s’ha pogut carregar el calendari', error);
    $('#data-status').textContent = 'El calendari no s’ha pogut carregar';
    $('#results-description').textContent = 'Error en carregar les dades';
    $('#race-list').innerHTML = '<div class="empty-state"><h3>No hem pogut preparar l’agenda</h3><p>Comprova la connexió i torna-ho a provar.</p><button class="primary-button" id="retry">Tornar a carregar</button></div>';
    $('#retry').addEventListener('click', () => location.reload());
    localize();
  }
}
init();
