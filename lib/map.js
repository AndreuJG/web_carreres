import {t} from './i18n.js';
import {escapeHtml} from './races.js';
import {municipalities, provinceMunicipality, townName} from './municipalities.js';

const SVG = 'http://www.w3.org/2000/svg';
const DEGREE_KM = 111.2;
const MAX_ZOOM = 12;
// Approximate coastline through seaside places in GeoNames (CC BY 4.0), from Castelló to Calp.
const COAST = [[39.97358, 0.01284], [39.87699, -0.05583], [39.80907, -0.14701], [39.74329, -0.17824], [39.6622, -0.21749],
  [39.60804, -0.26539], [39.50841, -0.32217], [39.45875, -0.33293], [39.38333, -0.33333], [39.31305, -0.3174],
  [39.27718, -0.27569], [39.2268, -0.2466], [39.18625, -0.21947], [39.12006, -0.24337], [39.002, -0.164],
  [38.95036, -0.14007], [38.91667, -0.08333], [38.8525, 0.0849], [38.79624, 0.18198], [38.68904, 0.14222], [38.6372, 0.07407]];
const LANDMARKS = ['Valencia', 'Sagunto/Sagunt', 'Gandia', 'Xàtiva', 'Llíria', 'Requena', 'Alzira', 'Ontinyent', 'Ademuz'];

export function mapGroups(races) {
  const groups = new Map();
  for (const race of races) {
    const town = provinceMunicipality(race);
    const key = town?.id || `${race.lat},${race.lon}`;
    if (!groups.has(key)) groups.set(key, {key, name: town?.name || race.town, lat: town?.lat ?? race.lat, lon: town?.lon ?? race.lon, races: []});
    groups.get(key).races.push(race);
  }
  return [...groups.values()];
}

// Joins markers that would overlap, so every point can be tapped.
export function clusterPoints(points, distance) {
  const clusters = [];
  for (const point of [...points].sort((a, b) => b.races.length - a.races.length)) {
    const near = clusters.find(cluster => Math.hypot(cluster.x - point.x, cluster.y - point.y) < distance);
    if (near) near.groups.push(point);
    else clusters.push({x: point.x, y: point.y, groups: [point]});
  }
  return clusters;
}

const project = ({lat, lon}) => ({x: lon * Math.cos(39.4 * Math.PI / 180), y: -lat});

export function createRaceMap({container, renderRaces}) {
  const canvas = container.querySelector('.map-canvas');
  const markers = container.querySelector('.map-markers');
  const panel = container.querySelector('.map-panel');
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  canvas.prepend(svg);
  let latest, size, base, zoom = 1, centre, selected = new Set(), frame;

  const scale = () => base * zoom;
  const place = point => {
    const {x, y} = project(point);
    return {x: (x - centre.x) * scale() + size.width / 2, y: (y - centre.y) * scale() + size.height / 2};
  };
  function fit() {
    const {origin, radius, groups} = latest;
    const points = radius === 'all' ? [...municipalities, ...groups].map(project) : (() => {
      const {x, y} = project(origin), reach = Number(radius) / DEGREE_KM;
      return [{x: x - reach, y: y - reach}, {x: x + reach, y: y + reach}];
    })();
    const xs = points.map(point => point.x), ys = points.map(point => point.y);
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    base = Math.min((size.width - 36) / (right - left), (size.height - 36) / (bottom - top));
    centre = {x: (left + right) / 2, y: (top + bottom) / 2};
    zoom = 1;
  }
  function measure() {
    const next = {width: canvas.clientWidth, height: canvas.clientHeight};
    if (!next.width || next.width === size?.width && next.height === size?.height) return;
    size = next;
    if (!latest) return;
    const [oldCentre, oldZoom] = [centre, zoom];
    fit();
    if (oldZoom > 1) {centre = oldCentre; zoom = oldZoom;}
    schedule();
  }
  function labels(clusters) {
    const taken = clusters.map(({x, y}) => [x - 14, y - 14, x + 14, y + 14]);
    const names = [];
    const known = new Set();
    const add = (town, strong = false) => {
      const id = town.id || town.key;
      if (known.has(id)) return;
      known.add(id);
      const label = townName(town);
      const {x, y} = place(town);
      if (x < 0 || y < 12 || x > size.width || y > size.height) return;
      const width = label.length * 7 + 6;
      for (const [left, top] of [[x + 14, y - 8], [x - width - 12, y - 8], [x - width / 2, y + 14], [x - width / 2, y - 30]]) {
        const box = [left, top, left + width, top + 16];
        if (left < 2 || box[2] > size.width - 2 || taken.some(other => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1])) continue;
        taken.push(box);
        names.push(`<text x="${left + 3}" y="${top + 12}"${strong ? ' class="map-origin-name"' : ''}>${escapeHtml(label)}</text>`);
        return;
      }
    };
    add(latest.origin, true);
    municipalities.filter(town => LANDMARKS.includes(town.name)).forEach(town => add(town));
    // Closer views have room for more names: first towns with races, then the rest.
    if (scale() > 700) latest.groups.forEach(group => add(group));
    if (scale() > 2200) municipalities.forEach(town => add(town));
    return names.join('');
  }
  function draw() {
    frame = null;
    if (!latest || !size?.width) return;
    const {origin, radius, groups} = latest;
    const clusters = clusterPoints(groups.map(group => ({...group, ...place(group)})), 27);
    const at = point => {const {x, y} = place(point); return `${x.toFixed(1)} ${y.toFixed(1)}`;};
    const coast = [{lat: 41.5, lon: 0.9}, ...COAST.map(([lat, lon]) => ({lat, lon})), {lat: 38, lon: -0.6}, {lat: 38, lon: 5}, {lat: 41.5, lon: 5}];
    const centrePoint = place(origin);
    svg.setAttribute('viewBox', `0 0 ${size.width} ${size.height}`);
    svg.innerHTML = `<path class="map-sea" d="M${coast.map(at).join('L')}Z"/>`
      + (radius === 'all' ? '' : `<circle class="map-radius" cx="${centrePoint.x}" cy="${centrePoint.y}" r="${Number(radius) / DEGREE_KM * scale()}"/>`)
      + `<path class="map-towns" d="${municipalities.map(town => `M${at(town)}h0`).join('')}"/>`
      + `<circle class="map-origin" cx="${centrePoint.x}" cy="${centrePoint.y}" r="6"/><g class="map-names">${labels(clusters)}</g>`;
    const focused = document.activeElement?.closest?.('.map-marker')?.dataset.key;
    markers.replaceChildren(...clusters.map(({x, y, groups: joined}) => {
      const count = joined.reduce((sum, group) => sum + group.races.length, 0);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'map-marker';
      button.dataset.key = joined[0].key;
      button.style.left = `${x}px`; button.style.top = `${y}px`;
      button.textContent = count > 1 ? count : '';
      button.hidden = x < -20 || y < -20 || x > size.width + 20 || y > size.height + 20;
      button.setAttribute('aria-label', `${joined.map(group => group.name).join(', ')}: ${count} ${t(count === 1 ? 'carrera' : 'carreres')}`);
      button.setAttribute('aria-pressed', String(joined.some(group => selected.has(group.key))));
      button.addEventListener('click', () => {selected = new Set(joined.map(group => group.key)); draw(); showPanel(); revealPanel();});
      return button;
    }));
    if (focused) [...markers.children].find(button => button.dataset.key === focused)?.focus({preventScroll: true});
    canvas.classList.toggle('zoomed', zoom > 1);
    container.querySelector('[data-zoom="out"]').disabled = zoom <= 1;
    container.querySelector('[data-zoom="in"]').disabled = zoom >= MAX_ZOOM;
  }
  const schedule = () => {frame ||= requestAnimationFrame(draw);};
  function showPanel() {
    const chosen = latest.groups.filter(group => selected.has(group.key));
    const races = chosen.flatMap(group => group.races).sort((a, b) => a.date.localeCompare(b.date));
    panel.innerHTML = races.length ? renderRaces(races) : `<p>${t(latest.groups.length ? 'Toca un punt per a veure’n les carreres.' : 'Cap carrera amb estos filtres')}</p>`;
    panel.scrollTop = 0;
  }
  // Brings the first race into view without pushing the map away.
  function revealPanel() {
    const missing = panel.getBoundingClientRect().top + 130 - window.innerHeight;
    if (missing > 0) window.scrollBy({top: missing});
  }
  // Keeps the point under the fingers or the pointer still while the scale changes.
  function zoomTo(value, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
    measure();
    if (!latest || !size) return;
    const next = Math.min(MAX_ZOOM, Math.max(1, value));
    if (next === 1) fit();
    else {
      const before = scale(), after = base * next;
      centre = {x: centre.x + (x - size.width / 2) * (1 / before - 1 / after), y: centre.y + (y - size.height / 2) * (1 / before - 1 / after)};
      zoom = next;
    }
    schedule();
  }
  const pointers = new Map();
  let moved = false;
  canvas.addEventListener('pointerdown', event => {
    if (!pointers.size) moved = false;
    if (event.target.closest('.map-zoom')) return;
    pointers.set(event.pointerId, {clientX: event.clientX, clientY: event.clientY});
  });
  window.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId);
    if (!previous || !size) return;
    const dx = event.clientX - previous.clientX, dy = event.clientY - previous.clientY;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true;
    const others = [...pointers].filter(([id]) => id !== event.pointerId).map(([, point]) => point);
    if (others.length) {
      const bounds = canvas.getBoundingClientRect(), [other] = others;
      const gap = Math.hypot(previous.clientX - other.clientX, previous.clientY - other.clientY);
      const next = Math.hypot(event.clientX - other.clientX, event.clientY - other.clientY);
      if (gap > 10) zoomTo(zoom * next / gap, (event.clientX + other.clientX) / 2 - bounds.left, (event.clientY + other.clientY) / 2 - bounds.top);
    } else if (zoom > 1) {
      centre = {x: centre.x - dx / scale(), y: centre.y - dy / scale()};
      schedule();
    }
    previous.clientX = event.clientX; previous.clientY = event.clientY;
  });
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, event => pointers.delete(event.pointerId));
  // A drag that ends on a marker must not select it.
  canvas.addEventListener('click', event => {if (moved && event.detail) {event.stopPropagation(); event.preventDefault();} moved = false;}, true);
  canvas.addEventListener('dblclick', event => {
    if (event.target.closest('button')) return;
    const bounds = canvas.getBoundingClientRect();
    zoomTo(zoom * 2, event.clientX - bounds.left, event.clientY - bounds.top);
  });
  canvas.addEventListener('wheel', event => {
    // Plain scrolling keeps moving the page; pinching on a trackpad arrives with ctrlKey.
    if (!event.ctrlKey) return;
    event.preventDefault();
    const bounds = canvas.getBoundingClientRect();
    zoomTo(zoom * Math.exp(-event.deltaY / 200), event.clientX - bounds.left, event.clientY - bounds.top);
  }, {passive: false});
  container.querySelectorAll('[data-zoom]').forEach(button => button.addEventListener('click', () => zoomTo(zoom * (button.dataset.zoom === 'in' ? 1.7 : 1 / 1.7))));
  new ResizeObserver(measure).observe(canvas);

  return {
    update(races, origin, radius) {
      const moveView = !latest || latest.origin.id !== origin.id || String(latest.radius) !== String(radius);
      latest = {races, origin, radius, groups: mapGroups(races)};
      if (moveView) selected = new Set();
      if (size && (moveView || !base)) fit();
      schedule();
      showPanel();
    }
  };
}
