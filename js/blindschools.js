let blindSchoolFinder;

function initBlindSchools() {
  blindSchoolFinder = createPlaceFinder({
    apiUrl: '/api/blind-schools',
    mapId: 'blind-map',
    listId: '#blind-list',
    itemClass: 'place-item blind-item',
    badgeClass: 'blind-badge',
    emoji: '🦮',
    singular: 'school / service',
    plural: 'schools & services',
    markerColor: '#5c4d9a',
    markerFill: '#9b8ec4',
    markerActiveClass: 'blind-marker-active',
    defaultRadius: 1500000,
    countId: '#blind-results-count',
    statId: '#blind-stat-count',
    sourceId: '#blind-data-source',
    emptyId: '#blind-empty',
    loadingId: '#blind-loading',
    searchId: '#blind-search-input',
    searchClearId: '#blind-search-clear',
    regionFilterId: '#blind-filter-region',
    orgFilterId: '#blind-filter-org',
    radiusFilterId: null,
    locationBtnId: '#btn-blind-location',
    locationLabelId: '#blind-location-label',
    locationToast: 'Sorting blind & low vision services by distance',
    modalId: '#blind-modal',
    modalCloseId: '#blind-modal-close',
    modalNameId: '#blind-modal-name',
    modalOrgId: '#blind-modal-org',
    modalSuburbId: '#blind-modal-suburb',
    modalAddressId: '#blind-modal-address',
    modalDistanceId: '#blind-modal-distance',
    modalHoursId: '#blind-modal-hours',
    modalNoteId: '#blind-modal-note',
    modalServicesId: '#blind-modal-services',
    modalPhoneWrapId: '#blind-phone-wrap',
    modalPhoneId: '#blind-modal-phone',
    modalWebId: '#blind-modal-website',
    modalDirectionsId: '#blind-btn-directions',
  });

  const regionSelect = $('#blind-filter-region');
  ['auckland', 'wellington', 'christchurch', 'hamilton', 'dunedin'].forEach((r) => {
    const opt = document.createElement('option');
    opt.value = r;
    opt.textContent = capitalize(r);
    regionSelect.appendChild(opt);
  });
}

function onBlindSchoolsViewShown() {
  blindSchoolFinder?.onViewShown();
}