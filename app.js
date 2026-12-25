const SHUSHARY_CENTER = [59.8050, 30.3580];
const SHUSHARY_ZOOM = 14;
const HOME_VIEW = { center: SHUSHARY_CENTER, zoom: SHUSHARY_ZOOM };

const map = L.map('map', {
  center: SHUSHARY_CENTER,
  zoom: SHUSHARY_ZOOM,
  zoomControl: true
});

L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
  attribution: '&copy; Esri, HERE, Garmin',
  maxZoom: 16
}).addTo(map);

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

/* ---------- Цвета активных домов ---------- */
const ACTIVE_FILL = '#b9a7e0';
const ACTIVE_STROKE = '#6b4fa8';
const ACTIVE_FILL_OPACITY = 0.28;
const ACTIVE_HOVER_OPACITY = 0.42;
const ACTIVE_CLICK_OPACITY = 0.55;

const byOsmId = new Map();

Promise.all([
  fetch('data/points.json').then(r => r.json()),
  fetch('data/boundary.geojson').then(r => r.ok ? r.json() : null).catch(() => null),
  fetch('data/houses.geojson').then(r => r.ok ? r.json() : null).catch(() => null)
]).then(([pointsData, boundary, houses]) => {
  pointsData.points.forEach(p => {
    if (p.osm_id) byOsmId.set(String(p.osm_id), p);
  });

  /* Граница жилой зоны */
  if (boundary && boundary.features) {
    L.geoJSON(boundary, {
      style: {
        color: '#111',
        weight: 1.5,
        dashArray: '4 4',
        fillColor: '#111',
        fillOpacity: 0.03
      },
      interactive: false
    }).addTo(map);
  }

  /* Дома */
  if (houses && houses.features) {
    L.geoJSON(houses, {
      style: f => {
        const hasInfo = byOsmId.has(String(f.properties.osm_id));
        return hasInfo
          ? { color: ACTIVE_STROKE, weight: 1.5, fillColor: ACTIVE_FILL, fillOpacity: ACTIVE_FILL_OPACITY }
          : { color: '#888', weight: 1, fillColor: '#111', fillOpacity: 0.02 };
      },
      onEachFeature: (f, layer) => {
        const osmId = String(f.properties.osm_id);
        const info = byOsmId.get(osmId);

        if (info) {
          layer.bindPopup(popupHtml(info), popupOpts);

          layer.on('mouseover', () => {
            if (!layer._active) layer.setStyle({ fillOpacity: ACTIVE_HOVER_OPACITY, weight: 2 });
          });
          layer.on('mouseout', () => {
            if (!layer._active) layer.setStyle({ fillOpacity: ACTIVE_FILL_OPACITY, weight: 1.5 });
          });

          layer.on('click', () => {
            layer._active = true;
            layer.setStyle({ fillOpacity: ACTIVE_CLICK_OPACITY, color: '#4b3578', weight: 2.2 });

            const el = layer.getElement && layer.getElement();
            if (el) {
              el.classList.remove('pulse-once');
              void el.offsetWidth; // рестарт анимации
              el.classList.add('pulse-once');
            }
          });

          layer.on('popupclose', () => {
            layer._active = false;
            layer.setStyle({ fillOpacity: ACTIVE_FILL_OPACITY, color: ACTIVE_STROKE, weight: 1.5 });
          });
        } else {
          layer.on('mouseover', () => layer.setStyle({ fillOpacity: 0.08 }));
          layer.on('mouseout',  () => layer.setStyle({ fillOpacity: 0.02 }));
        }
      }
    }).addTo(map);
  }

  /* Произвольные точки */
  pointsData.points.forEach(p => {
    if (p.osm_id) return;
    if (p.lat == null || p.lon == null) return;

    const isHouse = p.type === 'house';
    const icon = L.divIcon({
      className: '',
      html: `<div class="${isHouse ? 'marker-house' : 'marker-test'}"></div>`,
      iconSize: isHouse ? [12, 12] : [14, 14],
      iconAnchor: isHouse ? [6, 6] : [7, 7]
    });

    L.marker([p.lat, p.lon], { icon })
      .addTo(map)
      .bindPopup(popupHtml(p), popupOpts);
  });

  /* ---------- Масштаб попапа по зуму ---------- */
const POP_BASE_ZOOM = 14;   // при этом зуме попап обычного размера
const POP_MIN_SCALE = 0.72; // минимальный размер (на дальнем зуме)
const POP_MAX_SCALE = 1.0;  // максимальный (на близком)

function updatePopupScale() {
  const z = map.getZoom();
  // Чем дальше (меньше zoom), тем меньше попап
  const raw = 1 - (POP_BASE_ZOOM - z) * 0.08;
  const scale = Math.max(POP_MIN_SCALE, Math.min(POP_MAX_SCALE, raw));
  document.documentElement.style.setProperty('--pop-scale', scale);
}
map.on('zoomend', updatePopupScale);
updatePopupScale();
});
