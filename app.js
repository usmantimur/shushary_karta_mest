cat > app.js <<'EOF'
const SHUSHARY_CENTER = [59.8050, 30.3580];
const ZOOM = 14;

const map = L.map('map', {
  center: SHUSHARY_CENTER,
  zoom: ZOOM,
  zoomControl: true
});

L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
  attribution: '&copy; OpenStreetMap, &copy; CARTO',
  subdomains: 'abcd',
  maxZoom: 20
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

const panel = document.getElementById('panel');
const panelPhoto = document.getElementById('panel-photo');
const panelTitle = document.getElementById('panel-title');
const panelMeta = document.getElementById('panel-meta');
const panelDesc = document.getElementById('panel-desc');

function openPanel(p) {
  panelPhoto.src = p.photo || 'img/placeholder.svg';
  panelTitle.textContent = p.name;
  panelMeta.textContent = p.meta || '';
  panelDesc.textContent = p.desc || '';
  panel.hidden = false;
}
function closePanel() { panel.hidden = true; }
document.getElementById('panel-close').addEventListener('click', closePanel);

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
      marker.on('click', () => openPanel(p));
    });
  });
EOF
