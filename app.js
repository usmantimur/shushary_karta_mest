const SHUSHARY_CENTER = [59.8050, 30.3580];
const SHUSHARY_ZOOM = 14;
const HOME_VIEW = { center: SHUSHARY_CENTER, zoom: SHUSHARY_ZOOM };
const GITHUB_NEW_ISSUE = 'https://github.com/usmantimur/shushary_karta_mest/issues/new';

const map = L.map('map', {
  center: SHUSHARY_CENTER,
  zoom: SHUSHARY_ZOOM,
  zoomControl: true
});

L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
  attribution: '&copy; Esri, HERE, Garmin',
  maxZoom: 16,
  pane: 'tilePane'
}).addTo(map);

map.createPane('maskPane');
map.getPane('maskPane').style.zIndex = 350;
map.getPane('maskPane').style.pointerEvents = 'none';

map.createPane('boundaryPane');
map.getPane('boundaryPane').style.zIndex = 360;
map.getPane('boundaryPane').style.pointerEvents = 'none';

document.getElementById('home-btn').addEventListener('click', () => {
  map.flyTo(HOME_VIEW.center, HOME_VIEW.zoom, { duration: 0.6 });
});

/* ---------- Попап ---------- */
function popupHtml(p) {
  const kicker = p.type === 'house' ? 'Жилой дом' : 'Точка на карте';
  return `
    <div class="pop">
      <img class="pop__photo" src="${p.photo || 'img/placeholder.svg'}" alt="">
      <p class="pop__kicker">${kicker}</p>
      <h3 class="pop__title">${p.name}</h3>
      <p class="pop__meta">${p.meta || ''}</p>
      <p class="pop__desc">${p.desc || ''}</p>
    </div>
  `;
}
const popupOpts = {
  closeButton: true,
  autoPan: true,
  autoPanPadding: [24, 24],
  className: 'popup'
};

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function houseAddress(props) {
  if (!props) return '';
  const street = props['addr:street'];
  const num = props['addr:housenumber'];
  if (street && num) return `${street}, ${num}`;
  return street || num || '';
}

/* ---------- Цвета активных домов ---------- */
const ACTIVE_FILL = '#b9a7e0';
const ACTIVE_STROKE = '#6b4fa8';
const ACTIVE_FILL_OPACITY = 0.28;
const ACTIVE_HOVER_OPACITY = 0.42;
const ACTIVE_CLICK_OPACITY = 0.55;

const byOsmId = new Map();
const layersById = new Map();
const houseLayers = [];

let pickMode = false;
let pickDraft = null;
let pickMarker = null;
let pickHouseLayer = null;
let suppressMapClick = false;

function jsonOrNull(url) {
  return fetch(url).then(async r => {
    if (!r.ok) return null;
    const text = await r.text();
    try {
      return JSON.parse(text);
    } catch (err) {
      console.error('Невалидный JSON:', url, err);
      return null;
    }
  }).catch(() => null);
}

Promise.all([
  jsonOrNull('data/points.json'),
  jsonOrNull('data/boundary.geojson'),
  jsonOrNull('data/houses.geojson')
]).then(([pointsData, boundary, houses]) => {
  const points = (pointsData && pointsData.points) || [];
  points.forEach(p => {
    if (p.osm_id) byOsmId.set(String(p.osm_id), p);
  });

  if (boundary && boundary.features) {
    L.geoJSON(boundary, {
      pane: 'maskPane',
      interactive: false,
      style: {
        color: '#ffffff',
        weight: 0,
        fillColor: '#ffffff',
        fillOpacity: 1
      }
    }).addTo(map);

    L.geoJSON(boundary, {
      pane: 'boundaryPane',
      interactive: false,
      style: {
        color: '#111',
        weight: 1.5,
        dashArray: '4 4',
        fill: false
      }
    }).addTo(map);
  }

  if (houses && houses.features) {
    L.geoJSON(houses, {
      style: f => {
        const hasInfo = byOsmId.has(String(f.properties.osm_id));
        return hasInfo
          ? { color: ACTIVE_STROKE, weight: 1.5, fillColor: ACTIVE_FILL, fillOpacity: ACTIVE_FILL_OPACITY, className: 'building' }
          : { color: '#888', weight: 1, fillColor: '#111', fillOpacity: 0.02, className: 'building' };
      },
      onEachFeature: (f, layer) => {
        const osmId = String(f.properties.osm_id);
        const info = byOsmId.get(osmId);
        houseLayers.push({ layer, feature: f });

        if (info) {
          layer.bindPopup(popupHtml(info), popupOpts);
          layersById.set(info.id, layer);

          layer.on('mouseover', () => {
            if (pickMode || layer._active) return;
            layer.setStyle({ fillOpacity: ACTIVE_HOVER_OPACITY, weight: 2 });
          });
          layer.on('mouseout', () => {
            if (pickMode || layer._active) return;
            layer.setStyle({ fillOpacity: ACTIVE_FILL_OPACITY, weight: 1.5 });
          });

          layer.on('click', e => {
            if (pickMode) {
              L.DomEvent.stop(e);
              selectHouse(f, layer);
              return;
            }
            layer._active = true;
            layer.setStyle({ fillOpacity: ACTIVE_CLICK_OPACITY, color: '#4b3578', weight: 2.2 });

            const el = layer.getElement && layer.getElement();
            if (el) {
              el.classList.remove('pulse-once');
              void el.offsetWidth;
              el.classList.add('pulse-once');
            }
          });

          layer.on('popupclose', () => {
            layer._active = false;
            layer.setStyle({ fillOpacity: ACTIVE_FILL_OPACITY, color: ACTIVE_STROKE, weight: 1.5 });
          });
        } else {
          layer.on('mouseover', () => {
            if (!pickMode) layer.setStyle({ fillOpacity: 0.08 });
          });
          layer.on('mouseout', () => {
            if (!pickMode && layer !== pickHouseLayer) layer.setStyle({ fillOpacity: 0.02 });
          });
          layer.on('click', e => {
            if (!pickMode) return;
            L.DomEvent.stop(e);
            selectHouse(f, layer);
          });
        }
      }
    }).addTo(map);
  }

  points.forEach(p => {
    if (p.osm_id) return;
    if (p.lat == null || p.lon == null) return;

    const isHouse = p.type === 'house';
    const icon = L.divIcon({
      className: '',
      html: `<div class="${isHouse ? 'marker-house' : 'marker-test'}"></div>`,
      iconSize: isHouse ? [12, 12] : [14, 14],
      iconAnchor: isHouse ? [6, 6] : [7, 7]
    });

    const marker = L.marker([p.lat, p.lon], { icon })
      .addTo(map)
      .bindPopup(popupHtml(p), popupOpts);
    layersById.set(p.id, marker);
  });

  buildStrip(points);
});

map.on('click', e => {
  if (suppressMapClick) {
    suppressMapClick = false;
    return;
  }
  if (!pickMode) return;
  selectFreePoint(e.latlng);
});

/* ---------- Лента ---------- */
function buildStrip(points) {
  const track = document.getElementById('strip-track');
  if (!track) return;
  track.innerHTML = '';

  points.forEach(p => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'place-card';
    card.innerHTML = `
      <span class="place-card__media">
        <img class="place-card__photo" src="${escapeHtml(p.photo || 'img/placeholder.svg')}" alt="">
      </span>
      <div class="place-card__body">
        <p class="place-card__kicker">${p.type === 'house' ? 'Жилой дом' : 'Точка на карте'}</p>
        <h3 class="place-card__title">${escapeHtml(p.name)}</h3>
        <p class="place-card__meta">${escapeHtml(p.meta || '')}</p>
      </div>
    `;
    card.addEventListener('click', () => focusPoint(p));
    track.appendChild(card);
  });
}

function focusPoint(p) {
  const layer = layersById.get(p.id);
  if (!layer) return;

  if (layer.getBounds) {
    const bounds = layer.getBounds();
    const center = bounds.getCenter();
    map.flyTo(center, Math.max(map.getZoom(), 16), { duration: 0.6 });
    layer.openPopup();
  } else {
    const latlng = layer.getLatLng();
    map.flyTo(latlng, Math.max(map.getZoom(), 16), { duration: 0.6 });
    layer.openPopup();
  }
}

/* ---------- Масштаб попапа по зуму ---------- */
const POP_BASE_ZOOM = 14;
const POP_MIN_SCALE = 0.72;
const POP_MAX_SCALE = 1.0;

function updatePopupScale() {
  const z = map.getZoom();
  const raw = 1 - (POP_BASE_ZOOM - z) * 0.08;
  const scale = Math.max(POP_MIN_SCALE, Math.min(POP_MAX_SCALE, raw));
  document.documentElement.style.setProperty('--pop-scale', scale);
}
map.on('zoomend', updatePopupScale);
updatePopupScale();

/* ---------- Появление секции ---------- */
const placesSection = document.querySelector('.places');
if (placesSection) {
  placesSection.classList.add('is-reveal-ready');
  if ('IntersectionObserver' in window) {
    const placesObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-revealed');
        placesObserver.unobserve(entry.target);
      });
    }, { threshold: 0.12 });
    placesObserver.observe(placesSection);
  } else {
    placesSection.classList.add('is-revealed');
  }
}

/* ---------- Предложить место ---------- */
const suggestBtn = document.getElementById('suggest-btn');
const pickBanner = document.getElementById('pick-banner');
const pickCancel = document.getElementById('pick-cancel');
const suggestModal = document.getElementById('suggest-modal');
const suggestForm = document.getElementById('suggest-form');
const suggestLoc = document.getElementById('suggest-loc');
const suggestCancel = document.getElementById('suggest-cancel');
const layoutEl = document.querySelector('.layout');

suggestBtn.addEventListener('click', () => {
  if (pickMode) {
    exitPickMode();
    return;
  }
  enterPickMode();
});
pickCancel.addEventListener('click', exitPickMode);
suggestCancel.addEventListener('click', () => closeSuggestModal(true));
suggestModal.addEventListener('click', e => {
  if (e.target === suggestModal) closeSuggestModal(true);
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!suggestModal.hidden) closeSuggestModal(true);
  else if (pickMode) exitPickMode();
});

function enterPickMode() {
  pickMode = true;
  map.closePopup();
  layoutEl.classList.add('is-picking');
  suggestBtn.classList.add('is-active');
  pickBanner.hidden = false;
}

function exitPickMode() {
  pickMode = false;
  layoutEl.classList.remove('is-picking');
  suggestBtn.classList.remove('is-active');
  pickBanner.hidden = true;
  clearPickGraphics();
}

function clearPickGraphics() {
  if (pickMarker) {
    map.removeLayer(pickMarker);
    pickMarker = null;
  }
  if (pickHouseLayer) {
    const osmId = String(pickHouseLayer.feature.properties.osm_id);
    const hasInfo = byOsmId.has(osmId);
    pickHouseLayer.setStyle(hasInfo
      ? { fillOpacity: ACTIVE_FILL_OPACITY, color: ACTIVE_STROKE, weight: 1.5 }
      : { fillOpacity: 0.02, color: '#888', weight: 1 });
    pickHouseLayer = null;
  }
}

function selectHouse(feature, layer) {
  suppressMapClick = true;
  map.closePopup();
  clearPickGraphics();
  pickHouseLayer = layer;
  pickHouseLayer.feature = feature;
  layer.setStyle({ fillOpacity: ACTIVE_CLICK_OPACITY, color: '#4b3578', weight: 2.2 });
  const addr = houseAddress(feature.properties);
  const osmId = String(feature.properties.osm_id);
  pickDraft = {
    kind: 'house',
    osm_id: osmId,
    address: addr,
    lat: null,
    lon: null
  };
  openSuggestModal(addr ? `Дом · ${addr} · OSM ${osmId}` : `Дом · OSM ${osmId}`);
}

function selectFreePoint(latlng) {
  clearPickGraphics();
  pickMarker = L.marker(latlng, {
    icon: L.divIcon({
      className: '',
      html: '<div class="marker-pick"></div>',
      iconSize: [14, 14],
      iconAnchor: [7, 7]
    })
  }).addTo(map);
  const lat = +latlng.lat.toFixed(6);
  const lon = +latlng.lng.toFixed(6);
  pickDraft = { kind: 'point', osm_id: '', address: '', lat, lon };
  openSuggestModal(`Точка · ${lat}, ${lon}`);
}

function openSuggestModal(locText) {
  pickMode = false;
  layoutEl.classList.remove('is-picking');
  pickBanner.hidden = true;
  suggestBtn.classList.remove('is-active');
  suggestLoc.textContent = locText;
  suggestForm.reset();
  suggestModal.hidden = false;
  const nameInput = suggestForm.elements.name;
  if (nameInput) nameInput.focus();
}

function closeSuggestModal(cancelPick) {
  suggestModal.hidden = true;
  if (cancelPick) {
    pickDraft = null;
    clearPickGraphics();
  }
}

suggestForm.addEventListener('submit', e => {
  e.preventDefault();
  if (!pickDraft) return;
  const fd = new FormData(suggestForm);
  const name = (fd.get('name') || '').toString().trim();
  const category = (fd.get('category') || '').toString().trim();
  const desc = (fd.get('desc') || '').toString().trim();
  const photo = (fd.get('photo') || '').toString().trim();
  const author = (fd.get('author') || '').toString().trim();

  const title = `Место: ${name}`;
  const body = [
    '## Предложение места',
    '',
    `**Название:** ${name}`,
    `**Категория:** ${category}`,
    `**Описание:** ${desc}`,
    `**Фото:** ${photo || '—'}`,
    `**Автор:** ${author || '—'}`,
    '',
    '### Координаты / привязка',
    pickDraft.kind === 'house'
      ? `**Тип:** дом\n**osm_id:** ${pickDraft.osm_id}\n**Адрес:** ${pickDraft.address || '—'}`
      : `**Тип:** точка\n**lat:** ${pickDraft.lat}\n**lon:** ${pickDraft.lon}`,
    '',
    '_Локальная демонстрация механики. Модерация вручную, добавление в `data/points.json`._'
  ].join('\n');

  const url = `${GITHUB_NEW_ISSUE}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  window.open(url, '_blank', 'noopener');
  closeSuggestModal(true);
});
