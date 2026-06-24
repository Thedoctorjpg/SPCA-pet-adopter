let shelterFinder;

function initShelters() {
  shelterFinder = createPlaceFinder({
    apiUrl: '/api/dog-shelters',
    mapId: 'shelter-map',
    listId: '#shelter-list',
    itemClass: 'place-item shelter-item',
    badgeClass: 'shelter-badge',
    emoji: '🏠',
    singular: 'shelter',
    plural: 'shelters',
    markerColor: '#1b4332',
    markerFill: '#40916c',
    markerActiveClass: 'shelter-marker-active',
    defaultRadius: 100000,
    countId: '#shelter-results-count',
    statId: '#shelter-stat-count',
    sourceId: '#shelter-data-source',
    emptyId: '#shelter-empty',
    loadingId: '#shelter-loading',
    searchId: '#shelter-search-input',
    searchClearId: '#shelter-search-clear',
    regionFilterId: '#shelter-filter-region',
    orgFilterId: '#shelter-filter-org',
    radiusFilterId: '#shelter-filter-radius',
    locationBtnId: '#btn-shelter-location',
    locationLabelId: '#shelter-location-label',
    locationToast: 'Showing dog shelters near you',
    modalId: '#shelter-modal',
    modalCloseId: '#shelter-modal-close',
    modalNameId: '#shelter-modal-name',
    modalOrgId: '#shelter-modal-org',
    modalSuburbId: '#shelter-modal-suburb',
    modalAddressId: '#shelter-modal-address',
    modalDistanceId: '#shelter-modal-distance',
    modalHoursId: '#shelter-modal-hours',
    modalNoteId: '#shelter-modal-note',
    modalServicesId: '#shelter-modal-services',
    modalPhoneWrapId: '#shelter-phone-wrap',
    modalPhoneId: '#shelter-modal-phone',
    modalWebId: '#shelter-modal-website',
    modalDirectionsId: '#shelter-btn-directions',
  });

  const regionSelect = $('#shelter-filter-region');
  [
    'auckland', 'wellington', 'christchurch', 'dunedin', 'hamilton',
    'tauranga', 'rotorua', 'napier', 'palmerston',
  ].forEach((r) => {
    const opt = document.createElement('option');
    opt.value = r;
    opt.textContent = capitalize(r);
    regionSelect.appendChild(opt);
  });
}

function onSheltersViewShown() {
  shelterFinder?.onViewShown();
}