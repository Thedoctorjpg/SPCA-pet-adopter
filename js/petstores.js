const STORE_CENTER = { lat: -36.8485, lng: 174.7633 };

const storeState = {
  stores: [],
  query: '',
  typeFilter: '',
  chainFilter: '',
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

function storeMapsUrl(store) {
  const q = store.address
    ? `${store.name}, ${store.address}`
    : `${store.lat},${store.lng}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

function filterLocalStores() {
  return storeState.stores.filter((s) => {
    if (storeState.typeFilter && s.type !== storeState.typeFilter) return false;
    if (storeState.chainFilter && s.chain !== storeState.chainFilter) return false;
    if (storeState.query) {
      const q = storeState.query.toLowerCase();
      const hay = [s.name, s.brand, s.address, s.typeLabel, s.chain]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderStoreList() {
  const list = $('#store-list');
  const stores = filterLocalStores();
  list.innerHTML = '';

  stores.forEach((store) => {
    const item = document.createElement('button');
    item.className = 'store-item' + (storeState.highlightId === store.id ? ' active' : '');
    item.dataset.id = store.id;
    item.innerHTML = `
      <div class="store-item-header">
        <span class="store-chain-badge">${store.chainEmoji} ${store.chain || store.typeLabel}</span>
        ${store.distanceKm != null ? `<span class="park-distance">${formatDistance(store.distanceKm)}</span>` : ''}
      </div>
      <h3>${store.name}</h3>
      ${store.address ? `<p class="store-address">${store.address}</p>` : ''}
      ${store.hours ? `<p class="store-hours">🕐 ${store.hours}</p>` : ''}
    `;
    item.addEventListener('click', () => highlightStore(store.id, true));
    item.addEventListener('dblclick', () => openStoreModal(store.id));
    list.appendChild(item);
  });

  $('#store-results-count').textContent =
    stores.length === 1 ? '1 pet store' : `${stores.length} pet stores`;

  $('#store-empty').hidden = stores.length > 0 || storeState.loading;
  list.hidden = stores.length === 0 && !storeState.loading;
}

function highlightStore(id, panMap) {
  storeState.highlightId = id;
  renderStoreList();

  storeState.markers.forEach(({ id: mid, marker }) => {
    const el = marker.getElement();
    if (el) el.classList.toggle('store-marker-active', mid === id);
  });

  if (panMap && storeState.map) {
    const store = storeState.stores.find((s) => s.id === id);
    if (store) storeState.map.setView([store.lat, store.lng], 16, { animate: true });
  }

  const item = $(`.store-item[data-id="${CSS.escape(id)}"]`);
  if (item) item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function initStoreMap() {
  if (storeState.map) return;

  storeState.map = L.map('store-map', { scrollWheelZoom: true }).setView(
    [STORE_CENTER.lat, STORE_CENTER.lng],
    12
  );

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  }).addTo(storeState.map);
}

function clearStoreMarkers() {
  storeState.markers.forEach(({ marker }) => marker.remove());
  storeState.markers = [];
  if (storeState.userMarker) {
    storeState.userMarker.remove();
    storeState.userMarker = null;
  }
}

function renderStoreMap() {
  initStoreMap();
  clearStoreMarkers();

  const stores = filterLocalStores();

  if (storeState.userLat != null) {
    storeState.userMarker = L.circleMarker([storeState.userLat, storeState.userLng], {
      radius: 8,
      color: '#2d6a4f',
      fillColor: '#52b788',
      fillOpacity: 0.9,
      weight: 2,
    })
      .addTo(storeState.map)
      .bindPopup('You are here');
  }

  stores.forEach((store) => {
    const marker = L.circleMarker([store.lat, store.lng], {
      radius: 7,
      color: '#e76f51',
      fillColor: '#f4a261',
      fillOpacity: 0.9,
      weight: 2,
    })
      .addTo(storeState.map)
      .bindPopup(`<strong>${store.name}</strong><br>${store.typeLabel}`);

    marker.on('click', () => highlightStore(store.id, false));
    storeState.markers.push({ id: store.id, marker });
  });

  if (stores.length) {
    const bounds = L.latLngBounds(stores.map((s) => [s.lat, s.lng]));
    if (storeState.userLat != null) {
      bounds.extend([storeState.userLat, storeState.userLng]);
    }
    storeState.map.fitBounds(bounds.pad(0.12));
  }

  setTimeout(() => storeState.map?.invalidateSize(), 100);
}

function setStoreLoading(on) {
  storeState.loading = on;
  $('#store-loading').hidden = !on;
  $('#store-list').hidden = on;
}

async function loadPetStores() {
  setStoreLoading(true);

  const lat = storeState.userLat ?? STORE_CENTER.lat;
  const lng = storeState.userLng ?? STORE_CENTER.lng;
  const params = new URLSearchParams({
    lat: String(lat),
    lng: String(lng),
    radius: String(storeState.radius),
  });

  try {
    const res = await fetch(`/api/pet-stores?${params}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load');

    storeState.stores = data.stores || [];
    storeState.loaded = true;

    $('#store-stat-count').textContent = storeState.stores.length;
    $('#store-data-source').textContent = data.attribution || data.source;

    populateChainChips();
    renderStoreList();
    renderStoreMap();
  } catch (err) {
    showToast(err.message || 'Could not load pet stores');
    $('#store-empty').hidden = false;
  } finally {
    setStoreLoading(false);
  }
}

function populateChainChips() {
  const chains = [...new Set(storeState.stores.map((s) => s.chain).filter(Boolean))].sort();
  const wrap = $('#store-chain-chips');
  wrap.innerHTML = '';

  const allChip = document.createElement('button');
  allChip.className = 'chip' + (!storeState.chainFilter ? ' active' : '');
  allChip.textContent = 'All chains';
  allChip.setAttribute('aria-pressed', String(!storeState.chainFilter));
  allChip.addEventListener('click', () => {
    storeState.chainFilter = '';
    $$('#store-chain-chips .chip').forEach((c) => {
      c.classList.remove('active');
      c.setAttribute('aria-pressed', 'false');
    });
    allChip.classList.add('active');
    allChip.setAttribute('aria-pressed', 'true');
    renderStoreList();
    renderStoreMap();
  });
  wrap.appendChild(allChip);

  chains.forEach((chain) => {
    const chip = document.createElement('button');
    chip.className = 'chip' + (storeState.chainFilter === chain ? ' active' : '');
    chip.textContent = chain;
    chip.setAttribute('aria-pressed', String(storeState.chainFilter === chain));
    chip.addEventListener('click', () => {
      storeState.chainFilter = storeState.chainFilter === chain ? '' : chain;
      $$('#store-chain-chips .chip').forEach((c) => {
        const on = c === chip && storeState.chainFilter;
        c.classList.toggle('active', on || (c === allChip && !storeState.chainFilter));
        c.setAttribute('aria-pressed', String(on || (c === allChip && !storeState.chainFilter)));
      });
      renderStoreList();
      renderStoreMap();
    });
    wrap.appendChild(chip);
  });
}

function requestStoreLocation() {
  if (!navigator.geolocation) {
    showToast('Geolocation not supported');
    return;
  }

  $('#store-location-label').textContent = 'Locating...';
  $('#btn-store-location').disabled = true;

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      storeState.userLat = pos.coords.latitude;
      storeState.userLng = pos.coords.longitude;
      $('#store-location-label').textContent = 'Location on';
      $('#btn-store-location').classList.add('active');
      $('#btn-store-location').disabled = false;
      loadPetStores();
      showToast('Showing pet stores near you');
    },
    () => {
      $('#store-location-label').textContent = 'Use my location';
      $('#btn-store-location').disabled = false;
      loadPetStores();
      showToast('Could not get location — showing central Auckland');
    },
    { enableHighAccuracy: false, timeout: 10000 }
  );
}

function openStoreModal(id) {
  const store = storeState.stores.find((s) => s.id === id);
  if (!store) return;

  $('#store-modal-name').textContent = store.name;
  $('#store-modal-type').textContent = `${store.chainEmoji} ${store.chain || store.typeLabel}`;
  $('#store-modal-address').textContent = store.address || 'Address not listed';
  $('#store-modal-distance').textContent =
    store.distanceKm != null ? formatDistance(store.distanceKm) : '—';
  $('#store-modal-hours').textContent = store.hours || 'Hours not listed';

  const phoneEl = $('#store-modal-phone');
  if (store.phone) {
    phoneEl.textContent = store.phone;
    phoneEl.href = `tel:${store.phone.replace(/\s/g, '')}`;
    phoneEl.parentElement.parentElement.hidden = false;
  } else {
    phoneEl.parentElement.parentElement.hidden = true;
  }

  const webEl = $('#store-modal-website');
  if (store.website) {
    webEl.href = store.website.startsWith('http') ? store.website : `https://${store.website}`;
    webEl.hidden = false;
  } else {
    webEl.hidden = true;
  }

  $('#store-btn-directions').href = storeMapsUrl(store);
  $('#store-modal').showModal();
}

function bindStoreEvents() {
  $('#store-search-input').addEventListener('input', (e) => {
    storeState.query = e.target.value.trim();
    $('#store-search-clear').hidden = !storeState.query;
    renderStoreList();
    renderStoreMap();
  });

  $('#store-search-clear').addEventListener('click', () => {
    $('#store-search-input').value = '';
    storeState.query = '';
    $('#store-search-clear').hidden = true;
    renderStoreList();
    renderStoreMap();
  });

  $('#store-filter-radius').addEventListener('change', (e) => {
    storeState.radius = parseInt(e.target.value, 10);
    loadPetStores();
  });

  $('#store-filter-type').addEventListener('change', (e) => {
    storeState.typeFilter = e.target.value;
    renderStoreList();
    renderStoreMap();
  });

  $('#btn-store-location').addEventListener('click', requestStoreLocation);
  $('#store-modal-close').addEventListener('click', () => $('#store-modal').close());
  $('#store-modal').addEventListener('click', (e) => {
    if (e.target === $('#store-modal')) $('#store-modal').close();
  });
}

function onPetStoresViewShown() {
  initStoreMap();
  if (!storeState.loaded) {
    loadPetStores();
  } else {
    setTimeout(() => storeState.map?.invalidateSize(), 150);
  }
}

function initPetStores() {
  bindStoreEvents();
}