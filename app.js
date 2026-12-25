const SHUSHARY_CENTER = [59.8050, 30.3580];
const ZOOM = 14;

const map = L.map('map', {
  center: SHUSHARY_CENTER,
  zoom: ZOOM,
  zoomControl: true
});

L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
  attribution: '&copy; Esri, HERE, Garmin',
  maxZoom: 16
}).addTo(map);

fetch('data/buildings.geojson')
  .then(r => r.ok ? r.json() : null)
  .then(geo => {
    if (!geo) return;
    L.geoJSON(geo, {
      style: { color: '#111', weight: 1, fillColor: '#111', fillOpacity: 0.03 },
      onEachFeature: (f, layer) => {
        layer.on('mouseover', () => layer.setStyle({ fillOpacity: 0.12 }));
        layer.on('mouseout',  () => layer.setStyle({ fillOpacity: 0.03 }));
      }
    }).addTo(map);
  })
  .catch(() => {});

/* ---------- Попап ---------- */
const popup = L.popup({
  closeButton: true,
  autoPan: true,
  autoPanPadding: [24, 24],
  offset: [0, -10],
  className: 'popup'
});

function popupHtml(p) {
  const kicker = p.type === 'house' ? 'Жилой дом' : 'Точка на карте';
  return `
    <div class="pop">
      <img class="pop__photo" src="${p.photo || 'img/placeholder.svg'}" alt="">
      <p class="pop__kicker">${kicker}</p>
      <h3 class="pop__title">${p.name}</h3>
      <p class="pop__meta">${p.meta || ''}</p>
      <p class="pop__desc">${p.desc || ''}</p>
      <button class="pop__btn" type="button" disabled>Скоро можно будет предложить своё</button>
    </div>
  `;
}

function openPopup(p, latlng) {
  popup.setLatLng(latlng).setContent(popupHtml(p)).openOn(map);
}

fetch('data/points.json')
  .then(r => r.json())
  .then(data => {
    data.points.forEach(p => {
      const isHouse = p.type === 'house';
      const icon = L.divIcon({
        className: '',
        html: `<div class="${isHouse ? 'marker-house' : 'marker-test'}"></div>`,
        iconSize: isHouse ? [12, 12] : [14, 14],
        iconAnchor: isHouse ? [6, 6] : [7, 7]
      });
      const marker = L.marker([p.lat, p.lon], { icon }).addTo(map);

      marker.bindPopup(popupHtml(p), {
        closeButton: true,
        autoPan: true,
        autoPanPadding: [24, 24],
        offset: [0, -12],
        className: 'popup'
      });
    });
  });
