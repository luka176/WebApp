(() => {
  "use strict";

  // =========================================================================
  // 1. Top-Level Configuration Constants (Customize Here)
  // =========================================================================
  const DEFAULT_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwXmhJGjgS4cVQ-Kguw5oy9ydrYS5i7VqdJcbySGRWodBMnFNVJYd1io08CtOxN1HnHmA/exec";
  const SURVEYOR_CODE = "VMRDA2026";
  const ADMIN_PIN = "9999";

  const SESSION_KEY = "vmrda_lps_session_v1";
  const SCRIPT_OVERRIDE_KEY = "vmrda_lps_script_url_v1";
  const ADMIN_POLL_MS = 8000;
  const SURVEYOR_SCHEMA_POLL_MS = 30000;

  const SYSTEM_COLUMNS = new Set([
    "Row_ID",
    "Surveyor_Name",
    "Team_ID",
    "Latitude",
    "Longitude",
    "Accuracy_m",
    "Bearing",
    "Timestamp",
    "Drive_Photo_URL",
  ]);

  const DEFAULT_CUSTOM_HEADERS = [
    "LP_No",
    "Survey_No",
    "Village",
    "Land_Category",
    "Remarks",
  ];

  const TEAM_COLORS = {
    "Team A": "#2563eb",
    "Team B": "#059669",
    "Team C": "#7c3aed",
    "Team D": "#ea580c",
    Admin: "#334155",
  };

  // =========================================================================
  // 2. Application State
  // =========================================================================
  const state = {
    session: null, // { role: "surveyor" | "admin", name, team }
    scriptUrl: loadScriptUrl(),
    customHeaders: [...DEFAULT_CUSTOM_HEADERS],
    rows: [],
    selectedRowId: null,
    searchQuery: "",
    adminDroppingPin: false,
    adminAutoSync: true,
    surveyorBasemap: "osm",
    adminBasemap: "osm",
  };

  // Surveyor state
  let surveyorMap = null;
  let surveyorOsm = null;
  let surveyorSat = null;
  let surveyorRefGroup = null;
  let surveyorUserMarker = null;
  let surveyorAccuracyCircle = null;
  let surveyorWatchId = null;
  let surveyorSchemaTimer = null;
  let surveyorManualPinMode = false;
  let surveyorGps = { lat: null, lng: null, accuracy: null };
  let surveyorBearing = null;
  let surveyorPhotoBase64 = "";
  let recentSubmissions = [];

  // Camera & compass
  let cameraStream = null;
  let orientationHandler = null;

  // Admin state
  let adminMap = null;
  let adminOsm = null;
  let adminSat = null;
  let adminRefGroup = null;
  let adminRefLayerCount = 0;
  let adminUserMarker = null;
  let adminAccuracyCircle = null;
  const adminLayersByRowId = new Map();
  let adminPollTimer = null;
  let statusTickTimer = null;
  let lastSyncTime = null;
  let isSyncing = false;
  const pendingPushRowIds = new Set();
  const cellPushTimers = new Map();

  // =========================================================================
  // 3. DOM References
  // =========================================================================
  const loginScreen = document.getElementById("loginScreen");
  const tabSurveyorBtn = document.getElementById("tabSurveyorBtn");
  const tabAdminBtn = document.getElementById("tabAdminBtn");
  const surveyorLoginForm = document.getElementById("surveyorLoginForm");
  const adminLoginForm = document.getElementById("adminLoginForm");
  const surveyorNameInput = document.getElementById("surveyorNameInput");
  const surveyorTeamSelect = document.getElementById("surveyorTeamSelect");
  const surveyorCodeInput = document.getElementById("surveyorCodeInput");
  const surveyorLoginError = document.getElementById("surveyorLoginError");
  const adminPinInput = document.getElementById("adminPinInput");
  const adminLoginError = document.getElementById("adminLoginError");
  const loginServerStatus = document.getElementById("loginServerStatus");
  const loginConfigServerBtn = document.getElementById("loginConfigServerBtn");

  // Surveyor
  const surveyorApp = document.getElementById("surveyorApp");
  const surveyorIdentityText = document.getElementById("surveyorIdentityText");
  const surveyorServerBadge = document.getElementById("surveyorServerBadge");
  const surveyorLogoutBtn = document.getElementById("surveyorLogoutBtn");
  const surveyorLowAccBanner = document.getElementById("surveyorLowAccBanner");
  const surveyorGpsBadge = document.getElementById("surveyorGpsBadge");
  const surveyorCoordsText = document.getElementById("surveyorCoordsText");
  const surveyorLocateBtn = document.getElementById("surveyorLocateBtn");
  const surveyorManualPinBtn = document.getElementById("surveyorManualPinBtn");
  const surveyorRefInput = document.getElementById("surveyorRefInput");
  const surveyorBasemapBtn = document.getElementById("surveyorBasemapBtn");
  const refreshSchemaBtn = document.getElementById("refreshSchemaBtn");
  const surveyorDynamicForm = document.getElementById("surveyorDynamicForm");
  const surveyorOpenCamBtn = document.getElementById("surveyorOpenCamBtn");
  const surveyorFallbackPhotoInput = document.getElementById("surveyorFallbackPhotoInput");
  const surveyorPhotoPreviewWrap = document.getElementById("surveyorPhotoPreviewWrap");
  const surveyorPhotoPreviewImg = document.getElementById("surveyorPhotoPreviewImg");
  const surveyorPhotoMetaText = document.getElementById("surveyorPhotoMetaText");
  const surveyorClearPhotoBtn = document.getElementById("surveyorClearPhotoBtn");
  const submitParcelBtn = document.getElementById("submitParcelBtn");
  const submitSuccessBanner = document.getElementById("submitSuccessBanner");
  const recentSubmissionsList = document.getElementById("recentSubmissionsList");

  // Admin
  const adminApp = document.getElementById("adminApp");
  const adminSyncBadge = document.getElementById("adminSyncBadge");
  const adminAutoSyncToggle = document.getElementById("adminAutoSyncToggle");
  const adminSyncNowBtn = document.getElementById("adminSyncNowBtn");
  const adminServerSettingsBtn = document.getElementById("adminServerSettingsBtn");
  const adminRefLayerInput = document.getElementById("adminRefLayerInput");
  const adminBasemapBtn = document.getElementById("adminBasemapBtn");
  const adminFitBtn = document.getElementById("adminFitBtn");
  const exportZipBtn = document.getElementById("exportZipBtn");
  const exportGeoJsonBtn = document.getElementById("exportGeoJsonBtn");
  const exportCsvBtn = document.getElementById("exportCsvBtn");
  const adminLogoutBtn = document.getElementById("adminLogoutBtn");
  const adminLocateBtn = document.getElementById("adminLocateBtn");
  const adminDropPinBtn = document.getElementById("adminDropPinBtn");
  const adminPickBanner = document.getElementById("adminPickBanner");
  const adminCancelPickBtn = document.getElementById("adminCancelPickBtn");
  const adminMappedCount = document.getElementById("adminMappedCount");
  const adminRefCountWrap = document.getElementById("adminRefCountWrap");
  const adminRefCount = document.getElementById("adminRefCount");
  const adminClearRefBtn = document.getElementById("adminClearRefBtn");
  const teamLegend = document.getElementById("teamLegend");
  const adminAddRowBtn = document.getElementById("adminAddRowBtn");
  const adminAddColBtn = document.getElementById("adminAddColBtn");
  const adminSearchInput = document.getElementById("adminSearchInput");
  const adminTableHead = document.getElementById("adminTableHead");
  const adminTableBody = document.getElementById("adminTableBody");

  // Modals
  const cameraModal = document.getElementById("cameraModal");
  const cameraBackdrop = document.getElementById("cameraBackdrop");
  const closeCameraXBtn = document.getElementById("closeCameraXBtn");
  const closeCameraBtn = document.getElementById("closeCameraBtn");
  const cameraVideo = document.getElementById("cameraVideo");
  const cameraFallbackMsg = document.getElementById("cameraFallbackMsg");
  const camAccuracyBadge = document.getElementById("camAccuracyBadge");
  const camCompassBadge = document.getElementById("camCompassBadge");
  const camCoordsReadout = document.getElementById("camCoordsReadout");
  const captureFrameBtn = document.getElementById("captureFrameBtn");

  const serverModal = document.getElementById("serverModal");
  const serverBackdrop = document.getElementById("serverBackdrop");
  const closeServerModalBtn = document.getElementById("closeServerModalBtn");
  const serverUrlInput = document.getElementById("serverUrlInput");
  const serverTestStatus = document.getElementById("serverTestStatus");
  const saveServerUrlBtn = document.getElementById("saveServerUrlBtn");
  const resetServerUrlBtn = document.getElementById("resetServerUrlBtn");

  const photoModal = document.getElementById("photoModal");
  const photoModalBackdrop = document.getElementById("photoModalBackdrop");
  const closePhotoModalBtn = document.getElementById("closePhotoModalBtn");
  const photoModalImg = document.getElementById("photoModalImg");
  const photoModalTitle = document.getElementById("photoModalTitle");
  const photoModalCaption = document.getElementById("photoModalCaption");

  const toastContainer = document.getElementById("toastContainer");

  // =========================================================================
  // 4. Server URL Management & API Helpers
  // =========================================================================
  function loadScriptUrl() {
    try {
      const override = localStorage.getItem(SCRIPT_OVERRIDE_KEY);
      if (override !== null && override.trim() !== "") return override.trim();
    } catch {
      // Ignore
    }
    return DEFAULT_SCRIPT_URL.trim();
  }

  function isServerConfigured() {
    return Boolean(state.scriptUrl && /^https:\/\/script\.google\.com\//i.test(state.scriptUrl));
  }

  function updateLoginServerPill() {
    loginServerStatus.textContent = isServerConfigured()
      ? "🟢 Server Configured"
      : "⚪ Server Not Configured";
  }

  function openServerModal() {
    serverUrlInput.value = state.scriptUrl || "";
    serverTestStatus.classList.add("hidden");
    serverModal.classList.remove("hidden");
  }

  function closeServerModal() {
    serverModal.classList.add("hidden");
  }

  loginConfigServerBtn.addEventListener("click", openServerModal);
  adminServerSettingsBtn.addEventListener("click", openServerModal);
  closeServerModalBtn.addEventListener("click", closeServerModal);
  serverBackdrop.addEventListener("click", closeServerModal);

  saveServerUrlBtn.addEventListener("click", async () => {
    const url = serverUrlInput.value.trim();
    if (!url || !/^https:\/\/script\.google\.com\//i.test(url)) {
      serverTestStatus.textContent = "Please enter a valid https://script.google.com/.../exec URL.";
      serverTestStatus.className = "cloud-test-result err";
      serverTestStatus.classList.remove("hidden");
      return;
    }

    serverTestStatus.textContent = "Testing connection…";
    serverTestStatus.className = "cloud-test-result";
    serverTestStatus.classList.remove("hidden");

    try {
      const sep = url.includes("?") ? "&" : "?";
      const resp = await fetch(`${url}${sep}action=ping&t=${Date.now()}`);
      const data = await resp.json();
      if (!data.ok) throw new Error(data.error || "Ping failed.");

      state.scriptUrl = url;
      try {
        localStorage.setItem(SCRIPT_OVERRIDE_KEY, url);
      } catch {
        // Ignore
      }
      updateLoginServerPill();

      serverTestStatus.textContent = `✅ ${data.message} (${data.rowCount ?? 0} rows)`;
      serverTestStatus.className = "cloud-test-result ok";
      showToast("Connected to VMRDA Google Apps Script!", "success");

      if (state.session?.role === "surveyor") {
        await fetchSchemaForSurveyor();
      } else if (state.session?.role === "admin") {
        await syncAdminData({ silent: false });
        startAdminPolling();
      }
    } catch (err) {
      serverTestStatus.textContent = `❌ Connection failed: ${err.message}`;
      serverTestStatus.className = "cloud-test-result err";
    }
  });

  resetServerUrlBtn.addEventListener("click", () => {
    try {
      localStorage.removeItem(SCRIPT_OVERRIDE_KEY);
    } catch {
      // Ignore
    }
    state.scriptUrl = DEFAULT_SCRIPT_URL.trim();
    serverUrlInput.value = state.scriptUrl;
    updateLoginServerPill();
    serverTestStatus.textContent = "Reset to DEFAULT_SCRIPT_URL.";
    serverTestStatus.className = "cloud-test-result ok";
    serverTestStatus.classList.remove("hidden");
  });

  async function apiGet(action = "sync") {
    if (!isServerConfigured()) throw new Error("Server URL not configured.");
    const sep = state.scriptUrl.includes("?") ? "&" : "?";
    const resp = await fetch(`${state.scriptUrl}${sep}action=${action}&t=${Date.now()}`);
    const data = await resp.json();
    if (!data.ok) throw new Error(data.error || "Server GET failed.");
    return data;
  }

  async function apiPost(payload) {
    if (!isServerConfigured()) throw new Error("Server URL not configured.");
    const resp = await fetch(state.scriptUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      redirect: "follow",
    });
    const data = await resp.json();
    if (!data.ok) throw new Error(data.error || "Server POST failed.");
    return data;
  }

  // =========================================================================
  // 5. Login Screen & Session Persistence
  // =========================================================================
  tabSurveyorBtn.addEventListener("click", () => {
    tabSurveyorBtn.classList.add("active");
    tabAdminBtn.classList.remove("active");
    surveyorLoginForm.classList.remove("hidden");
    adminLoginForm.classList.add("hidden");
    surveyorLoginError.classList.add("hidden");
  });

  tabAdminBtn.addEventListener("click", () => {
    tabAdminBtn.classList.add("active");
    tabSurveyorBtn.classList.remove("active");
    adminLoginForm.classList.remove("hidden");
    surveyorLoginForm.classList.add("hidden");
    adminLoginError.classList.add("hidden");
  });

  surveyorLoginForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = surveyorNameInput.value.trim();
    const team = surveyorTeamSelect.value;
    const code = surveyorCodeInput.value.trim();

    if (!name) {
      showLoginErr(surveyorLoginError, "Please enter your Surveyor Name.");
      return;
    }
    if (code !== SURVEYOR_CODE) {
      showLoginErr(surveyorLoginError, "Invalid Survey Access Code.");
      return;
    }

    const session = { role: "surveyor", name, team };
    saveSession(session);
    enterRoleView(session);
  });

  adminLoginForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const pin = adminPinInput.value.trim();
    if (pin !== ADMIN_PIN) {
      showLoginErr(adminLoginError, "Invalid Admin PIN.");
      return;
    }

    const session = { role: "admin", name: "Office Monitor", team: "Admin" };
    saveSession(session);
    enterRoleView(session);
  });

  function showLoginErr(el, msg) {
    el.textContent = msg;
    el.classList.remove("hidden");
  }

  function saveSession(session) {
    state.session = session;
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      // Ignore
    }
  }

  function loadSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function logout() {
    state.session = null;
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore
    }

    stopSurveyorGpsWatch();
    stopSurveyorSchemaPolling();
    stopCompassListener();
    closeCameraModal();
    stopAdminPolling();

    if (statusTickTimer) {
      clearInterval(statusTickTimer);
      statusTickTimer = null;
    }

    surveyorApp.classList.add("hidden");
    adminApp.classList.add("hidden");
    loginScreen.classList.remove("hidden");
    surveyorCodeInput.value = "";
    adminPinInput.value = "";
  }

  surveyorLogoutBtn.addEventListener("click", logout);
  adminLogoutBtn.addEventListener("click", logout);

  function enterRoleView(session) {
    state.session = session;
    loginScreen.classList.add("hidden");

    if (session.role === "surveyor") {
      adminApp.classList.add("hidden");
      surveyorApp.classList.remove("hidden");
      initSurveyorView();
    } else {
      surveyorApp.classList.add("hidden");
      adminApp.classList.remove("hidden");
      initAdminView();
    }
  }

  // =========================================================================
  // 6. FIELD SURVEYOR INTERFACE
  // =========================================================================
  function initSurveyorView() {
    surveyorIdentityText.textContent = `${state.session.name} • ${state.session.team}`;
    updateSurveyorServerBadge();

    if (!surveyorMap) {
      surveyorOsm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap",
      });
      surveyorSat = L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        { maxZoom: 19, attribution: "Tiles &copy; Esri" }
      );

      surveyorMap = L.map("surveyorMap", {
        center: [17.6868, 83.2185],
        zoom: 12,
        layers: [surveyorOsm],
      });
      surveyorRefGroup = L.featureGroup().addTo(surveyorMap);

      surveyorMap.on("click", (e) => {
        if (!surveyorManualPinMode) return;
        const lat = roundCoord(e.latlng.lat);
        const lng = roundCoord(e.latlng.lng);
        surveyorGps = { lat, lng, accuracy: 0 };
        surveyorManualPinMode = false;
        surveyorManualPinBtn.classList.remove("btn-primary");
        surveyorManualPinBtn.classList.add("btn-secondary");
        updateSurveyorLocationVisuals(lat, lng, 5, true);
        showToast(`Manual pin set at (${lat}, ${lng})`, "success");
      });
    }

    setTimeout(() => surveyorMap.invalidateSize(), 120);
    renderSurveyorDynamicForm();
    fetchSchemaForSurveyor();
    startSurveyorSchemaPolling();
    startSurveyorGpsWatch();
    startCompassListener();
  }

  function updateSurveyorServerBadge() {
    if (isServerConfigured()) {
      surveyorServerBadge.textContent = "🟢 Server Connected";
      surveyorServerBadge.className = "sync-badge sync-live";
    } else {
      surveyorServerBadge.textContent = "⚪ No Server URL";
      surveyorServerBadge.className = "sync-badge sync-offline";
    }
  }

  surveyorBasemapBtn.addEventListener("click", () => {
    if (!surveyorMap) return;
    if (state.surveyorBasemap === "osm") {
      surveyorMap.removeLayer(surveyorOsm);
      surveyorMap.addLayer(surveyorSat);
      state.surveyorBasemap = "satellite";
      surveyorBasemapBtn.textContent = "🗺️ Street";
    } else {
      surveyorMap.removeLayer(surveyorSat);
      surveyorMap.addLayer(surveyorOsm);
      state.surveyorBasemap = "osm";
      surveyorBasemapBtn.textContent = "🛰️ Satellite";
    }
  });

  function startSurveyorGpsWatch() {
    stopSurveyorGpsWatch();
    if (!navigator.geolocation) {
      surveyorGpsBadge.textContent = "⚠️ GPS Unsupported";
      surveyorGpsBadge.className = "gps-badge gps-low";
      return;
    }

    surveyorWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (surveyorManualPinMode) return;
        const lat = roundCoord(pos.coords.latitude);
        const lng = roundCoord(pos.coords.longitude);
        const acc = Number(pos.coords.accuracy.toFixed(1));
        surveyorGps = { lat, lng, accuracy: acc };
        updateSurveyorLocationVisuals(lat, lng, acc, false);
      },
      (err) => {
        surveyorGpsBadge.textContent = `⚠️ GPS: ${err.message}`;
        surveyorGpsBadge.className = "gps-badge gps-low";
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  }

  function stopSurveyorGpsWatch() {
    if (surveyorWatchId !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(surveyorWatchId);
      surveyorWatchId = null;
    }
  }

  function updateSurveyorLocationVisuals(lat, lng, acc, isManual) {
    if (isManual) {
      surveyorGpsBadge.textContent = "📌 Manual Pin Placed";
      surveyorGpsBadge.className = "gps-badge gps-good";
      surveyorLowAccBanner.classList.add("hidden");
    } else if (acc > 10) {
      surveyorGpsBadge.textContent = `⚠️ Low GPS Accuracy: ±${acc.toFixed(1)}m`;
      surveyorGpsBadge.className = "gps-badge gps-low";
      surveyorLowAccBanner.classList.remove("hidden");
    } else {
      surveyorGpsBadge.textContent = `✅ GPS Accuracy: ±${acc.toFixed(1)}m`;
      surveyorGpsBadge.className = "gps-badge gps-good";
      surveyorLowAccBanner.classList.add("hidden");
    }

    surveyorCoordsText.textContent = `Lat: ${lat} , Lng: ${lng}`;

    if (!cameraModal.classList.contains("hidden")) {
      updateCameraModalHud();
    }

    if (surveyorMap) {
      if (surveyorUserMarker) surveyorMap.removeLayer(surveyorUserMarker);
      if (surveyorAccuracyCircle) surveyorMap.removeLayer(surveyorAccuracyCircle);

      const pulseIcon = L.divIcon({
        className: "",
        html: '<div class="locate-pulse-marker"><div class="locate-pulse-ring"></div><div class="locate-dot"></div></div>',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });

      surveyorUserMarker = L.marker([lat, lng], { icon: pulseIcon }).addTo(surveyorMap);
      surveyorAccuracyCircle = L.circle([lat, lng], {
        radius: Math.max(3, acc),
        color: "#2563eb",
        weight: 1.5,
        fillColor: "#3b82f6",
        fillOpacity: 0.16,
        interactive: false,
      }).addTo(surveyorMap);
    }
  }

  surveyorLocateBtn.addEventListener("click", () => {
    if (isValidLatLng(surveyorGps.lat, surveyorGps.lng) && surveyorMap) {
      surveyorMap.setView([surveyorGps.lat, surveyorGps.lng], 17, { animate: true });
    } else if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = roundCoord(pos.coords.latitude);
          const lng = roundCoord(pos.coords.longitude);
          const acc = Number(pos.coords.accuracy.toFixed(1));
          surveyorGps = { lat, lng, accuracy: acc };
          updateSurveyorLocationVisuals(lat, lng, acc, false);
          surveyorMap.setView([lat, lng], 17, { animate: true });
        },
        (err) => showToast(`GPS error: ${err.message}`, "warn"),
        { enableHighAccuracy: true, timeout: 15000 }
      );
    }
  });

  surveyorManualPinBtn.addEventListener("click", () => {
    surveyorManualPinMode = !surveyorManualPinMode;
    surveyorManualPinBtn.classList.toggle("btn-primary", surveyorManualPinMode);
    surveyorManualPinBtn.classList.toggle("btn-secondary", !surveyorManualPinMode);
    if (surveyorManualPinMode) {
      showToast("Tap anywhere on the mini-map to set parcel coordinates.");
    }
  });

  surveyorRefInput.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length || !surveyorMap) return;
    await loadReferenceFilesIntoGroup(files, surveyorRefGroup, surveyorMap);
    surveyorRefInput.value = "";
  });

  // Dynamic Parcel Entry Form
  function startSurveyorSchemaPolling() {
    stopSurveyorSchemaPolling();
    if (!isServerConfigured()) return;
    surveyorSchemaTimer = setInterval(() => {
      const active = document.activeElement;
      if (!active || !surveyorDynamicForm.contains(active)) {
        fetchSchemaForSurveyor({ quiet: true });
      }
    }, SURVEYOR_SCHEMA_POLL_MS);
  }

  function stopSurveyorSchemaPolling() {
    if (surveyorSchemaTimer) {
      clearInterval(surveyorSchemaTimer);
      surveyorSchemaTimer = null;
    }
  }

  async function fetchSchemaForSurveyor({ quiet = false } = {}) {
    if (!isServerConfigured()) {
      renderSurveyorDynamicForm();
      return;
    }

    try {
      if (!quiet) {
        surveyorServerBadge.textContent = "🔄 Syncing Fields…";
        surveyorServerBadge.className = "sync-badge sync-busy";
      }

      const data = await apiGet("sync");
      if (Array.isArray(data.customHeaders) && data.customHeaders.length > 0) {
        const changed =
          JSON.stringify(data.customHeaders) !== JSON.stringify(state.customHeaders);
        state.customHeaders = data.customHeaders;
        if (changed || surveyorDynamicForm.children.length === 0) {
          renderSurveyorDynamicForm();
        }
      }
      updateSurveyorServerBadge();
    } catch (err) {
      surveyorServerBadge.textContent = "⚠️ Sync Error";
      surveyorServerBadge.className = "sync-badge sync-error";
      if (!quiet) showToast(`Failed to fetch form fields: ${err.message}`, "warn");
    }
  }

  refreshSchemaBtn.addEventListener("click", () => {
    fetchSchemaForSurveyor({ quiet: false }).then(() =>
      showToast("Parcel fields refreshed.", "success")
    );
  });

  function renderSurveyorDynamicForm() {
    const preserved = {};
    surveyorDynamicForm.querySelectorAll("[data-field-key]").forEach((el) => {
      preserved[el.dataset.fieldKey] = el.value;
    });

    surveyorDynamicForm.innerHTML = "";
    state.customHeaders.forEach((header) => {
      if (SYSTEM_COLUMNS.has(header)) return;

      const group = document.createElement("div");
      group.className = "form-group";

      const label = document.createElement("label");
      const inputId = `dyn_${header.replace(/[^a-zA-Z0-9]/g, "_")}`;
      label.setAttribute("for", inputId);
      label.textContent = header.replace(/_/g, " ");

      const isLongText = /remark|note|desc/i.test(header);
      const input = document.createElement(isLongText ? "textarea" : "input");
      input.id = inputId;
      input.dataset.fieldKey = header;
      if (!isLongText) input.type = "text";
      input.placeholder = `Enter ${label.textContent}`;
      if (preserved[header] !== undefined) input.value = preserved[header];

      group.append(label, input);
      surveyorDynamicForm.appendChild(group);
    });
  }

  // Live Camera & Photo Capture
  surveyorOpenCamBtn.addEventListener("click", openCameraModal);
  closeCameraXBtn.addEventListener("click", closeCameraModal);
  closeCameraBtn.addEventListener("click", closeCameraModal);
  cameraBackdrop.addEventListener("click", closeCameraModal);

  async function openCameraModal() {
    if (
      typeof DeviceOrientationEvent !== "undefined" &&
      typeof DeviceOrientationEvent.requestPermission === "function"
    ) {
      try {
        await DeviceOrientationEvent.requestPermission();
      } catch {
        // Proceed without compass
      }
    }

    cameraFallbackMsg.classList.add("hidden");
    cameraVideo.classList.remove("hidden");
    captureFrameBtn.disabled = false;
    cameraModal.classList.remove("hidden");
    updateCameraModalHud();

    if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === "function") {
      try {
        cameraStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        });
        cameraVideo.srcObject = cameraStream;
        await cameraVideo.play().catch(() => {});
      } catch {
        cameraVideo.classList.add("hidden");
        cameraFallbackMsg.classList.remove("hidden");
        captureFrameBtn.disabled = true;
      }
    } else {
      cameraVideo.classList.add("hidden");
      cameraFallbackMsg.classList.remove("hidden");
      captureFrameBtn.disabled = true;
    }
  }

  function closeCameraModal() {
    cameraModal.classList.add("hidden");
    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
      cameraStream = null;
    }
    cameraVideo.srcObject = null;
  }

  function updateCameraModalHud() {
    if (surveyorGps.accuracy === null) {
      camAccuracyBadge.textContent = "📡 Acquiring GPS…";
      camAccuracyBadge.className = "gps-badge gps-waiting";
      camCoordsReadout.textContent = "Lat: -- , Lng: --";
    } else if (surveyorGps.accuracy > 10) {
      camAccuracyBadge.textContent = `⚠️ Low GPS Accuracy (>10m): ±${surveyorGps.accuracy.toFixed(
        1
      )}m`;
      camAccuracyBadge.className = "gps-badge gps-low";
      camCoordsReadout.textContent = `Lat: ${surveyorGps.lat} , Lng: ${surveyorGps.lng}`;
    } else {
      camAccuracyBadge.textContent = `✅ High GPS Accuracy: ±${surveyorGps.accuracy.toFixed(1)}m`;
      camAccuracyBadge.className = "gps-badge gps-good";
      camCoordsReadout.textContent = `Lat: ${surveyorGps.lat} , Lng: ${surveyorGps.lng}`;
    }

    camCompassBadge.textContent =
      surveyorBearing === null
        ? "🧭 Heading: --°"
        : `🧭 ${surveyorBearing}° (${bearingToCardinal(surveyorBearing)})`;
  }

  captureFrameBtn.addEventListener("click", () => {
    if (!cameraStream || cameraVideo.videoWidth === 0) {
      showToast("Camera frame not ready yet.", "warn");
      return;
    }
    const base64 = compressDrawableToJpeg(
      cameraVideo,
      cameraVideo.videoWidth,
      cameraVideo.videoHeight
    );
    setSurveyorCapturedPhoto(base64);
    closeCameraModal();
  });

  surveyorFallbackPhotoInput.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const base64 = await compressFileToJpeg(file);
    setSurveyorCapturedPhoto(base64);
    surveyorFallbackPhotoInput.value = "";
  });

  function setSurveyorCapturedPhoto(base64) {
    surveyorPhotoBase64 = base64;
    const bearingStr = surveyorBearing !== null ? `${surveyorBearing}°` : "N/A";
    const accStr = surveyorGps.accuracy !== null ? `±${surveyorGps.accuracy}m` : "N/A";
    surveyorPhotoPreviewImg.src = base64;
    surveyorPhotoMetaText.textContent = `Compressed JPEG (max 1024px) • GPS: ${accStr} • Bearing: ${bearingStr}`;
    surveyorPhotoPreviewWrap.classList.remove("hidden");
  }

  surveyorClearPhotoBtn.addEventListener("click", () => {
    surveyorPhotoBase64 = "";
    surveyorPhotoPreviewImg.src = "";
    surveyorPhotoPreviewWrap.classList.add("hidden");
  });

  // Submit Parcel Data
  submitParcelBtn.addEventListener("click", async () => {
    if (!isServerConfigured()) {
      showToast("Google Apps Script URL is not configured.", "warn");
      return;
    }

    if (!isValidLatLng(surveyorGps.lat, surveyorGps.lng)) {
      showToast("Waiting for GPS lock—or tap 'Manual Pin' on the mini-map.", "warn");
      return;
    }

    const now = new Date();
    const rowPayload = {
      Row_ID: generateRowId(),
      Surveyor_Name: state.session.name,
      Team_ID: state.session.team,
      Latitude: String(surveyorGps.lat),
      Longitude: String(surveyorGps.lng),
      Accuracy_m: surveyorGps.accuracy !== null ? String(surveyorGps.accuracy) : "",
      Bearing: surveyorBearing !== null ? `${surveyorBearing}°` : "",
      Timestamp: formatTimestamp(now),
    };

    let hasAnyField = false;
    surveyorDynamicForm.querySelectorAll("[data-field-key]").forEach((el) => {
      const val = el.value.trim();
      if (val !== "") hasAnyField = true;
      rowPayload[el.dataset.fieldKey] = val;
    });

    if (!hasAnyField && !surveyorPhotoBase64) {
      showToast("Enter parcel details or capture a photo before submitting.", "warn");
      return;
    }

    submitParcelBtn.disabled = true;
    const origText = submitParcelBtn.textContent;
    submitParcelBtn.textContent = "⏳ Uploading Photo & Saving Parcel…";
    submitSuccessBanner.classList.add("hidden");

    try {
      const lpTag = sanitizeFilename(
        rowPayload.LP_No || rowPayload[state.customHeaders[0]] || rowPayload.Row_ID
      );
      const teamTag = sanitizeFilename(state.session.team);
      const compactTs = formatCompactTimestamp(now);

      const res = await apiPost({
        action: "submit_point",
        photoBase64: surveyorPhotoBase64,
        photoFileName: `${lpTag}_${teamTag}_${compactTs}.jpg`,
        row: rowPayload,
      });

      const savedRow = { ...rowPayload, Drive_Photo_URL: res.drivePhotoUrl || "" };
      recentSubmissions.unshift(savedRow);
      renderRecentSubmissions();

      // Clear form & photo for next parcel
      surveyorDynamicForm.querySelectorAll("[data-field-key]").forEach((el) => {
        el.value = "";
      });
      surveyorPhotoBase64 = "";
      surveyorPhotoPreviewImg.src = "";
      surveyorPhotoPreviewWrap.classList.add("hidden");

      const displayId = rowPayload[state.customHeaders[0]] || rowPayload.Row_ID;
      submitSuccessBanner.textContent = `✅ Parcel "${displayId}" saved to Google Sheet & Drive (${rowPayload.Timestamp}). Form cleared for next parcel.`;
      submitSuccessBanner.classList.remove("hidden");
      showToast("Parcel submitted successfully!", "success");

      // Silently pick up any schema edits Admin made
      fetchSchemaForSurveyor({ quiet: true });
    } catch (err) {
      showToast(`Submission failed: ${err.message}`, "warn");
    } finally {
      submitParcelBtn.disabled = false;
      submitParcelBtn.textContent = origText;
    }
  });

  function renderRecentSubmissions() {
    recentSubmissionsList.innerHTML = "";
    if (!recentSubmissions.length) {
      recentSubmissionsList.innerHTML =
        '<p class="muted-empty">No parcels submitted yet in this session.</p>';
      return;
    }

    const firstKey = state.customHeaders[0] || "LP_No";
    const secondKey = state.customHeaders[1] || "Survey_No";

    recentSubmissions.slice(0, 15).forEach((item) => {
      const div = document.createElement("div");
      div.className = "recent-item";

      if (item.Drive_Photo_URL) {
        const img = document.createElement("img");
        attachImageWithDriveFallback(img, item.Drive_Photo_URL);
        img.alt = "Submitted parcel photo";
        div.appendChild(img);
      }

      const info = document.createElement("div");
      info.className = "recent-item-info";
      info.innerHTML = `<strong>${escapeHtml(
        item[firstKey] || item.Row_ID
      )}</strong> (${escapeHtml(item[secondKey] || "—")})<br>Lat: ${escapeHtml(
        item.Latitude
      )}, Lng: ${escapeHtml(item.Longitude)} • ${escapeHtml(item.Timestamp)}`;
      div.appendChild(info);

      recentSubmissionsList.appendChild(div);
    });
  }

  // =========================================================================
  // 7. ADMIN / OFFICE MONITOR INTERFACE
  // =========================================================================
  function initAdminView() {
    if (!adminMap) {
      adminOsm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap",
      });
      adminSat = L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        { maxZoom: 19, attribution: "Tiles &copy; Esri" }
      );

      adminMap = L.map("adminMap", {
        center: [17.6868, 83.2185],
        zoom: 12,
        layers: [adminOsm],
      });

      L.control
        .layers({ OpenStreetMap: adminOsm, "Esri Satellite": adminSat }, null, {
          position: "topright",
        })
        .addTo(adminMap);

      adminRefGroup = L.featureGroup().addTo(adminMap);

      adminMap.on("baselayerchange", (e) => {
        state.adminBasemap = e.name === "Esri Satellite" ? "satellite" : "osm";
        adminBasemapBtn.textContent =
          state.adminBasemap === "osm" ? "🛰️ Satellite" : "🗺️ Street Map";
      });

      adminMap.on("click", (e) => {
        if (!state.adminDroppingPin) return;
        const lat = roundCoord(e.latlng.lat);
        const lng = roundCoord(e.latlng.lng);
        stopAdminDropPin();
        createAndPushAdminRow(lat, lng);
      });
    }

    setTimeout(() => adminMap.invalidateSize(), 120);
    renderTeamLegend();
    renderAdminTable();

    if (statusTickTimer) clearInterval(statusTickTimer);
    statusTickTimer = setInterval(refreshAdminSyncBadge, 1000);

    if (isServerConfigured()) {
      syncAdminData({ silent: false }).then(() => {
        if (adminLayersByRowId.size > 0) fitAdminMap();
      });
      startAdminPolling();
    } else {
      refreshAdminSyncBadge();
      showToast("Click '⚙️ Server URL' to connect your Google Apps Script backend.", "warn");
    }
  }

  adminBasemapBtn.addEventListener("click", () => {
    if (!adminMap) return;
    if (state.adminBasemap === "osm") {
      adminMap.removeLayer(adminOsm);
      adminMap.addLayer(adminSat);
      state.adminBasemap = "satellite";
      adminBasemapBtn.textContent = "🗺️ Street Map";
    } else {
      adminMap.removeLayer(adminSat);
      adminMap.addLayer(adminOsm);
      state.adminBasemap = "osm";
      adminBasemapBtn.textContent = "🛰️ Satellite";
    }
  });

  adminLocateBtn.addEventListener("click", () => {
    if (!navigator.geolocation || !adminMap) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = roundCoord(pos.coords.latitude);
        const lng = roundCoord(pos.coords.longitude);
        const acc = pos.coords.accuracy;

        if (adminUserMarker) adminMap.removeLayer(adminUserMarker);
        if (adminAccuracyCircle) adminMap.removeLayer(adminAccuracyCircle);

        const pulseIcon = L.divIcon({
          className: "",
          html: '<div class="locate-pulse-marker"><div class="locate-pulse-ring"></div><div class="locate-dot"></div></div>',
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        });

        adminUserMarker = L.marker([lat, lng], { icon: pulseIcon }).addTo(adminMap);
        adminAccuracyCircle = L.circle([lat, lng], {
          radius: acc,
          color: "#2563eb",
          weight: 1.5,
          fillColor: "#3b82f6",
          fillOpacity: 0.16,
          interactive: false,
        }).addTo(adminMap);

        adminMap.setView([lat, lng], 16, { animate: true });
      },
      (err) => showToast(`GPS error: ${err.message}`, "warn"),
      { enableHighAccuracy: true, timeout: 15000 }
    );
  });

  adminDropPinBtn.addEventListener("click", () => {
    if (state.adminDroppingPin) {
      stopAdminDropPin();
    } else {
      state.adminDroppingPin = true;
      adminPickBanner.classList.remove("hidden");
      document.getElementById("adminMap").classList.add("picking-cursor");
      adminDropPinBtn.classList.add("active");
    }
  });

  adminCancelPickBtn.addEventListener("click", stopAdminDropPin);

  function stopAdminDropPin() {
    state.adminDroppingPin = false;
    adminPickBanner.classList.add("hidden");
    document.getElementById("adminMap").classList.remove("picking-cursor");
    adminDropPinBtn.classList.remove("active");
  }

  adminRefLayerInput.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length || !adminMap) return;
    const added = await loadReferenceFilesIntoGroup(files, adminRefGroup, adminMap);
    adminRefLayerCount += added;
    updateAdminRefBadge();
    adminRefLayerInput.value = "";
  });

  adminClearRefBtn.addEventListener("click", () => {
    if (adminRefGroup) adminRefGroup.clearLayers();
    adminRefLayerCount = 0;
    updateAdminRefBadge();
    showToast("Cleared reference boundary overlays.");
  });

  function updateAdminRefBadge() {
    if (adminRefLayerCount > 0) {
      adminRefCountWrap.classList.remove("hidden");
      adminRefCount.textContent = `${adminRefLayerCount} ref ${
        adminRefLayerCount === 1 ? "layer" : "layers"
      }`;
    } else {
      adminRefCountWrap.classList.add("hidden");
    }
  }

  function renderTeamLegend() {
    teamLegend.innerHTML = "";
    Object.entries(TEAM_COLORS).forEach(([team, color]) => {
      const item = document.createElement("span");
      item.className = "legend-item";
      item.innerHTML = `<span class="legend-dot" style="background:${color}"></span>${escapeHtml(
        team
      )}`;
      teamLegend.appendChild(item);
    });
  }

  // Live Auto-Sync Polling (8s)
  function startAdminPolling() {
    stopAdminPolling();
    if (!isServerConfigured() || !state.adminAutoSync) return;
    adminPollTimer = setInterval(() => {
      if (!document.hidden && !isSyncing) {
        syncAdminData({ silent: true });
      }
    }, ADMIN_POLL_MS);
  }

  function stopAdminPolling() {
    if (adminPollTimer) {
      clearInterval(adminPollTimer);
      adminPollTimer = null;
    }
  }

  adminAutoSyncToggle.addEventListener("change", () => {
    state.adminAutoSync = adminAutoSyncToggle.checked;
    if (state.adminAutoSync && isServerConfigured()) {
      startAdminPolling();
      syncAdminData({ silent: true });
    } else {
      stopAdminPolling();
    }
  });

  adminSyncNowBtn.addEventListener("click", () => {
    if (!isServerConfigured()) {
      openServerModal();
      return;
    }
    syncAdminData({ silent: false });
  });

  function refreshAdminSyncBadge() {
    if (!isServerConfigured()) {
      adminSyncBadge.textContent = "Offline (Set URL)";
      adminSyncBadge.className = "sync-badge sync-offline";
      return;
    }
    if (isSyncing) return;
    if (!lastSyncTime) {
      adminSyncBadge.textContent = "Live Ready";
      adminSyncBadge.className = "sync-badge sync-live";
      return;
    }
    const secs = Math.max(0, Math.floor((Date.now() - lastSyncTime) / 1000));
    adminSyncBadge.textContent = `Live Sync (${secs}s ago)`;
    adminSyncBadge.className = "sync-badge sync-live";
  }

  async function syncAdminData({ silent = false } = {}) {
    if (!isServerConfigured() || isSyncing) return;

    isSyncing = true;
    if (!silent) {
      adminSyncBadge.textContent = "Syncing...";
      adminSyncBadge.className = "sync-badge sync-busy";
    }

    try {
      const data = await apiGet("sync");
      mergeAdminRemoteData(data.customHeaders || [], data.rows || []);
      lastSyncTime = Date.now();
      if (!silent) {
        showToast(`Synced ${data.rows?.length || 0} survey record(s).`, "success");
      }
    } catch (err) {
      adminSyncBadge.textContent = "Sync Error";
      adminSyncBadge.className = "sync-badge sync-error";
      if (!silent) showToast(`Sync failed: ${err.message}`, "warn");
    } finally {
      isSyncing = false;
      refreshAdminSyncBadge();
    }
  }

  function mergeAdminRemoteData(remoteCustomHeaders, remoteRows) {
    const activeEl = document.activeElement;
    const isEditingBody = Boolean(activeEl && adminTableBody.contains(activeEl));
    const isEditingHeader = Boolean(activeEl && adminTableHead.contains(activeEl));
    const activeRowId = isEditingBody ? activeEl.closest("tr")?.dataset.rowId : null;

    if (Array.isArray(remoteCustomHeaders) && remoteCustomHeaders.length > 0 && !isEditingHeader) {
      state.customHeaders = remoteCustomHeaders.filter((h) => !SYSTEM_COLUMNS.has(h));
    }

    const localById = new Map(state.rows.map((r) => [r.Row_ID, r]));
    const nextRows = [];
    const seenIds = new Set();

    remoteRows.forEach((r) => {
      const id = String(r.Row_ID || "").trim();
      if (!id) return;
      seenIds.add(id);

      if ((pendingPushRowIds.has(id) || activeRowId === id) && localById.has(id)) {
        nextRows.push(localById.get(id));
      } else {
        nextRows.push({ ...r });
      }
    });

    state.rows.forEach((r) => {
      if (!seenIds.has(r.Row_ID) && pendingPushRowIds.has(r.Row_ID)) {
        nextRows.push(r);
      }
    });

    state.rows = nextRows;

    const nextIdSet = new Set(state.rows.map((r) => r.Row_ID));
    Array.from(adminLayersByRowId.keys()).forEach((id) => {
      if (!nextIdSet.has(id)) {
        adminMap.removeLayer(adminLayersByRowId.get(id));
        adminLayersByRowId.delete(id);
      }
    });

    state.rows.forEach((r, idx) => syncAdminMarker(r, idx + 1));
    updateAdminMappedCount();

    if (!isEditingBody && !isEditingHeader) {
      renderAdminTable();
    } else if (isEditingBody) {
      activeEl.addEventListener(
        "blur",
        () => {
          renderAdminTable();
        },
        { once: true }
      );
    }
  }

  // Team-Color Coded Draggable Markers
  function getTeamColor(team) {
    return TEAM_COLORS[team] || "#475569";
  }

  function createAdminPinIcon(numLabel, team, isSelected) {
    const color = getTeamColor(team);
    return L.divIcon({
      className: "",
      html: `<div class="custom-pin ${
        isSelected ? "pin-selected" : ""
      }" style="background:${color}"><span>${numLabel}</span></div>`,
      iconSize: isSelected ? [34, 34] : [28, 28],
      iconAnchor: isSelected ? [17, 34] : [14, 28],
      popupAnchor: [0, -30],
    });
  }

  function adminRowMatchesSearch(row) {
    const q = state.searchQuery.trim().toLowerCase();
    if (!q) return true;
    return Object.values(row).some((v) => String(v ?? "").toLowerCase().includes(q));
  }

  function syncAdminMarker(row, displayNum) {
    if (!adminMap) return;
    const lat = Number(row.Latitude);
    const lng = Number(row.Longitude);
    const valid = row.Latitude !== "" && row.Longitude !== "" && isValidLatLng(lat, lng);
    const existing = adminLayersByRowId.get(row.Row_ID);
    const visible = adminRowMatchesSearch(row);
    const isSelected = state.selectedRowId === row.Row_ID;

    if (!valid) {
      if (existing) {
        adminMap.removeLayer(existing);
        adminLayersByRowId.delete(row.Row_ID);
      }
      return;
    }

    if (existing) {
      existing.setLatLng([lat, lng]);
      existing.setIcon(createAdminPinIcon(displayNum, row.Team_ID, isSelected));
      existing.setPopupContent(buildAdminPopupNode(row));
      if (visible && !adminMap.hasLayer(existing)) existing.addTo(adminMap);
      if (!visible && adminMap.hasLayer(existing)) adminMap.removeLayer(existing);
    } else {
      const marker = L.marker([lat, lng], {
        draggable: true,
        icon: createAdminPinIcon(displayNum, row.Team_ID, isSelected),
      });

      marker.bindPopup(() => buildAdminPopupNode(row), { maxWidth: 280 });
      marker.on("click", () => selectAdminRow(row.Row_ID, true));

      marker.on("dragend", () => {
        const pos = marker.getLatLng();
        row.Latitude = String(roundCoord(pos.lat));
        row.Longitude = String(roundCoord(pos.lng));
        marker.setPopupContent(buildAdminPopupNode(row));
        renderAdminTableBody();
        selectAdminRow(row.Row_ID, false);
        pushAdminRowUpdate(row);
        showToast(`Saved dragged coordinates (${row.Latitude}, ${row.Longitude})`);
      });

      if (visible) marker.addTo(adminMap);
      adminLayersByRowId.set(row.Row_ID, marker);
    }
  }

  function buildAdminPopupNode(row) {
    const wrap = document.createElement("div");
    wrap.className = "gis-popup";

    if (row.Drive_Photo_URL) {
      const img = document.createElement("img");
      attachImageWithDriveFallback(img, row.Drive_Photo_URL);
      img.alt = "Parcel photo";
      img.className = "gis-popup-img";
      img.addEventListener("click", () => openPhotoLightbox(row));
      wrap.appendChild(img);
    }

    const table = document.createElement("table");
    table.className = "gis-popup-table";
    const displayOrder = [
      "Surveyor_Name",
      "Team_ID",
      ...state.customHeaders,
      "Latitude",
      "Longitude",
      "Accuracy_m",
      "Bearing",
      "Timestamp",
    ];

    displayOrder.forEach((key) => {
      const tr = document.createElement("tr");
      const th = document.createElement("th");
      th.textContent = key.replace(/_/g, " ") + ":";
      const td = document.createElement("td");
      td.textContent = row[key] ? String(row[key]) : "—";
      tr.append(th, td);
      table.appendChild(tr);
    });

    wrap.appendChild(table);
    return wrap;
  }

  function selectAdminRow(rowId, scrollToRow = false) {
    state.selectedRowId = rowId;
    state.rows.forEach((r, idx) => {
      const marker = adminLayersByRowId.get(r.Row_ID);
      if (marker) {
        marker.setIcon(createAdminPinIcon(idx + 1, r.Team_ID, r.Row_ID === rowId));
      }
    });

    adminTableBody.querySelectorAll("tr").forEach((tr) => {
      const match = tr.dataset.rowId === rowId;
      tr.classList.toggle("row-selected", match);
      if (match && scrollToRow) {
        tr.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });
  }

  function updateAdminMappedCount() {
    adminMappedCount.textContent = `${adminLayersByRowId.size} mapped (${state.rows.length} total)`;
  }

  function fitAdminMap() {
    const visible = Array.from(adminLayersByRowId.values()).filter((l) => adminMap.hasLayer(l));
    if (!visible.length) {
      if (adminRefGroup && adminRefGroup.getLayers().length) {
        adminMap.fitBounds(adminRefGroup.getBounds().pad(0.15));
      }
      return;
    }
    const group = L.featureGroup(visible);
    if (group.getBounds().isValid()) {
      adminMap.fitBounds(group.getBounds().pad(0.2), { maxZoom: 17 });
    }
  }

  adminFitBtn.addEventListener("click", fitAdminMap);

  adminSearchInput.addEventListener("input", () => {
    state.searchQuery = adminSearchInput.value;
    state.rows.forEach((r, idx) => syncAdminMarker(r, idx + 1));
    renderAdminTableBody();
    updateAdminMappedCount();
  });

  // Dynamic Column & Row Management
  function getAdminOrderedColumns() {
    return [
      "Drive_Photo_URL",
      "Surveyor_Name",
      "Team_ID",
      ...state.customHeaders,
      "Latitude",
      "Longitude",
      "Accuracy_m",
      "Bearing",
      "Timestamp",
    ];
  }

  function renderAdminTable() {
    renderAdminTableHead();
    renderAdminTableBody();
    updateAdminMappedCount();
  }

  function renderAdminTableHead() {
    adminTableHead.innerHTML = "";
    const tr = document.createElement("tr");

    const thIdx = document.createElement("th");
    thIdx.textContent = "#";
    tr.appendChild(thIdx);

    getAdminOrderedColumns().forEach((colKey) => {
      const th = document.createElement("th");
      const inner = document.createElement("div");
      inner.className = "th-inner";

      const isCustom = !SYSTEM_COLUMNS.has(colKey);
      const span = document.createElement("span");
      span.textContent = colKey === "Drive_Photo_URL" ? "Photo" : colKey.replace(/_/g, " ");

      if (isCustom) {
        span.className = "col-title-editable";
        span.title = "Click to rename column (syncs to Google Sheet & Surveyors)";
        span.addEventListener("click", () => startRenameAdminColumn(colKey, inner, span));
      }

      inner.appendChild(span);

      if (isCustom) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "col-delete-btn";
        delBtn.textContent = "✕";
        delBtn.title = `Delete "${colKey}" column`;
        delBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          deleteAdminColumn(colKey);
        });
        inner.appendChild(delBtn);
      }

      th.appendChild(inner);
      tr.appendChild(th);
    });

    const thDel = document.createElement("th");
    thDel.textContent = "Delete";
    tr.appendChild(thDel);

    adminTableHead.appendChild(tr);
  }

  function startRenameAdminColumn(oldKey, container, span) {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "col-title-input";
    input.value = oldKey;

    const commit = async () => {
      const raw = input.value.trim().replace(/\s+/g, "_");
      if (!raw || raw === oldKey || SYSTEM_COLUMNS.has(raw) || state.customHeaders.includes(raw)) {
        renderAdminTableHead();
        return;
      }

      const idx = state.customHeaders.indexOf(oldKey);
      if (idx > -1) state.customHeaders[idx] = raw;

      state.rows.forEach((r) => {
        r[raw] = r[oldKey] ?? "";
        delete r[oldKey];
      });

      renderAdminTable();
      state.rows.forEach((r, i) => syncAdminMarker(r, i + 1));

      if (isServerConfigured()) {
        try {
          await apiPost({
            action: "update_schema",
            operation: "rename",
            oldLabel: oldKey,
            newLabel: raw,
          });
          showToast(`Renamed column "${oldKey}" → "${raw}".`, "success");
        } catch (err) {
          showToast(`Schema rename failed: ${err.message}`, "warn");
        }
      }
    };

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commit();
      } else if (e.key === "Escape") {
        renderAdminTableHead();
      }
    });
    input.addEventListener("blur", commit);
    container.replaceChild(input, span);
    input.focus();
    input.select();
  }

  adminAddColBtn.addEventListener("click", async () => {
    const rawName = window.prompt("Enter new custom column name (e.g., Extent_Acres):");
    if (!rawName) return;

    const cleanName = rawName.trim().replace(/\s+/g, "_");
    if (!cleanName || SYSTEM_COLUMNS.has(cleanName) || state.customHeaders.includes(cleanName)) {
      showToast("Invalid, duplicate, or reserved column name.", "warn");
      return;
    }

    state.customHeaders.push(cleanName);
    state.rows.forEach((r) => {
      r[cleanName] = "";
    });
    renderAdminTable();

    if (isServerConfigured()) {
      try {
        await apiPost({ action: "update_schema", operation: "add", label: cleanName });
        showToast(`Added column "${cleanName}" to Google Sheet & Surveyor forms.`, "success");
      } catch (err) {
        showToast(`Failed to sync new column: ${err.message}`, "warn");
      }
    }
  });

  async function deleteAdminColumn(colKey) {
    if (!window.confirm(`Delete column "${colKey}" from the dashboard and Google Sheet?`)) return;
    state.customHeaders = state.customHeaders.filter((h) => h !== colKey);
    state.rows.forEach((r) => {
      delete r[colKey];
    });
    renderAdminTable();
    state.rows.forEach((r, i) => syncAdminMarker(r, i + 1));

    if (isServerConfigured()) {
      try {
        await apiPost({ action: "update_schema", operation: "delete", label: colKey });
        showToast(`Deleted column "${colKey}".`, "success");
      } catch (err) {
        showToast(`Failed to delete column: ${err.message}`, "warn");
      }
    }
  }

  function renderAdminTableBody() {
    adminTableBody.innerHTML = "";
    const cols = getAdminOrderedColumns();
    const filtered = state.rows
      .map((row, idx) => ({ row, displayNum: idx + 1 }))
      .filter(({ row }) => adminRowMatchesSearch(row));

    if (!filtered.length) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = cols.length + 2;
      td.style.textAlign = "center";
      td.style.padding = "28px";
      td.style.color = "var(--text-muted)";
      td.textContent = state.rows.length
        ? "No parcels match your search."
        : "No survey entries yet. Incoming field submissions appear live here.";
      tr.appendChild(td);
      adminTableBody.appendChild(tr);
      return;
    }

    filtered.forEach(({ row, displayNum }) => {
      const tr = document.createElement("tr");
      tr.dataset.rowId = row.Row_ID;
      if (state.selectedRowId === row.Row_ID) tr.classList.add("row-selected");

      tr.addEventListener("click", (e) => {
        if (e.target.closest("button, img")) return;
        selectAdminRow(row.Row_ID, false);
        const marker = adminLayersByRowId.get(row.Row_ID);
        if (marker && adminMap) {
          adminMap.panTo(marker.getLatLng(), { animate: true });
          if (!e.target.closest(".cell-editable")) marker.openPopup();
        }
      });

      const tdIdx = document.createElement("td");
      tdIdx.innerHTML = `<strong style="color:${getTeamColor(row.Team_ID)}">#${displayNum}</strong>`;
      tr.appendChild(tdIdx);

      cols.forEach((colKey) => {
        const td = document.createElement("td");

        if (colKey === "Drive_Photo_URL") {
          if (row.Drive_Photo_URL) {
            const img = document.createElement("img");
            attachImageWithDriveFallback(img, row.Drive_Photo_URL);
            img.className = "thumb-img";
            img.alt = "Parcel photo";
            img.addEventListener("click", (e) => {
              e.stopPropagation();
              openPhotoLightbox(row);
            });
            td.appendChild(img);
          } else {
            const ph = document.createElement("div");
            ph.className = "thumb-placeholder";
            ph.textContent = "📷";
            td.appendChild(ph);
          }
        } else {
          const div = document.createElement("div");
          div.className =
            colKey === "Latitude" || colKey === "Longitude"
              ? "cell-editable cell-coord"
              : "cell-editable";
          div.contentEditable = "true";
          div.textContent = row[colKey] ?? "";

          div.addEventListener("focus", () => selectAdminRow(row.Row_ID, false));

          if (colKey === "Latitude" || colKey === "Longitude") {
            div.addEventListener("keydown", (e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                div.blur();
              }
            });
            div.addEventListener("blur", () => {
              const raw = div.textContent.trim();
              const num = Number(raw);
              const valid =
                raw === "" ||
                (colKey === "Latitude"
                  ? Number.isFinite(num) && num >= -90 && num <= 90
                  : Number.isFinite(num) && num >= -180 && num <= 180);

              if (!valid) {
                showToast(`Invalid ${colKey} value.`, "warn");
                div.textContent = row[colKey] ?? "";
                return;
              }
              row[colKey] = raw === "" ? "" : String(roundCoord(num));
              div.textContent = row[colKey];
              syncAdminMarker(row, displayNum);
              updateAdminMappedCount();
              pushAdminRowUpdate(row);
            });
          } else {
            div.addEventListener("input", () => {
              row[colKey] = div.textContent;
              const marker = adminLayersByRowId.get(row.Row_ID);
              if (marker) marker.setPopupContent(buildAdminPopupNode(row));
              scheduleAdminRowUpdate(row);
            });
            div.addEventListener("blur", () => {
              if (cellPushTimers.has(row.Row_ID)) {
                clearTimeout(cellPushTimers.get(row.Row_ID));
                cellPushTimers.delete(row.Row_ID);
                pushAdminRowUpdate(row);
              }
            });
          }

          td.appendChild(div);
        }

        tr.appendChild(td);
      });

      const tdDel = document.createElement("td");
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn-icon";
      delBtn.textContent = "🗑️";
      delBtn.title = "Delete row";
      delBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        deleteAdminRow(row.Row_ID);
      });
      tdDel.appendChild(delBtn);
      tr.appendChild(tdDel);

      adminTableBody.appendChild(tr);
    });
  }

  adminAddRowBtn.addEventListener("click", () => {
    createAndPushAdminRow("", "");
  });

  async function createAndPushAdminRow(lat, lng) {
    const newRow = {
      Row_ID: generateRowId(),
      Surveyor_Name: "Office Admin",
      Team_ID: "Admin",
      Latitude: lat !== "" ? String(lat) : "",
      Longitude: lng !== "" ? String(lng) : "",
      Accuracy_m: "",
      Bearing: "",
      Timestamp: formatTimestamp(new Date()),
      Drive_Photo_URL: "",
    };
    state.customHeaders.forEach((h) => {
      newRow[h] = "";
    });

    state.rows.push(newRow);
    syncAdminMarker(newRow, state.rows.length);
    renderAdminTableBody();
    updateAdminMappedCount();
    selectAdminRow(newRow.Row_ID, true);

    if (isServerConfigured()) {
      await pushAdminRowUpdate(newRow);
    }
  }

  function scheduleAdminRowUpdate(row) {
    if (!isServerConfigured()) return;
    clearTimeout(cellPushTimers.get(row.Row_ID));
    const t = setTimeout(() => {
      cellPushTimers.delete(row.Row_ID);
      pushAdminRowUpdate(row);
    }, 600);
    cellPushTimers.set(row.Row_ID, t);
  }

  async function pushAdminRowUpdate(row) {
    if (!isServerConfigured()) return;
    pendingPushRowIds.add(row.Row_ID);
    isSyncing = true;
    adminSyncBadge.textContent = "Saving…";
    adminSyncBadge.className = "sync-badge sync-busy";

    try {
      await apiPost({ action: "update_row", row });
      lastSyncTime = Date.now();
    } catch (err) {
      showToast(`Row update failed: ${err.message}`, "warn");
    } finally {
      pendingPushRowIds.delete(row.Row_ID);
      isSyncing = false;
      refreshAdminSyncBadge();
    }
  }

  async function deleteAdminRow(rowId) {
    if (!window.confirm("Delete this parcel record from the dashboard and Google Sheet?")) return;

    state.rows = state.rows.filter((r) => r.Row_ID !== rowId);
    const marker = adminLayersByRowId.get(rowId);
    if (marker) {
      adminMap.removeLayer(marker);
      adminLayersByRowId.delete(rowId);
    }
    state.rows.forEach((r, idx) => syncAdminMarker(r, idx + 1));
    renderAdminTableBody();
    updateAdminMappedCount();

    if (isServerConfigured()) {
      try {
        await apiPost({ action: "delete_row", rowId });
        lastSyncTime = Date.now();
        refreshAdminSyncBadge();
        showToast("Deleted row from Google Sheet.", "success");
      } catch (err) {
        showToast(`Delete failed: ${err.message}`, "warn");
      }
    }
  }

  // =========================================================================
  // 8. GIS Exports (.ZIP Package, GeoJSON, CSV)
  // =========================================================================
  function buildAdminExportRecords() {
    const firstCustom = state.customHeaders[0] || "Row_ID";
    let photoCounter = 0;

    return state.rows.map((row, idx) => {
      let photoFilename = "";
      if (row.Drive_Photo_URL) {
        photoCounter++;
        const seq = String(photoCounter).padStart(2, "0");
        const safeTag = sanitizeFilename(row[firstCustom] || `Parcel_${idx + 1}`);
        photoFilename = `photos/Point_${seq}_${safeTag}.jpg`;
      }
      return { row, photoFilename };
    });
  }

  function buildAdminGeoJson(records) {
    const mapped = records.filter(({ row }) => {
      const lat = Number(row.Latitude);
      const lng = Number(row.Longitude);
      return row.Latitude !== "" && row.Longitude !== "" && isValidLatLng(lat, lng);
    });

    return {
      type: "FeatureCollection",
      features: mapped.map(({ row, photoFilename }) => ({
        type: "Feature",
        geometry: {
          type: "Point",
          coordinates: [Number(row.Longitude), Number(row.Latitude)],
        },
        properties: { ...row, photo_filename: photoFilename },
      })),
    };
  }

  function buildAdminCsv(records) {
    const cols = [
      "Row_ID",
      "Surveyor_Name",
      "Team_ID",
      ...state.customHeaders,
      "Latitude",
      "Longitude",
      "Accuracy_m",
      "Bearing",
      "Timestamp",
      "Drive_Photo_URL",
      "photo_filename",
    ];
    const header = cols.map(csvEscape).join(",");
    const lines = records.map(({ row, photoFilename }) =>
      cols
        .map((c) => (c === "photo_filename" ? csvEscape(photoFilename) : csvEscape(row[c] ?? "")))
        .join(",")
    );
    return [header, ...lines].join("\n");
  }

  async function fetchDriveImageBlob(url) {
    const fileId = extractDriveFileId(url);
    const candidates = [url];
    if (fileId) {
      candidates.push(`https://lh3.googleusercontent.com/d/${fileId}=w1200`);
      candidates.push(`https://drive.google.com/uc?export=download&id=${fileId}`);
    }
    for (const u of candidates) {
      try {
        const resp = await fetch(u, { mode: "cors" });
        if (resp.ok) {
          const blob = await resp.blob();
          if (blob && blob.size > 0) return blob;
        }
      } catch {
        // Try next candidate
      }
    }
    return null;
  }

  exportZipBtn.addEventListener("click", async () => {
    if (!state.rows.length) {
      showToast("No survey data to export.", "warn");
      return;
    }
    if (typeof window.JSZip === "undefined") {
      showToast("JSZip library unavailable.", "warn");
      return;
    }

    exportZipBtn.disabled = true;
    const origText = exportZipBtn.textContent;
    exportZipBtn.textContent = "⏳ Packaging .ZIP…";

    try {
      const records = buildAdminExportRecords();
      const zip = new window.JSZip();
      const photosFolder = zip.folder("photos");

      let packed = 0;
      const blocked = [];

      for (const { row, photoFilename } of records) {
        if (!photoFilename || !row.Drive_Photo_URL) continue;
        const shortName = photoFilename.replace(/^photos\//, "");
        const blob = await fetchDriveImageBlob(row.Drive_Photo_URL);
        if (blob) {
          photosFolder.file(shortName, await blob.arrayBuffer());
          packed++;
        } else {
          blocked.push(`${shortName} -> ${row.Drive_Photo_URL}`);
        }
      }

      if (blocked.length > 0) {
        photosFolder.file(
          "README_DRIVE_LINKS.txt",
          [
            "Some Google Drive images could not be fetched directly inside the browser due to CORS.",
            "All direct URLs remain available in site_data.csv and site_data.geojson (Drive_Photo_URL):",
            "",
            ...blocked,
          ].join("\n")
        );
      }

      zip.file("site_data.geojson", JSON.stringify(buildAdminGeoJson(records), null, 2));
      zip.file("site_data.csv", buildAdminCsv(records));

      const dateStr = new Date().toISOString().slice(0, 10);
      const zipName = `VMRDA_LPS_Survey_Package_${dateStr}.zip`;
      const zipBlob = await zip.generateAsync({ type: "blob" });
      downloadBlob(zipName, zipBlob);

      showToast(
        blocked.length
          ? `Downloaded ${zipName} (${packed} photos packed; ${blocked.length} Drive URL(s) linked via CSV/README).`
          : `Downloaded ${zipName} (${packed} photos, GeoJSON & CSV).`,
        blocked.length ? "warn" : "success"
      );
    } catch (err) {
      showToast(`ZIP export error: ${err.message}`, "warn");
    } finally {
      exportZipBtn.disabled = false;
      exportZipBtn.textContent = origText;
    }
  });

  exportGeoJsonBtn.addEventListener("click", () => {
    const fc = buildAdminGeoJson(buildAdminExportRecords());
    if (!fc.features.length) {
      showToast("No mapped features to export.", "warn");
      return;
    }
    downloadBlob(
      "site_data.geojson",
      new Blob([JSON.stringify(fc, null, 2)], { type: "application/geo+json;charset=utf-8;" })
    );
    showToast(`Exported ${fc.features.length} features to site_data.geojson.`, "success");
  });

  exportCsvBtn.addEventListener("click", () => {
    if (!state.rows.length) {
      showToast("No rows to export.", "warn");
      return;
    }
    downloadBlob(
      "site_data.csv",
      new Blob([buildAdminCsv(buildAdminExportRecords())], { type: "text/csv;charset=utf-8;" })
    );
    showToast("Exported site_data.csv.", "success");
  });

  // =========================================================================
  // 9. Shared Utilities (Reference Layers, Compass, Compression, Lightbox)
  // =========================================================================
  async function loadReferenceFilesIntoGroup(files, layerGroup, targetMap) {
    let addedCount = 0;
    for (const file of files) {
      try {
        const text = await file.text();
        let geojson = null;
        if (file.name.toLowerCase().endsWith(".kml")) {
          const xmlDoc = new DOMParser().parseFromString(text, "text/xml");
          if (xmlDoc.querySelector("parsererror")) throw new Error("Invalid KML.");
          if (!window.toGeoJSON || typeof window.toGeoJSON.kml !== "function") {
            throw new Error("toGeoJSON library unavailable.");
          }
          geojson = window.toGeoJSON.kml(xmlDoc);
        } else {
          geojson = JSON.parse(text);
        }

        const overlay = L.geoJSON(geojson, {
          style: {
            color: "#f59e0b",
            weight: 2.5,
            dashArray: "8, 6",
            fillColor: "#fbbf24",
            fillOpacity: 0.1,
          },
          onEachFeature: (feature, layer) => {
            const props = feature?.properties || {};
            const keys = Object.keys(props).filter((k) => props[k]);
            if (keys.length) {
              const rowsHtml = keys
                .slice(0, 10)
                .map((k) => `<tr><th>${escapeHtml(k)}:</th><td>${escapeHtml(props[k])}</td></tr>`)
                .join("");
              layer.bindPopup(
                `<div class="gis-popup"><strong style="color:#b45309">Parcel Boundary (${escapeHtml(
                  file.name
                )})</strong><table class="gis-popup-table">${rowsHtml}</table></div>`
              );
            }
          },
        });

        layerGroup.addLayer(overlay);
        addedCount++;
        const b = overlay.getBounds();
        if (b && b.isValid()) targetMap.fitBounds(b.pad(0.15));
        showToast(`Loaded reference boundary "${file.name}".`, "success");
      } catch (err) {
        showToast(`Failed to load "${file.name}": ${err.message}`, "warn");
      }
    }
    return addedCount;
  }

  function startCompassListener() {
    stopCompassListener();
    orientationHandler = (event) => {
      let heading = null;
      if (typeof event.webkitCompassHeading === "number") {
        heading = event.webkitCompassHeading;
      } else if (event.absolute === true && typeof event.alpha === "number") {
        heading = (360 - event.alpha) % 360;
      } else if (typeof event.alpha === "number") {
        heading = (360 - event.alpha) % 360;
      }
      if (heading !== null && Number.isFinite(heading)) {
        surveyorBearing = Math.round((heading + 360) % 360);
        if (!cameraModal.classList.contains("hidden")) updateCameraModalHud();
      }
    };

    if ("ondeviceorientationabsolute" in window) {
      window.addEventListener("deviceorientationabsolute", orientationHandler, true);
    } else {
      window.addEventListener("deviceorientation", orientationHandler, true);
    }
  }

  function stopCompassListener() {
    if (!orientationHandler) return;
    window.removeEventListener("deviceorientationabsolute", orientationHandler, true);
    window.removeEventListener("deviceorientation", orientationHandler, true);
    orientationHandler = null;
  }

  function compressDrawableToJpeg(source, srcW, srcH) {
    const maxW = 1024;
    const scale = srcW > maxW ? maxW / srcW : 1;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(srcW * scale));
    canvas.height = Math.max(1, Math.round(srcH * scale));
    canvas.getContext("2d").drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.75);
  }

  function compressFileToJpeg(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const out = compressDrawableToJpeg(img, img.width, img.height);
        URL.revokeObjectURL(url);
        resolve(out);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve("");
      };
      img.src = url;
    });
  }

  function attachImageWithDriveFallback(imgEl, url) {
    imgEl.src = url;
    imgEl.addEventListener("error", () => {
      if (imgEl.dataset.fallbackTried) return;
      const id = extractDriveFileId(url);
      if (id) {
        imgEl.dataset.fallbackTried = "1";
        imgEl.src = `https://drive.google.com/thumbnail?id=${id}&sz=w1000`;
      }
    });
  }

  function openPhotoLightbox(row) {
    if (!row.Drive_Photo_URL) return;
    delete photoModalImg.dataset.fallbackTried;
    attachImageWithDriveFallback(photoModalImg, row.Drive_Photo_URL);
    const firstKey = state.customHeaders[0] || "Row_ID";
    photoModalTitle.textContent = `${row[firstKey] || row.Row_ID} (${row.Team_ID || ""})`;
    photoModalCaption.textContent = `Surveyor: ${row.Surveyor_Name || "—"} • Lat: ${
      row.Latitude || "—"
    }, Lng: ${row.Longitude || "—"} • Bearing: ${row.Bearing || "—"}`;
    photoModal.classList.remove("hidden");
  }

  function closePhotoLightbox() {
    photoModal.classList.add("hidden");
    photoModalImg.src = "";
  }

  closePhotoModalBtn.addEventListener("click", closePhotoLightbox);
  photoModalBackdrop.addEventListener("click", closePhotoLightbox);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!cameraModal.classList.contains("hidden")) closeCameraModal();
      if (!serverModal.classList.contains("hidden")) closeServerModal();
      if (!photoModal.classList.contains("hidden")) closePhotoLightbox();
    }
  });

  function extractDriveFileId(url) {
    if (!url) return "";
    const m1 = String(url).match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (m1) return m1[1];
    const m2 = String(url).match(/[?&]id=([a-zA-Z0-9_-]+)/);
    return m2 ? m2[1] : "";
  }

  function generateRowId() {
    return `LPS_${Date.now()}_${Math.floor(Math.random() * 9000 + 1000)}`;
  }

  function isValidLatLng(lat, lng) {
    return (
      typeof lat === "number" &&
      typeof lng === "number" &&
      Number.isFinite(lat) &&
      Number.isFinite(lng)
    );
  }

  function roundCoord(n) {
    return Math.round(n * 1e6) / 1e6;
  }

  function sanitizeFilename(name) {
    return (
      String(name || "Parcel")
        .trim()
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "") || "Parcel"
    );
  }

  function formatTimestamp(date) {
    const p = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(
      date.getHours()
    )}:${p(date.getMinutes())}:${p(date.getSeconds())}`;
  }

  function formatCompactTimestamp(date) {
    const p = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}_${p(
      date.getHours()
    )}${p(date.getMinutes())}${p(date.getSeconds())}`;
  }

  function bearingToCardinal(deg) {
    const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    return dirs[Math.round(deg / 45) % 8];
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function csvEscape(val) {
    const s = String(val ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function downloadBlob(filename, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function showToast(message, variant = "info") {
    const toast = document.createElement("div");
    toast.className = `toast ${
      variant === "warn" ? "toast-warn" : variant === "success" ? "toast-success" : ""
    }`;
    toast.textContent = message;
    toastContainer.appendChild(toast);
    setTimeout(() => toast.remove(), 4200);
  }

  // =========================================================================
  // 10. Startup Session Restore
  // =========================================================================
  updateLoginServerPill();
  const savedSession = loadSession();
  if (savedSession && (savedSession.role === "surveyor" || savedSession.role === "admin")) {
    enterRoleView(savedSession);
  }
})();
