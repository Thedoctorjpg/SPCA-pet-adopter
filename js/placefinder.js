const PLACE_CENTER = { lat: -36.8485, lng: 174.7633 };

function createPlaceFinder(config) {
  const state = {
    places: [],
    query: '',
    region: '',
    org: '',
    radius: config.defaultRadius || 50000,
    userLat: null,
    userLng: null,
    loading: false,
    loaded: false,
    map: null,
    markers: [],
    userMarker: null,
    highlightId: null,
  };

  function mapsUrl(place) {
    const q = place.address
      ? `${place.name}, ${place.address}`
      : `${place.lat},${place.lng}`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
  }

  function filterPlaces() {
    return state.places.filter((p) => {
      if (state.region && p.region !== state.region) return false;
      if (state.org && p.org !== state.org) return false;
      if (state.query) {
        const q = state.query.toLowerCase();
        const hay = [
          p.name,
          p.org,
          p.suburb,
          p.address,
          p.region,
          p.note,
          ...(p.services || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderList() {
    const list = $(config.listId);
    const places = filterPlaces();
    list.innerHTML = '';

    places.forEach((place) => {
      const item = document.createElement('button');
      item.className = `${config.itemClass} ${state.highlightId === place.id ? 'active' : ''}`;
      item.dataset.id = place.id;
      item.innerHTML = `
        <div class="place-item-header">
          <span class="place-org-badge ${config.badgeClass}">${config.emoji} ${place.org}</span>
          ${place.distanceKm != null ? `<span class="park-distance">${formatDistance(place.distanceKm)}</span>` : ''}
        </div>
        <h3>${place.name}</h3>
        <p class="place-suburb">${place.suburb}${place.region ? ` · ${capitalize(place.region)}` : ''}</p>
        ${place.services?.length ? `<div class="place-services">${place.services.slice(0, 3).map((s) => `<span>${s}</span>`).join('')}</div>` : ''}
      `;
      item.addEventListener('click', () => highlight(place.id, true));
      item.addEventListener('dblclick', () => openModal(place.id));
      list.appendChild(item);
    });

    $(config.countId).textContent =
      places.length === 1
        ? `1 ${config.singular}`
        : `${places.length} ${config.plural}`;

    $(config.emptyId).hidden = places.length > 0 || state.loading;
    list.hidden = places.length === 0 && !state.loading;
  }

  function highlight(id, panMap) {
    state.highlightId = id;
    renderList();

    state.markers.forEach(({ id: mid, marker }) => {
      const el = marker.getElement();
      if (el) el.classList.toggle(config.markerActiveClass, mid === id);
    });

    if (panMap && state.map) {
      const place = state.places.find((p) => p.id === id);
      if (place) state.map.setView([place.lat, place.lng], 14, { animate: true });
    }

    const item = document.querySelector(`${config.listId} [data-id="${CSS.escape(id)}"]`);
    if (item) item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function initMap() {
    if (state.map) return;
    state.map = L.map(config.mapId, { scrollWheelZoom: true }).setView(
      [PLACE_CENTER.lat, PLACE_CENTER.lng],
      6
    );
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(state.map);
  }

  function clearMarkers() {
    state.markers.forEach(({ marker }) => marker.remove());
    state.markers = [];
    if (state.userMarker) {
      state.userMarker.remove();
      state.userMarker = null;
    }
  }

  function renderMap() {
    initMap();
    clearMarkers();

    const places = filterPlaces();

    if (state.userLat != null) {
      state.userMarker = L.circleMarker([state.userLat, state.userLng], {
        radius: 8,
        color: '#2d6a4f',
        fillColor: '#52b788',
        fillOpacity: 0.9,
        weight: 2,
      })
        .addTo(state.map)
        .bindPopup('You are here');
    }

    places.forEach((place) => {
      const marker = L.circleMarker([place.lat, place.lng], {
        radius: 7,
        color: config.markerColor,
        fillColor: config.markerFill,
        fillOpacity: 0.9,
        weight: 2,
      })
        .addTo(state.map)
        .bindPopup(`<strong>${place.name}</strong><br>${place.org}`);

      marker.on('click', () => highlight(place.id, false));
      state.markers.push({ id: place.id, marker });
    });

    if (places.length) {
      const bounds = L.latLngBounds(places.map((p) => [p.lat, p.lng]));
      if (state.userLat != null) bounds.extend([state.userLat, state.userLng]);
      state.map.fitBounds(bounds.pad(0.12));
    }

    setTimeout(() => state.map?.invalidateSize(), 100);
  }

  function setLoading(on) {
    state.loading = on;
    $(config.loadingId).hidden = !on;
    $(config.listId).hidden = on;
  }

  async function load() {
    setLoading(true);

    const lat = state.userLat ?? PLACE_CENTER.lat;
    const lng = state.userLng ?? PLACE_CENTER.lng;
    const params = new URLSearchParams({
      lat: String(lat),
      lng: String(lng),
      radius: String(state.radius),
    });

    try {
      const res = await fetch(`${config.apiUrl}?${params}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load');

      state.places = data.places || [];
      state.loaded = true;

      $(config.statId).textContent = state.places.length;
      if (config.sourceId) {
        $(config.sourceId).textContent = data.attribution || data.source;
      }

      populateOrgFilter(data.places || []);
      renderList();
      renderMap();
    } catch (err) {
      showToast(err.message || `Could not load ${config.plural}`);
      $(config.emptyId).hidden = false;
    } finally {
      setLoading(false);
    }
  }

  function populateOrgFilter(places) {
    const select = $(config.orgFilterId);
    if (!select || select.dataset.populated) return;

    const orgs = [...new Set(places.map((p) => p.org).filter(Boolean))].sort();
    orgs.forEach((org) => {
      const opt = document.createElement('option');
      opt.value = org;
      opt.textContent = org;
      select.appendChild(opt);
    });
    select.dataset.populated = '1';
  }

  function requestLocation() {
    if (!navigator.geolocation) {
      showToast('Geolocation not supported');
      return;
    }

    $(config.locationLabelId).textContent = 'Locating...';
    $(config.locationBtnId).disabled = true;

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        state.userLat = pos.coords.latitude;
        state.userLng = pos.coords.longitude;
        $(config.locationLabelId).textContent = 'Location on';
        $(config.locationBtnId).classList.add('active');
        $(config.locationBtnId).disabled = false;
        load();
        showToast(config.locationToast);
      },
      () => {
        $(config.locationLabelId).textContent = 'Use my location';
        $(config.locationBtnId).disabled = false;
        load();
        showToast('Could not get location — showing all NZ');
      },
      { enableHighAccuracy: false, timeout: 10000 }
    );
  }

  function openModal(id) {
    const place = state.places.find((p) => p.id === id);
    if (!place) return;

    $(config.modalNameId).textContent = place.name;
    $(config.modalOrgId).textContent = `${config.emoji} ${place.org}`;
    $(config.modalSuburbId).textContent = `${place.suburb}${place.region ? ` · ${capitalize(place.region)}` : ''}`;
    $(config.modalAddressId).textContent = place.address || 'Contact for address';
    $(config.modalDistanceId).textContent =
      place.distanceKm != null ? formatDistance(place.distanceKm) : '—';
    $(config.modalHoursId).textContent = place.hours || 'Contact for hours';
    $(config.modalNoteId).textContent = place.note || '';

    const servicesEl = $(config.modalServicesId);
    if (servicesEl) {
      servicesEl.innerHTML = (place.services || [])
        .map((s) => `<span class="tag">${s}</span>`)
        .join('');
    }

    const phoneWrap = $(config.modalPhoneWrapId);
    const phoneEl = $(config.modalPhoneId);
    if (place.phone) {
      phoneEl.textContent = place.phone;
      phoneEl.href = `tel:${place.phone.replace(/\s/g, '')}`;
      phoneWrap.hidden = false;
    } else {
      phoneWrap.hidden = true;
    }

    const webBtn = $(config.modalWebId);
    if (place.website) {
      webBtn.href = place.website.startsWith('http') ? place.website : `https://${place.website}`;
      webBtn.hidden = false;
    } else {
      webBtn.hidden = true;
    }

    $(config.modalDirectionsId).href = mapsUrl(place);
    $(config.modalId).showModal();
  }

  function bindEvents() {
    $(config.searchId).addEventListener('input', (e) => {
      state.query = e.target.value.trim();
      $(config.searchClearId).hidden = !state.query;
      renderList();
      renderMap();
    });

    $(config.searchClearId).addEventListener('click', () => {
      $(config.searchId).value = '';
      state.query = '';
      $(config.searchClearId).hidden = true;
      renderList();
      renderMap();
    });

    if (config.regionFilterId) {
      $(config.regionFilterId).addEventListener('change', (e) => {
        state.region = e.target.value;
        renderList();
        renderMap();
      });
    }

    if (config.orgFilterId) {
      $(config.orgFilterId).addEventListener('change', (e) => {
        state.org = e.target.value;
        renderList();
        renderMap();
      });
    }

    if (config.radiusFilterId) {
      $(config.radiusFilterId).addEventListener('change', (e) => {
        state.radius = parseInt(e.target.value, 10);
        load();
      });
    }

    $(config.locationBtnId).addEventListener('click', requestLocation);
    $(config.modalCloseId).addEventListener('click', () => $(config.modalId).close());
    $(config.modalId).addEventListener('click', (e) => {
      if (e.target === $(config.modalId)) $(config.modalId).close();
    });
  }

  function onViewShown() {
    initMap();
    if (!state.loaded) load();
    else setTimeout(() => state.map?.invalidateSize(), 150);
  }

  bindEvents();

  return { onViewShown, load, state };
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}