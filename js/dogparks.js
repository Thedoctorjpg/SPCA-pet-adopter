const AUCKLAND_CENTER = { lat: -36.8485, lng: 174.7633 };

const parkState = {
  parks: [],
  query: '',
  radius: 5000,
  userLat: null,
  userLng: null,
  loading: false,
  loaded: false,
  map: null,
  markers: [],
  userMarker: null,
  highlightId: null,
};

function formatArea(sqM) {
  if (sqM >= 10000) return `${(sqM / 10000).toFixed(1)} ha`;
  return `${sqM.toLocaleString()} m²`;
}

function parkMapsUrl(park) {
  return `https://www.google.com/maps/search/?api=1&query=${park.lat},${park.lng}`;
}

function filterLocalParks() {
  if (!parkState.query) return parkState.parks;
  const q = parkState.query.toLowerCase();
  return parkState.parks.filter((p) =>
    [p.name, p.suburb].join(' ').toLowerCase().includes(q)
  );
}

function renderParkList() {
  const list = $('#park-list');
  const parks = filterLocalParks();
  list.innerHTML = '';

  parks.forEach((park) => {
    const item = document.createElement('button');
    item.className = 'park-item' + (parkState.highlightId === park.id ? ' active' : '');
    item.dataset.id = park.id;
    item.innerHTML = `
      <div class="park-item-top">
        <h3>${park.name}</h3>
        ${park.distanceKm != null ? `<span class="park-distance">${formatDistance(park.distanceKm)}</span>` : ''}
      </div>
      <p class="park-suburb">${park.suburb || 'Auckland'}</p>
      <p class="park-area">${formatArea(park.areaSqM)} off-leash</p>
    `;
    item.addEventListener('click', () => highlightPark(park.id, true));
    list.appendChild(item);
  });

  $('#park-results-count').textContent =
    parks.length === 1
      ? '1 off-leash area'
      : `${parks.length} off-leash areas`;

  $('#park-empty').hidden = parks.length > 0 || parkState.loading;
  list.hidden = parks.length === 0 && !parkState.loading;
}

function highlightPark(id, panMap) {
  parkState.highlightId = id;
  renderParkList();

  parkState.markers.forEach(({ id: mid, marker }) => {
    const el = marker.getElement();
    if (el) el.classList.toggle('park-marker-active', mid === id);
  });

  if (panMap && parkState.map) {
    const park = parkState.parks.find((p) => p.id === id);
    if (park) parkState.map.setView([park.lat, park.lng], 15, { animate: true });
  }

  const listItem = $(`.park-item[data-id="${id}"]`);
  if (listItem) listItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function initParkMap() {
  if (parkState.map) return;

  parkState.map = L.map('park-map', { scrollWheelZoom: true }).setView(
    [AUCKLAND_CENTER.lat, AUCKLAND_CENTER.lng],
    12
  );

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  }).addTo(parkState.map);
}

function clearParkMarkers() {
  parkState.markers.forEach(({ marker }) => marker.remove());
  parkState.markers = [];
  if (parkState.userMarker) {
    parkState.userMarker.remove();
    parkState.userMarker = null;
  }
}

function renderParkMap() {
  initParkMap();
  clearParkMarkers();

  const parks = filterLocalParks();

  if (parkState.userLat != null) {
    parkState.userMarker = L.circleMarker([parkState.userLat, parkState.userLng], {
      radius: 8,
      color: '#2d6a4f',
      fillColor: '#52b788',
      fillOpacity: 0.9,
      weight: 2,
    })
      .addTo(parkState.map)
      .bindPopup('You are here');
  }

  parks.forEach((park) => {
    const marker = L.circleMarker([park.lat, park.lng], {
      radius: 7,
      color: '#1b4332',
      fillColor: '#40916c',
      fillOpacity: 0.85,
      weight: 2,
    })
      .addTo(parkState.map)
      .bindPopup(`<strong>${park.name}</strong><br>${park.suburb || ''}`);

    marker.on('click', () => highlightPark(park.id, false));
    parkState.markers.push({ id: park.id, marker });
  });

  if (parks.length) {
    const bounds = L.latLngBounds(
      parks.map((p) => [p.lat, p.lng])
    );
    if (parkState.userLat != null) {
      bounds.extend([parkState.userLat, parkState.userLng]);
    }
    parkState.map.fitBounds(bounds.pad(0.15));
  }

  setTimeout(() => parkState.map?.invalidateSize(), 100);
}

function setParkLoading(on) {
  parkState.loading = on;
  $('#park-loading').hidden = !on;
  $('#park-list').hidden = on;
}

async function loadDogParks() {
  setParkLoading(true);

  const lat = parkState.userLat ?? AUCKLAND_CENTER.lat;
  const lng = parkState.userLng ?? AUCKLAND_CENTER.lng;
  const params = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
    radius: String(parkState.radius),
  });

  if (parkState.query.length >= 2) {
    params.delete('lat');
    params.delete('lng');
    params.set('q', parkState.query);
  }

  try {
    const res = await fetch(`/api/dog-parks?${params}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load');

    parkState.parks = data.parks || [];
    parkState.loaded = true;

    $('#park-stat-count').textContent = parkState.parks.length;
    $('#park-data-source').textContent = data.attribution || data.source;

    renderParkList();
    renderParkMap();
  } catch (err) {
    showToast(err.message || 'Could not load dog parks');
    $('#park-empty').hidden = false;
  } finally {
    setParkLoading(false);
  }
}

function requestParkLocation() {
  if (!navigator.geolocation) {
    showToast('Geolocation not supported');
    return;
  }

  $('#park-location-label').textContent = 'Locating...';
  $('#btn-park-location').disabled = true;

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      parkState.userLat = pos.coords.latitude;
      parkState.userLng = pos.coords.longitude;
      $('#park-location-label').textContent = 'Location on';
      $('#btn-park-location').classList.add('active');
      $('#btn-park-location').disabled = false;
      loadDogParks();
      showToast('Showing off-leash parks near you');
    },
    () => {
      $('#park-location-label').textContent = 'Use my location';
      $('#btn-park-location').disabled = false;
      showToast('Could not get location — showing central Auckland');
      loadDogParks();
    },
    { enableHighAccuracy: false, timeout: 10000 }
  );
}

function openParkDetail(id) {
  const park = parkState.parks.find((p) => p.id === id);
  if (!park) return;

  $('#park-modal-name').textContent = park.name;
  $('#park-modal-suburb').textContent = park.suburb || 'Auckland';
  $('#park-modal-area').textContent = formatArea(park.areaSqM);
  $('#park-modal-distance').textContent =
    park.distanceKm != null ? formatDistance(park.distanceKm) : '—';
  $('#park-btn-directions').href = parkMapsUrl(park);
  $('#park-modal').showModal();
}

function bindParkEvents() {
  let searchTimer;
  $('#park-search-input').addEventListener('input', (e) => {
    parkState.query = e.target.value.trim();
    $('#park-search-clear').hidden = !parkState.query;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      if (parkState.query.length >= 2 || parkState.query.length === 0) {
        loadDogParks();
      } else {
        renderParkList();
        renderParkMap();
      }
    }, 350);
  });

  $('#park-search-clear').addEventListener('click', () => {
    $('#park-search-input').value = '';
    parkState.query = '';
    $('#park-search-clear').hidden = true;
    loadDogParks();
  });

  $('#park-filter-radius').addEventListener('change', (e) => {
    parkState.radius = parseInt(e.target.value, 10);
    loadDogParks();
  });

  $('#btn-park-location').addEventListener('click', requestParkLocation);
  $('#park-modal-close').addEventListener('click', () => $('#park-modal').close());
  $('#park-modal').addEventListener('click', (e) => {
    if (e.target === $('#park-modal')) $('#park-modal').close();
  });

  $('#park-list').addEventListener('dblclick', (e) => {
    const item = e.target.closest('.park-item');
    if (item) openParkDetail(item.dataset.id);
  });
}

function onDogParksViewShown() {
  initParkMap();
  if (!parkState.loaded) {
    loadDogParks();
  } else {
    setTimeout(() => parkState.map?.invalidateSize(), 150);
  }
}

function initDogParks() {
  bindParkEvents();
}