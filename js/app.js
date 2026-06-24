const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const FAV_KEY = 'spca-saved-pets';

const opState = {
  query: '',
  region: '',
  org: '',
  sort: 'name',
  categories: new Set(),
  userLat: null,
  userLng: null,
  locating: false,
};

const state = {
  query: '',
  species: '',
  centre: '',
  size: '',
  gender: '',
  sort: 'newest',
  chips: {
    goodWithKids: false,
    goodWithDogs: false,
    goodWithCats: false,
    indoorOnly: false,
  },
  favorites: loadFavorites(),
};

function loadFavorites() {
  try {
    return new Set(JSON.parse(localStorage.getItem(FAV_KEY) || '[]'));
  } catch {
    return new Set();
  }
}

function saveFavorites() {
  localStorage.setItem(FAV_KEY, JSON.stringify([...state.favorites]));
  updateFavBadge();
}

function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-NZ', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatFee(fee) {
  return fee === 0 ? 'Free' : `$${fee}`;
}

function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function filterPets() {
  let results = PETS.filter((pet) => {
    if (state.species && pet.species !== state.species) return false;
    if (state.centre && pet.centre !== state.centre) return false;
    if (state.size && pet.size !== state.size) return false;
    if (state.gender && pet.gender !== state.gender) return false;

    for (const [key, active] of Object.entries(state.chips)) {
      if (active && !pet[key]) return false;
    }

    if (state.query) {
      const q = state.query.toLowerCase();
      const haystack = [
        pet.name,
        pet.breed,
        pet.colour,
        pet.bio,
        ...pet.traits,
        SPECIES[pet.species]?.label,
        CENTRES[pet.centre]?.label,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });

  results = sortPets(results);
  return results;
}

function sortPets(pets) {
  const copy = [...pets];
  switch (state.sort) {
    case 'name':
      return copy.sort((a, b) => a.name.localeCompare(b.name));
    case 'fee-low':
      return copy.sort((a, b) => a.fee - b.fee);
    case 'fee-high':
      return copy.sort((a, b) => b.fee - a.fee);
    case 'age-young':
      return copy.sort((a, b) => a.ageMonths - b.ageMonths);
    case 'newest':
    default:
      return copy.sort((a, b) => new Date(b.listed) - new Date(a.listed));
  }
}

function hasActiveFilters() {
  return (
    state.query ||
    state.species ||
    state.centre ||
    state.size ||
    state.gender ||
    Object.values(state.chips).some(Boolean)
  );
}

function renderStats() {
  $('#stat-total').textContent = PETS.length;
  $('#stat-dogs').textContent = PETS.filter((p) => p.species === 'dog').length;
  $('#stat-cats').textContent = PETS.filter((p) => p.species === 'cat').length;
  $('#stat-other').textContent = PETS.filter(
    (p) => !['dog', 'cat'].includes(p.species)
  ).length;
}

function renderPetCard(pet) {
  const species = SPECIES[pet.species];
  const centre = CENTRES[pet.centre];
  const isFav = state.favorites.has(pet.id);

  const compat = [];
  if (pet.goodWithKids) compat.push('Kids');
  if (pet.goodWithDogs) compat.push('Dogs');
  if (pet.goodWithCats) compat.push('Cats');

  const card = document.createElement('article');
  card.className = 'pet-card';
  card.dataset.id = pet.id;
  card.innerHTML = `
    <div class="card-image-wrap">
      <img src="${pet.image}" alt="${pet.name}, ${pet.breed}" loading="lazy">
      <span class="card-species">${species.emoji} ${species.label}</span>
      <button class="card-fav ${isFav ? 'active' : ''}" data-id="${pet.id}" aria-label="${isFav ? 'Remove from saved' : 'Save pet'}">
        <span>${isFav ? '♥' : '♡'}</span>
      </button>
    </div>
    <div class="card-body">
      <div class="card-top">
        <h3>${pet.name}</h3>
        <span class="card-fee">${formatFee(pet.fee)}</span>
      </div>
      <p class="card-breed">${pet.breed}</p>
      <div class="card-meta">
        <span>${pet.age}</span>
        <span>${capitalize(pet.size)}</span>
        <span>${capitalize(pet.gender)}</span>
      </div>
      ${compat.length ? `<div class="card-compat">${compat.map((c) => `<span>${c}</span>`).join('')}</div>` : ''}
      <p class="card-centre">📍 ${centre.label}</p>
    </div>
  `;

  card.addEventListener('click', (e) => {
    if (e.target.closest('.card-fav')) return;
    openModal(pet.id);
  });

  card.querySelector('.card-fav').addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFavorite(pet.id);
  });

  return card;
}

function renderGrid() {
  const pets = filterPets();
  const grid = $('#pet-grid');
  grid.innerHTML = '';

  pets.forEach((pet) => grid.appendChild(renderPetCard(pet)));

  $('#results-count').textContent =
    pets.length === 1
      ? 'Showing 1 pet'
      : `Showing ${pets.length} pets`;

  $('#empty-state').hidden = pets.length > 0;
  grid.hidden = pets.length === 0;

  const resetBtn = $('#btn-reset');
  resetBtn.hidden = !hasActiveFilters();
}

function openModal(id) {
  const pet = PETS.find((p) => p.id === id);
  if (!pet) return;

  const species = SPECIES[pet.species];
  const centre = CENTRES[pet.centre];
  const isFav = state.favorites.has(pet.id);

  $('#modal-image').src = pet.image;
  $('#modal-image').alt = `${pet.name}, ${pet.breed}`;
  $('#modal-species').textContent = `${species.emoji} ${species.label}`;
  $('#modal-name').textContent = pet.name;
  $('#modal-breed').textContent = pet.breed;
  $('#modal-fee').textContent = formatFee(pet.fee);
  $('#modal-age').textContent = pet.age;
  $('#modal-size').textContent = capitalize(pet.size);
  $('#modal-gender').textContent = capitalize(pet.gender);
  $('#modal-centre').textContent = `${centre.label}, ${centre.region}`;
  $('#modal-colour').textContent = pet.colour;
  $('#modal-listed').textContent = formatDate(pet.listed);
  $('#modal-bio').textContent = pet.bio;

  $('#modal-traits').innerHTML = pet.traits
    .map((t) => `<span class="tag">${t}</span>`)
    .join('');

  const compatItems = [
    { ok: pet.goodWithKids, label: 'Good with kids' },
    { ok: pet.goodWithDogs, label: 'Good with dogs' },
    { ok: pet.goodWithCats, label: 'Good with cats' },
    { ok: pet.indoorOnly, label: 'Indoor only' },
  ];

  $('#modal-compat').innerHTML = compatItems
    .map(
      (c) =>
        `<span class="compat ${c.ok ? 'yes' : 'no'}">${c.ok ? '✓' : '✗'} ${c.label}</span>`
    )
    .join('');

  const healthItems = [
    { ok: pet.desexed, label: 'Desexed' },
    { ok: pet.vaccinated, label: 'Vaccinated' },
    { ok: pet.microchipped, label: 'Microchipped' },
  ];

  $('#modal-health').innerHTML = healthItems
    .map(
      (h) =>
        `<span class="health ${h.ok ? 'yes' : 'no'}">${h.ok ? '✓' : '—'} ${h.label}</span>`
    )
    .join('');

  const favBtn = $('#modal-fav');
  favBtn.classList.toggle('active', isFav);
  favBtn.querySelector('.fav-icon').textContent = isFav ? '♥' : '♡';
  favBtn.dataset.id = pet.id;

  const modal = $('#pet-modal');
  modal.dataset.petId = pet.id;
  modal.showModal();
}

function closeModal() {
  $('#pet-modal').close();
}

function toggleFavorite(id) {
  if (state.favorites.has(id)) {
    state.favorites.delete(id);
    showToast('Removed from saved pets');
  } else {
    state.favorites.add(id);
    showToast('Saved to your list ♥');
  }
  saveFavorites();
  renderGrid();
  renderFavDrawer();

  const modal = $('#pet-modal');
  if (modal.open && modal.dataset.petId === id) {
    const isFav = state.favorites.has(id);
    $('#modal-fav').classList.toggle('active', isFav);
    $('#modal-fav .fav-icon').textContent = isFav ? '♥' : '♡';
  }
}

function updateFavBadge() {
  const badge = $('#fav-count');
  const count = state.favorites.size;
  badge.textContent = count;
  badge.hidden = count === 0;
}

function renderFavDrawer() {
  const list = $('#fav-list');
  const empty = $('#fav-empty');
  const saved = PETS.filter((p) => state.favorites.has(p.id));

  list.innerHTML = '';
  empty.hidden = saved.length > 0;

  saved.forEach((pet) => {
    const item = document.createElement('button');
    item.className = 'fav-item';
    item.innerHTML = `
      <img src="${pet.image}" alt="">
      <div>
        <strong>${pet.name}</strong>
        <span>${pet.breed} · ${formatFee(pet.fee)}</span>
      </div>
      <span class="fav-remove" data-id="${pet.id}" aria-label="Remove">×</span>
    `;
    item.addEventListener('click', (e) => {
      if (e.target.closest('.fav-remove')) {
        e.stopPropagation();
        toggleFavorite(pet.id);
        return;
      }
      $('#fav-drawer').close();
      openModal(pet.id);
    });
    list.appendChild(item);
  });
}

function showToast(msg) {
  const toast = $('#toast');
  toast.textContent = msg;
  toast.hidden = false;
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toast.hidden = true;
  }, 2800);
}

function resetFilters() {
  state.query = '';
  state.species = '';
  state.centre = '';
  state.size = '';
  state.gender = '';
  state.sort = 'newest';
  Object.keys(state.chips).forEach((k) => {
    state.chips[k] = false;
  });

  $('#search-input').value = '';
  $('#filter-species').value = '';
  $('#filter-centre').value = '';
  $('#filter-size').value = '';
  $('#filter-gender').value = '';
  $('#filter-sort').value = 'newest';
  $('#search-clear').hidden = true;

  $$('.chip').forEach((chip) => {
    chip.classList.remove('active');
    chip.setAttribute('aria-pressed', 'false');
  });

  renderGrid();
}

function populateFilters() {
  const speciesSelect = $('#filter-species');
  Object.entries(SPECIES).forEach(([key, val]) => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = `${val.emoji} ${val.label}`;
    speciesSelect.appendChild(opt);
  });

  const centreSelect = $('#filter-centre');
  Object.entries(CENTRES).forEach(([key, val]) => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = val.label;
    centreSelect.appendChild(opt);
  });
}

function bindEvents() {
  const searchInput = $('#search-input');
  searchInput.addEventListener('input', () => {
    state.query = searchInput.value.trim();
    $('#search-clear').hidden = !state.query;
    renderGrid();
  });

  $('#search-clear').addEventListener('click', () => {
    searchInput.value = '';
    state.query = '';
    $('#search-clear').hidden = true;
    searchInput.focus();
    renderGrid();
  });

  $('#filter-species').addEventListener('change', (e) => {
    state.species = e.target.value;
    renderGrid();
  });

  $('#filter-centre').addEventListener('change', (e) => {
    state.centre = e.target.value;
    renderGrid();
  });

  $('#filter-size').addEventListener('change', (e) => {
    state.size = e.target.value;
    renderGrid();
  });

  $('#filter-gender').addEventListener('change', (e) => {
    state.gender = e.target.value;
    renderGrid();
  });

  $('#filter-sort').addEventListener('change', (e) => {
    state.sort = e.target.value;
    renderGrid();
  });

  $$('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const key = chip.dataset.filter;
      state.chips[key] = !state.chips[key];
      chip.classList.toggle('active', state.chips[key]);
      chip.setAttribute('aria-pressed', String(state.chips[key]));
      renderGrid();
    });
  });

  $('#btn-reset').addEventListener('click', resetFilters);
  $('#btn-empty-reset').addEventListener('click', resetFilters);

  $('#modal-close').addEventListener('click', closeModal);
  $('#pet-modal').addEventListener('click', (e) => {
    if (e.target === $('#pet-modal')) closeModal();
  });

  $('#modal-fav').addEventListener('click', () => {
    const id = $('#modal-fav').dataset.id;
    if (id) toggleFavorite(id);
  });

  $('#btn-enquire').addEventListener('click', () => {
    const pet = PETS.find((p) => p.id === $('#pet-modal').dataset.petId);
    if (pet) {
      showToast(`Enquiry sent for ${pet.name}! (Demo — visit spca.nz to adopt for real)`);
    }
  });

  $('#btn-share').addEventListener('click', async () => {
    const pet = PETS.find((p) => p.id === $('#pet-modal').dataset.petId);
    if (!pet) return;
    const text = `Meet ${pet.name}, a ${pet.breed} available for adoption at SPCA ${CENTRES[pet.centre].label}! ${formatFee(pet.fee)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${pet.name} — SPCA Pet Search`, text });
      } else {
        await navigator.clipboard.writeText(text);
        showToast('Listing copied to clipboard');
      }
    } catch {
      /* user cancelled share */
    }
  });

  $('#btn-favorites').addEventListener('click', () => {
    renderFavDrawer();
    $('#fav-drawer').showModal();
  });

  $('#fav-close').addEventListener('click', () => $('#fav-drawer').close());
  $('#fav-drawer').addEventListener('click', (e) => {
    if (e.target === $('#fav-drawer')) $('#fav-drawer').close();
  });
}

/* ── Op shops ── */

function filterOpShops() {
  let results = OPSHOPS.filter((shop) => {
    if (opState.region && shop.region !== opState.region) return false;
    if (opState.org && shop.org !== opState.org) return false;

    if (opState.categories.size) {
      const hasCat = [...opState.categories].some((c) => shop.categories.includes(c));
      if (!hasCat) return false;
    }

    if (opState.query) {
      const q = opState.query.toLowerCase();
      const haystack = [
        shop.name,
        shop.suburb,
        shop.address,
        shop.note,
        OP_ORGS[shop.org]?.label,
        OP_REGIONS[shop.region]?.label,
        ...shop.categories.map((c) => OP_CATEGORIES[c]),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });

  return sortOpShops(results);
}

function sortOpShops(shops) {
  const copy = shops.map((shop) => {
    let distance = null;
    if (opState.userLat != null && opState.userLng != null) {
      distance = haversineKm(opState.userLat, opState.userLng, shop.lat, shop.lng);
    }
    return { ...shop, distance };
  });

  switch (opState.sort) {
    case 'name':
      return copy.sort((a, b) => a.name.localeCompare(b.name));
    case 'suburb':
      return copy.sort((a, b) => a.suburb.localeCompare(b.suburb));
    case 'nearest':
    default:
      if (opState.userLat != null) {
        return copy.sort((a, b) => {
          if (a.distance == null) return 1;
          if (b.distance == null) return -1;
          return a.distance - b.distance;
        });
      }
      return copy.sort((a, b) => a.suburb.localeCompare(b.suburb));
  }
}

function hasActiveOpFilters() {
  return (
    opState.query ||
    opState.region ||
    opState.org ||
    opState.categories.size > 0
  );
}

function renderOpStats() {
  $('#op-stat-total').textContent = OPSHOPS.length;
  $('#op-stat-spca').textContent = OPSHOPS.filter((s) => s.org === 'spca').length;
  $('#op-stat-regions').textContent = new Set(OPSHOPS.map((s) => s.region)).size;
}

function renderOpShopCard(shop) {
  const org = OP_ORGS[shop.org];
  const region = OP_REGIONS[shop.region];

  const card = document.createElement('article');
  card.className = 'opshop-card';
  card.dataset.id = shop.id;
  card.innerHTML = `
    <div class="opshop-card-header" style="--org-color: ${org.color}">
      <span class="opshop-org-badge">${org.emoji} ${org.label}</span>
      ${shop.distance != null ? `<span class="opshop-distance">${formatDistance(shop.distance)}</span>` : ''}
    </div>
    <div class="opshop-card-body">
      <h3>${shop.name}</h3>
      <p class="opshop-suburb">${shop.suburb}, ${region.label}</p>
      <p class="opshop-hours">🕐 ${shop.hours}</p>
      <div class="opshop-cats">
        ${shop.categories.slice(0, 3).map((c) => `<span>${OP_CATEGORIES[c]}</span>`).join('')}
        ${shop.categories.length > 3 ? `<span>+${shop.categories.length - 3}</span>` : ''}
      </div>
    </div>
  `;

  card.addEventListener('click', () => openOpModal(shop.id));
  return card;
}

function renderOpGrid() {
  const shops = filterOpShops();
  const grid = $('#opshop-grid');
  grid.innerHTML = '';

  shops.forEach((shop) => grid.appendChild(renderOpShopCard(shop)));

  $('#op-results-count').textContent =
    shops.length === 1
      ? 'Showing 1 op shop'
      : `Showing ${shops.length} op shops`;

  $('#op-empty-state').hidden = shops.length > 0;
  grid.hidden = shops.length === 0;
  $('#op-btn-reset').hidden = !hasActiveOpFilters();
}

function openOpModal(id) {
  const shop = OPSHOPS.find((s) => s.id === id);
  if (!shop) return;

  const org = OP_ORGS[shop.org];
  const region = OP_REGIONS[shop.region];
  let distance = null;
  if (opState.userLat != null) {
    distance = haversineKm(opState.userLat, opState.userLng, shop.lat, shop.lng);
  }

  $('#op-modal-org-badge').innerHTML =
    `<span class="opshop-org-badge large" style="--org-color: ${org.color}">${org.emoji} ${org.label}</span>`;
  $('#op-modal-name').textContent = shop.name;
  $('#op-modal-suburb').textContent = `${shop.suburb}, ${region.label}`;
  $('#op-modal-address').textContent = shop.address;
  $('#op-modal-hours').textContent = shop.hours;
  $('#op-modal-phone').textContent = shop.phone;
  $('#op-modal-phone').href = `tel:${shop.phone.replace(/\s/g, '')}`;
  $('#op-modal-note').textContent = shop.note;

  const distEl = $('#op-modal-distance');
  if (distance != null) {
    distEl.textContent = `📍 ${formatDistance(distance)}`;
    distEl.hidden = false;
  } else {
    distEl.hidden = true;
  }

  $('#op-modal-categories').innerHTML = shop.categories
    .map((c) => `<span class="tag">${OP_CATEGORIES[c]}</span>`)
    .join('');

  $('#op-btn-directions').href = mapsUrl(shop);

  const modal = $('#opshop-modal');
  modal.dataset.shopId = shop.id;
  modal.showModal();
}

function closeOpModal() {
  $('#opshop-modal').close();
}

function resetOpFilters() {
  opState.query = '';
  opState.region = '';
  opState.org = '';
  opState.sort = opState.userLat != null ? 'nearest' : 'name';
  opState.categories.clear();

  $('#op-search-input').value = '';
  $('#op-filter-region').value = '';
  $('#op-filter-org').value = '';
  $('#op-filter-sort').value = opState.sort;
  $('#op-search-clear').hidden = true;

  $$('#op-category-chips .chip').forEach((chip) => {
    chip.classList.remove('active');
    chip.setAttribute('aria-pressed', 'false');
  });

  renderOpGrid();
}

function populateOpFilters() {
  const regionSelect = $('#op-filter-region');
  Object.entries(OP_REGIONS).forEach(([key, val]) => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = val.label;
    regionSelect.appendChild(opt);
  });

  const orgSelect = $('#op-filter-org');
  Object.entries(OP_ORGS).forEach(([key, val]) => {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = `${val.emoji} ${val.label}`;
    orgSelect.appendChild(opt);
  });

  const chipsEl = $('#op-category-chips');
  Object.entries(OP_CATEGORIES).forEach(([key, label]) => {
    const chip = document.createElement('button');
    chip.className = 'chip';
    chip.dataset.category = key;
    chip.setAttribute('aria-pressed', 'false');
    chip.textContent = label;
    chip.addEventListener('click', () => {
      if (opState.categories.has(key)) {
        opState.categories.delete(key);
        chip.classList.remove('active');
        chip.setAttribute('aria-pressed', 'false');
      } else {
        opState.categories.add(key);
        chip.classList.add('active');
        chip.setAttribute('aria-pressed', 'true');
      }
      renderOpGrid();
    });
    chipsEl.appendChild(chip);
  });
}

function requestLocation() {
  if (!navigator.geolocation) {
    showToast('Geolocation not supported in this browser');
    return;
  }

  opState.locating = true;
  $('#location-label').textContent = 'Locating...';
  $('#btn-location').disabled = true;

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      opState.userLat = pos.coords.latitude;
      opState.userLng = pos.coords.longitude;
      opState.sort = 'nearest';
      $('#op-filter-sort').value = 'nearest';
      opState.locating = false;
      $('#location-label').textContent = 'Location on';
      $('#btn-location').classList.add('active');
      $('#btn-location').disabled = false;
      showToast('Showing op shops nearest to you');
      renderOpGrid();
    },
    () => {
      opState.locating = false;
      $('#location-label').textContent = 'Use my location';
      $('#btn-location').disabled = false;
      showToast('Could not get your location — check permissions');
    },
    { enableHighAccuracy: false, timeout: 10000 }
  );
}

function switchView(view) {
  const views = ['pets', 'opshops', 'parks', 'stores', 'shelters', 'blind'];
  views.forEach((v) => {
    const active = view === v;
    const el = $(`#view-${v}`);
    el.classList.toggle('active', active);
    el.hidden = !active;
    const tab = $(`#tab-${v}`);
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });

  $('#btn-favorites').hidden = view !== 'pets';

  if (view === 'parks') onDogParksViewShown();
  if (view === 'stores') onPetStoresViewShown();
  if (view === 'shelters') onSheltersViewShown();
  if (view === 'blind') onBlindSchoolsViewShown();
}

function bindOpEvents() {
  const searchInput = $('#op-search-input');
  searchInput.addEventListener('input', () => {
    opState.query = searchInput.value.trim();
    $('#op-search-clear').hidden = !opState.query;
    renderOpGrid();
  });

  $('#op-search-clear').addEventListener('click', () => {
    searchInput.value = '';
    opState.query = '';
    $('#op-search-clear').hidden = true;
    searchInput.focus();
    renderOpGrid();
  });

  $('#op-filter-region').addEventListener('change', (e) => {
    opState.region = e.target.value;
    renderOpGrid();
  });

  $('#op-filter-org').addEventListener('change', (e) => {
    opState.org = e.target.value;
    renderOpGrid();
  });

  $('#op-filter-sort').addEventListener('change', (e) => {
    opState.sort = e.target.value;
    renderOpGrid();
  });

  $('#btn-location').addEventListener('click', requestLocation);
  $('#op-btn-reset').addEventListener('click', resetOpFilters);
  $('#op-btn-empty-reset').addEventListener('click', resetOpFilters);

  $('#tab-pets').addEventListener('click', () => switchView('pets'));
  $('#tab-opshops').addEventListener('click', () => switchView('opshops'));
  $('#tab-parks').addEventListener('click', () => switchView('parks'));
  $('#tab-stores').addEventListener('click', () => switchView('stores'));
  $('#tab-shelters').addEventListener('click', () => switchView('shelters'));
  $('#tab-blind').addEventListener('click', () => switchView('blind'));

  $('#op-modal-close').addEventListener('click', closeOpModal);
  $('#opshop-modal').addEventListener('click', (e) => {
    if (e.target === $('#opshop-modal')) closeOpModal();
  });

  $('#op-btn-call').addEventListener('click', () => {
    const shop = OPSHOPS.find((s) => s.id === $('#opshop-modal').dataset.shopId);
    if (shop) window.location.href = `tel:${shop.phone.replace(/\s/g, '')}`;
  });
}

function init() {
  populateFilters();
  populateOpFilters();
  bindEvents();
  bindOpEvents();
  initDogParks();
  initPetStores();
  initShelters();
  initBlindSchools();
  renderStats();
  renderGrid();
  renderOpStats();
  renderOpGrid();
  updateFavBadge();
}

init();