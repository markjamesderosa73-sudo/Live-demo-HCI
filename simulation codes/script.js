/**
 * ==============================================================================
 * PDRRMO EARLY RIVER PREDICTIVE MONITORING SYSTEM (v4 3D WEB SIMULATION)
 * Labo River Basin, Camarines Norte
 * 
 * CORE FEATURES:
 *  - 3 DISTINCT WATER REACHES & ELEVATIONS:
 *    Upstream (High elevation mountain stream, fast turbulent flow, rising first),
 *    Midstream (Transition basin), Downstream (Lowland settlement floodplain).
 *    Each station has its own separate physical water surface, staff gauge height,
 *    rainfall intensity, water velocity, and water color.
 *  - 3D reconstruction of the Pole Device:
 *    Footing, gussets, lower/upper mast, integrated staff gauge with 4 color zones & ticks,
 *    data logger, battery box, solar panel, water level sensor, hydro propeller,
 *    debris cage & line cutter, tipping-bucket rain gauge with rocking seesaw,
 *    4-horn rotating siren, 4-lens signal stack, and strobe beacon.
 *  - Blender-referenced office receiver with a live 5-channel LCD,
 *    interactive channel knob, status LEDs, speaker grille and warning beacon.
 *  - FULL USER VIEW CONTROL & INTERACTIVE 3D TABLETOP DEVICE:
 *    Clickable 3D knob (rotates 45° & switches channels), clickable red warning
 *    beacon (triggers siren test), clickable screen, raycaster hover tooltips.
 *  - Unrestricted, smooth OrbitControls (camera transitions only when requested,
 *    never fights the user mouse/touch controls).
 *  - Non-cellular LoRa RF (915 MHz) wireless telemetry wave pulses.
 *  - Hydrological Runoff & Predictive Routing Engine:
 *    Calculates rainfall rate, water velocity, water level, wave celerity, and
 *    predicts hours/minutes left until critical flood water rise reaches downstream.
 * ==============================================================================
 */

// --- Global Simulation & Hydrological State ---
const SIM_CONFIG = {
  stations: [
    {
      id: 0,
      name: "UPSTREAM",
      desc: "fast - turbulent - clear",
      pos: new THREE.Vector3(0, 0.0, -22.0), // Mountain elevation: bed at Y = 0.0
      bedY: 0.0,
      rain: 38.0,       // Active heavy rainfall in mountain catchment
      flow: 1.45,       // Fast stream velocity: 1.45 m/s
      waterLevel: 3.20, // IN WARNING ZONE (3.0 - 4.0m)
      alert: 2,         // Orange glowing lens & spinning siren!
      spinSpeed: 0.45,
      color: 0x19434c,  // Subtle cool tint for the upstream water
      roughness: 0.24,
      alpha: 0.78,
      tipsCount: 190
    },
    {
      id: 1,
      name: "MIDSTREAM",
      desc: "moderate - smooth",
      pos: new THREE.Vector3(0, -0.7, 0.0), // Intermediate bed at Y = -0.7
      bedY: -0.7,
      rain: 14.0,       // Moderate rain
      flow: 0.80,       // Flow: 0.80 m/s
      waterLevel: 2.30, // IN ALERT ZONE (2.0 - 3.0m)
      alert: 1,         // Yellow glowing lens
      spinSpeed: 0.25,
      color: 0x183a40,
      roughness: 0.24,
      alpha: 0.80,
      tipsCount: 70
    },
    {
      id: 2,
      name: "DOWNSTREAM",
      desc: "slow - calm - turbid",
      pos: new THREE.Vector3(0, -1.4, 22.0), // Lowland bed at Y = -1.4
      bedY: -1.4,
      rain: 4.0,        // Minimal rain in plains
      flow: 0.35,       // Calm baseflow: 0.35 m/s
      waterLevel: 1.25, // SAFE NORMAL ZONE (0.5 - 2.0m)
      alert: 0,         // Green normal lens
      spinSpeed: 0.11,
      color: 0x24363a,
      roughness: 0.26,
      alpha: 0.82,
      tipsCount: 20
    }
  ],
  // Office Station: on a riverside terrace set back from the water
  officePos: new THREE.Vector3(22.0, 1.2, 12.0),
  timeScale: 1.0,
  sirenAudioEnabled: true,
  packetAnimationsEnabled: true,
  rainParticlesEnabled: true,
  totalPacketsSent: 0,
  downstreamTimeToRiseHours: 2.19, // ~2 hours 11 mins
  downstreamPeakLevel: 4.28,       // Projected critical crest
  officeChannel: 0,               // 0: Tri-Split, 1: Up, 2: Mid, 3: Down, 4: Prediction
  isManualAlarmTesting: false
};

// Staff gauge zone definitions
const GAUGE_ZONES = [
  { name: "NORMAL", min: 0.5, max: 2.0, color: 0x46d17d, hex: "#46d17d", rgb: [0.27, 0.82, 0.49] },
  { name: "ALERT", min: 2.0, max: 3.0, color: 0xffb347, hex: "#ffb347", rgb: [1.0, 0.70, 0.28] },
  { name: "WARNING", min: 3.0, max: 4.0, color: 0xff874a, hex: "#ff874a", rgb: [1.0, 0.48, 0.25] },
  { name: "CRITICAL", min: 4.0, max: 5.0, color: 0xff6a5f, hex: "#ff6a5f", rgb: [1.0, 0.29, 0.26] }
];

// Three.js Core Variables
let scene, camera, renderer, controls;
let clock = new THREE.Clock();
let animTime = 0;

// Dynamic 3D Objects & Collections
let stationObjects = [];
let officeStationGroup = null;
let waterReachMeshes = []; // 3 distinct water surfaces
let riverBedMesh = null;
let rainParticleSystem = null;
let loraWavePackets = [];
let officeScreenCanvas, officeScreenCtx, officeScreenTexture;

// Raycasting & Interaction
let raycaster = new THREE.Raycaster();
let mouse = new THREE.Vector2();
let interactiveMeshes = [];
let hoveredMesh = null;
let knobRotationTarget = 0;
let billboardPins = [];
let sceneLabels = [];
let labelOcclusionRaycaster = new THREE.Raycaster();
let labelRayHits = [];
let labelCameraVector = new THREE.Vector3();
let cameraFrame = 0;
let guidedTourActive = false;
let guidedTourPaused = false;
let currentGuideStep = 0;
let currentStage = 0;
let stagePlayTimer = null;
let reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let sceneLabelsEnabled = true;
let cutawayPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
let modelMaterialStates = [];
let modelViewMode = "solid";
let explodedTargets = [];
let hardwareOutlineMaterial = null;
let fallbackCanvas = null;
let fallbackContext = null;
let fallbackViewMode = "overview";
let fallbackHitTargets = [];
let fallbackStartedAt = 0;
let fallbackDpr = 1;
let fallbackBackdropGradient = null;
let fallbackWaterGradient = null;
let fallbackHitStationTargets = [
  { type: "station", id: 0, x: 0, y: 0, width: 0, height: 0 },
  { type: "station", id: 1, x: 0, y: 0, width: 0, height: 0 },
  { type: "station", id: 2, x: 0, y: 0, width: 0, height: 0 }
];
let fallbackOfficeHitTarget = { type: "office", x: 0, y: 0, width: 0, height: 0 };

// Camera Navigation Target Interpolation
let isCameraTransitioning = false;
let camTransitionStartTime = 0;
let camTransitionDuration = 900;
let camStartPos = new THREE.Vector3();
let camEndPos = new THREE.Vector3();
let camStartLookAt = new THREE.Vector3();
let camEndLookAt = new THREE.Vector3();

// Audio Synthesizer (Web Audio API)
let audioCtx = null;
let sirenOscillator = null;
let sirenGain = null;
let isSirenSoundPlaying = false;
let sirenTestTimeout = null;

// ==============================================================================
// 1. INITIALIZATION & SCENE SETUP
// ==============================================================================
function init() {
  const container = document.getElementById("canvas-container");

  // Scene
  scene = new THREE.Scene();
  scene.background = null;

  // Camera: Positioned diagonally to see all 3 stations and the office in one panoramic river valley view
  camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 500);
  camera.position.set(38, 28, -32);

  // Try the preferred renderer first, then lower-cost context settings for constrained GPUs.
  if (createRenderer(container)) {
    createOrbitControls();
  } else {
    createFallbackScene(container);
    controls = createFallbackControls();
    showRendererWarning("This browser has WebGL disabled. The interactive illustrated river view is active; enable hardware acceleration and reload for full 3D.");
  }

  // OrbitControls: Unrestricted, responsive, never fights the user
  controls.target.set(2, 0.5, 2);

  // Lighting
  setupLighting();

  // Create Environment & Topography
  buildRiverTerrain();

  // Create 3 River Pole Stations (Upstream, Midstream, Downstream)
  buildRiverNetwork();

  // Create Office Base Station Device on Desk
  buildOfficeSetup();

  // Create LoRa RF Signal System
  setupLoRaTransmissionSystem();

  // Create Rain Weather Particles
  setupRainParticles();

  // Raycasting & Mouse Interaction Setup
  setupRaycastingEvents();

  // Initialize UI & Event Handlers
  setupUIHandlers();

  // Window Resize
  window.addEventListener("resize", onWindowResize);

  // Start Animation Loop
  animate();

  // Initial Telemetry Broadcast
  triggerLoRaPacketTransmission();
  setInterval(triggerLoRaPacketTransmission, 3500);
}

function createRenderer(container) {
  if (renderer) return true;
  const attempts = [
    { antialias: true, alpha: true, powerPreference: "high-performance" },
    { antialias: false, alpha: true, powerPreference: "low-power" },
    { antialias: false, alpha: false, powerPreference: "default" }
  ];

  for (let i = 0; i < attempts.length; i++) {
    try {
      renderer = new THREE.WebGLRenderer(attempts[i]);
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setClearColor(0x000000, attempts[i].alpha ? 0 : 1);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.outputEncoding = THREE.sRGBEncoding;
      if (!attempts[i].alpha) scene.background = new THREE.Color(0x0b1118);
      container.appendChild(renderer.domElement);
      renderer.domElement.addEventListener("webglcontextlost", (event) => {
        event.preventDefault();
        showRendererWarning("The 3D graphics context was interrupted. The simulation readings continue; retry the 3D view when the graphics device is ready.");
      });
      renderer.domElement.addEventListener("webglcontextrestored", () => {
        hideRendererWarning();
        renderer.setSize(window.innerWidth, window.innerHeight);
      });
      return true;
    } catch (error) {
      renderer = null;
      if (i === attempts.length - 1) {
        console.error("Could not initialize the Three.js renderer after reduced-cost retries.", error);
      }
    }
  }
  return false;
}

function createOrbitControls() {
  controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.95;
  controls.minDistance = 0.25;
  controls.maxDistance = 180;
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = 1.2;
  controls.panSpeed = 1.0;
  controls.target.set(2, 0.5, 2);
  controls.addEventListener("start", onOrbitStart);
}

function onOrbitStart() {
  isCameraTransitioning = false;
  if (guidedTourActive && !guidedTourPaused) {
    guidedTourPaused = true;
    document.getElementById("guide-panel").classList.add("paused");
    document.getElementById("guide-resume").hidden = false;
    document.getElementById("guide-copy").textContent = "Camera control paused the presentation. Resume the guide when you are ready.";
  }
}

function createFallbackControls() {
  return {
    target: new THREE.Vector3(2, 0.5, 2),
    addEventListener() {},
    update() {}
  };
}

function showRendererWarning(message) {
  const warning = document.getElementById("renderer-warning");
  if (!warning) return;
  document.getElementById("renderer-warning-copy").textContent = message;
  warning.hidden = false;
}

function hideRendererWarning() {
  document.getElementById("renderer-warning").hidden = true;
}

function createFallbackScene(container) {
  fallbackCanvas = document.createElement("canvas");
  fallbackCanvas.id = "river-fallback-canvas";
  fallbackCanvas.setAttribute("role", "img");
  fallbackCanvas.setAttribute("aria-label", "Illustrated simulated river monitoring network. Select a station or office receiver to inspect it.");
  fallbackCanvas.tabIndex = 0;
  fallbackContext = fallbackCanvas.getContext("2d");
  if (!fallbackContext) {
    showRendererWarning("This browser cannot create a WebGL or 2D canvas context. The simulation readings and controls remain available.");
    return;
  }
  container.appendChild(fallbackCanvas);
  fallbackStartedAt = performance.now();
  resizeFallbackCanvas();
  fallbackCanvas.addEventListener("pointerdown", onFallbackScenePointerDown);
  fallbackCanvas.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      inspectTarget("office");
    }
  });
  document.getElementById("renderer-warning-title").textContent = "Illustrated scene mode";
}

function resizeFallbackCanvas() {
  if (!fallbackCanvas || !fallbackContext) return;
  fallbackDpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const width = Math.max(1, Math.floor(window.innerWidth * fallbackDpr));
  const height = Math.max(1, Math.floor(window.innerHeight * fallbackDpr));
  if (fallbackCanvas.width !== width || fallbackCanvas.height !== height) {
    fallbackCanvas.width = width;
    fallbackCanvas.height = height;
  }
  fallbackContext.setTransform(fallbackDpr, 0, 0, fallbackDpr, 0, 0);
  const viewWidth = window.innerWidth;
  const viewHeight = window.innerHeight;
  fallbackBackdropGradient = fallbackContext.createRadialGradient(viewWidth * 0.69, viewHeight * 0.47, 10, viewWidth * 0.64, viewHeight * 0.48, Math.max(viewWidth, viewHeight) * 0.7);
  fallbackBackdropGradient.addColorStop(0, "#172331");
  fallbackBackdropGradient.addColorStop(0.58, "#0d141e");
  fallbackBackdropGradient.addColorStop(1, "#07090d");
  fallbackWaterGradient = fallbackContext.createLinearGradient(0, viewHeight * 0.42, 0, viewHeight * 0.78);
  fallbackWaterGradient.addColorStop(0, "rgba(43, 107, 113, .32)");
  fallbackWaterGradient.addColorStop(0.5, "rgba(34, 96, 103, .43)");
  fallbackWaterGradient.addColorStop(1, "rgba(22, 65, 75, .28)");
}

function drawFallbackScene() {
  if (!fallbackContext || !fallbackCanvas) return;
  const ctx = fallbackContext;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const elapsed = (performance.now() - fallbackStartedAt) / 1000;
  const maxRain = Math.max(SIM_CONFIG.stations[0].rain, SIM_CONFIG.stations[1].rain, SIM_CONFIG.stations[2].rain);

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = fallbackBackdropGradient;
  ctx.fillRect(0, 0, width, height);
  drawFallbackTerrain(ctx, width, height);

  fallbackHitTargets.length = 3;
  const view = fallbackViewMode;
  const overview = view === "overview" || view === "journey";
  const selectedStation = view === "upstream" ? 0 : view === "midstream" ? 1 : view === "downstream" ? 2 : -1;
  const compact = width < 600;
  const stationXs = overview
    ? [width * 0.48, width * 0.66, width * 0.82]
    : [width * 0.54, width * 0.70, width * 0.86];
  const stationY = compact ? height * 0.50 : height * 0.51;
  const officeX = width * (compact ? 0.82 : 0.91);
  const officeY = height * (compact ? 0.72 : 0.68);

  SIM_CONFIG.stations.forEach((station, index) => {
    const focus = selectedStation === index;
    const muted = selectedStation !== -1 && !focus;
    const x = focus ? width * (compact ? 0.68 : 0.68) : stationXs[index];
    const y = stationY + (index - 1) * (compact ? 34 : 24);
    const scale = focus ? (compact ? 0.88 : 1.12) : 0.78;
    drawFallbackStation(ctx, x, y, scale, station, index, elapsed, muted, maxRain);
    const target = fallbackHitStationTargets[index];
    target.x = x - 34 * scale;
    target.y = y - 116 * scale;
    target.width = 68 * scale;
    target.height = 128 * scale;
    fallbackHitTargets[index] = target;
  });

  const showOffice = overview || view.startsWith("office");
  const officeScale = view.startsWith("office") ? (compact ? 1.05 : 1.35) : (compact ? 0.58 : 0.67);
  if (showOffice) {
    drawFallbackOffice(ctx, officeX, officeY, officeScale, elapsed, view.startsWith("office"));
    fallbackOfficeHitTarget.x = officeX - 100 * officeScale;
    fallbackOfficeHitTarget.y = officeY - 94 * officeScale;
    fallbackOfficeHitTarget.width = 200 * officeScale;
    fallbackOfficeHitTarget.height = 112 * officeScale;
    fallbackHitTargets[3] = fallbackOfficeHitTarget;
    fallbackHitTargets.length = 4;
  }

  if (SIM_CONFIG.packetAnimationsEnabled) {
    drawFallbackPackets(ctx, stationXs, stationY, officeX, officeY - 55 * officeScale, elapsed, selectedStation);
  }
  if (SIM_CONFIG.rainParticlesEnabled && maxRain > 2) {
    drawFallbackRain(ctx, width, height, elapsed, maxRain);
  }
  drawFallbackSceneCaption(ctx, width, height, selectedStation);
}

function drawFallbackTerrain(ctx, width, height) {
  ctx.save();
  ctx.fillStyle = "rgba(57, 75, 79, .2)";
  ctx.beginPath();
  ctx.moveTo(width * 0.28, height * 0.42);
  ctx.lineTo(width * 0.96, height * 0.27);
  ctx.lineTo(width * 1.04, height * 0.77);
  ctx.lineTo(width * 0.27, height * 0.94);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(width * 0.24, height * 0.60);
  ctx.bezierCurveTo(width * 0.46, height * 0.38, width * 0.72, height * 0.71, width * 1.04, height * 0.48);
  ctx.lineTo(width * 1.04, height * 0.61);
  ctx.bezierCurveTo(width * 0.73, height * 0.83, width * 0.47, height * 0.50, width * 0.24, height * 0.73);
  ctx.closePath();
  ctx.fillStyle = fallbackWaterGradient;
  ctx.fill();
  ctx.strokeStyle = "rgba(79, 216, 232, .1)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(width * 0.31, height * 0.55);
  ctx.bezierCurveTo(width * 0.50, height * 0.40, width * 0.73, height * 0.68, width * 0.99, height * 0.49);
  ctx.strokeStyle = "rgba(141, 203, 202, .16)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function drawFallbackStation(ctx, x, y, scale, station, index, elapsed, muted, maxRain) {
  const zone = GAUGE_ZONES[station.alert];
  const poleTop = y - 105 * scale;
  const poleBottom = y;
  const alpha = muted ? 0.3 : 1;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "rgba(0,0,0,.24)";
  ctx.beginPath();
  ctx.ellipse(x, poleBottom + 3 * scale, 25 * scale, 7 * scale, -.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#707f85";
  ctx.beginPath();
  ctx.moveTo(x, poleBottom - 6 * scale);
  ctx.lineTo(x + 21 * scale, poleBottom);
  ctx.lineTo(x, poleBottom + 6 * scale);
  ctx.lineTo(x - 21 * scale, poleBottom);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "#87969d";
  ctx.lineWidth = 5 * scale;
  ctx.beginPath();
  ctx.moveTo(x, poleBottom - 3 * scale);
  ctx.lineTo(x, poleTop + 17 * scale);
  ctx.stroke();
  ctx.strokeStyle = "rgba(222,232,235,.38)";
  ctx.lineWidth = 1 * scale;
  ctx.beginPath();
  ctx.moveTo(x + 2 * scale, poleBottom - 4 * scale);
  ctx.lineTo(x + 2 * scale, poleTop + 18 * scale);
  ctx.stroke();

  const gaugeX = x - 4 * scale;
  const gaugeTop = poleBottom - 51 * scale;
  const gaugeHeight = 46 * scale;
  const gaugeBands = ["#ff6a5f", "#ff874a", "#ffb347", "#46d17d"];
  gaugeBands.forEach((color, band) => {
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha * 0.88;
    ctx.fillRect(gaugeX, gaugeTop + band * gaugeHeight / 4, 8 * scale, gaugeHeight / 4 + scale);
  });
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = "rgba(12,20,24,.82)";
  ctx.lineWidth = 1 * scale;
  for (let tick = 0; tick <= 8; tick++) {
    const tickY = gaugeTop + tick * gaugeHeight / 8;
    ctx.beginPath();
    ctx.moveTo(gaugeX, tickY);
    ctx.lineTo(gaugeX + (tick % 2 ? 3 : 5) * scale, tickY);
    ctx.stroke();
  }

  ctx.strokeStyle = "#93a1a7";
  ctx.lineWidth = 2 * scale;
  ctx.beginPath();
  ctx.moveTo(x, poleTop + 28 * scale);
  ctx.lineTo(x - 23 * scale, poleTop + 28 * scale);
  ctx.lineTo(x - 23 * scale, poleTop + 18 * scale);
  ctx.stroke();
  ctx.fillStyle = "#b8c5c8";
  ctx.beginPath();
  ctx.arc(x - 23 * scale, poleTop + 17 * scale, 6 * scale, Math.PI, 0);
  ctx.lineTo(x - 17 * scale, poleTop + 20 * scale);
  ctx.lineTo(x - 29 * scale, poleTop + 20 * scale);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#c8d1d4";
  ctx.fillRect(x - 8 * scale, poleTop + 44 * scale, 12 * scale, 13 * scale);
  ctx.fillStyle = "#4fd8e8";
  ctx.fillRect(x - 4 * scale, poleTop + 48 * scale, 4 * scale, 2 * scale);
  ctx.strokeStyle = "#b5c3c8";
  ctx.lineWidth = 1.5 * scale;
  ctx.beginPath();
  ctx.moveTo(x, poleTop + 13 * scale);
  ctx.lineTo(x, poleTop + 2 * scale);
  ctx.stroke();
  ctx.fillStyle = zone.hex;
  ctx.beginPath();
  ctx.arc(x, poleTop + 1 * scale, 4 * scale, 0, Math.PI * 2);
  ctx.fill();
  if (station.alert >= 2 && Math.sin(elapsed * 8) > 0) {
    ctx.beginPath();
    ctx.arc(x, poleTop + 1 * scale, 8 * scale, 0, Math.PI * 2);
    ctx.strokeStyle = `${zone.hex}88`;
    ctx.lineWidth = 1.4 * scale;
    ctx.stroke();
  }

  ctx.fillStyle = "rgba(6,12,17,.8)";
  ctx.strokeStyle = "rgba(211,229,234,.16)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x - 54 * scale, poleTop - 29 * scale, 108 * scale, 20 * scale, 5 * scale) : ctx.rect(x - 54 * scale, poleTop - 29 * scale, 108 * scale, 20 * scale);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#eaf1f3";
  ctx.font = `500 ${Math.max(9, 10 * scale)}px "IBM Plex Sans", sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(station.name, x, poleTop - 16 * scale);
  ctx.fillStyle = zone.hex;
  ctx.font = `500 ${Math.max(8, 8 * scale)}px "IBM Plex Mono", monospace`;
  ctx.fillText(`${station.waterLevel.toFixed(2)} m · ${zone.name}`, x, poleTop - 4 * scale);
  ctx.restore();
}

function drawFallbackOffice(ctx, x, y, scale, elapsed, focused) {
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,.22)";
  ctx.beginPath();
  ctx.ellipse(x, y + 13 * scale, 78 * scale, 16 * scale, -.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#505b61";
  ctx.beginPath();
  ctx.moveTo(x - 75 * scale, y);
  ctx.lineTo(x + 65 * scale, y - 10 * scale);
  ctx.lineTo(x + 81 * scale, y + 1 * scale);
  ctx.lineTo(x - 62 * scale, y + 13 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#384249";
  ctx.beginPath();
  ctx.moveTo(x - 62 * scale, y + 12 * scale);
  ctx.lineTo(x + 81 * scale, y);
  ctx.lineTo(x + 78 * scale, y + 21 * scale);
  ctx.lineTo(x - 60 * scale, y + 31 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#202a32";
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(x - 53 * scale, y - 75 * scale, 101 * scale, 64 * scale, 7 * scale) : ctx.rect(x - 53 * scale, y - 75 * scale, 101 * scale, 64 * scale);
  ctx.fill();
  ctx.strokeStyle = "rgba(164,189,198,.38)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "#071820";
  ctx.fillRect(x - 44 * scale, y - 67 * scale, 82 * scale, 42 * scale);
  ctx.strokeStyle = "#4fd8e8";
  ctx.globalAlpha = .7;
  ctx.beginPath();
  ctx.moveTo(x - 37 * scale, y - 54 * scale);
  ctx.lineTo(x + 31 * scale, y - 54 * scale);
  ctx.moveTo(x - 37 * scale, y - 43 * scale);
  ctx.lineTo(x + 8 * scale, y - 43 * scale);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#9ca9ad";
  ctx.fillRect(x - 14 * scale, y - 10 * scale, 29 * scale, 7 * scale);
  ctx.beginPath();
  ctx.arc(x + 34 * scale, y - 9 * scale, 5 * scale, 0, Math.PI * 2);
  ctx.fillStyle = "#68777e";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + 34 * scale, y - 10 * scale, 4 * scale, 0, Math.PI * 2);
  const maxAlert = Math.max(SIM_CONFIG.stations[0].alert, SIM_CONFIG.stations[1].alert, SIM_CONFIG.stations[2].alert);
  ctx.fillStyle = SIM_CONFIG.isManualAlarmTesting ? "#ff6a5f" : GAUGE_ZONES[maxAlert].hex;
  ctx.fill();
  ctx.strokeStyle = "#9aa7ad";
  ctx.lineWidth = 1.5 * scale;
  ctx.beginPath();
  ctx.moveTo(x + 42 * scale, y - 74 * scale);
  ctx.lineTo(x + 48 * scale, y - 103 * scale);
  ctx.stroke();
  ctx.fillStyle = "#d3dfe2";
  ctx.font = `500 ${Math.max(8, 9 * scale)}px "IBM Plex Sans", sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText(focused ? "OFFICE RECEIVER · CLICK KNOB / BEACON IN CONTROLS" : "OFFICE RECEIVER", x, y + 48 * scale);
  if (focused && Math.sin(elapsed * 5) > .3) {
    ctx.strokeStyle = "rgba(79,216,232,.4)";
    ctx.beginPath();
    ctx.ellipse(x, y - 39 * scale, 59 * scale, 48 * scale, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFallbackPackets(ctx, stationXs, stationY, officeX, officeY, elapsed, selectedStation) {
  ctx.save();
  SIM_CONFIG.stations.forEach((station, index) => {
    const startX = selectedStation === index ? window.innerWidth * .68 : stationXs[index];
    const startY = stationY - 95 + (index - 1) * 24;
    const progress = (elapsed * .22 + index * .31) % 1;
    const t = progress;
    const controlX = (startX + officeX) * .5;
    const controlY = Math.min(startY, officeY) - 46;
    const curveX = (1 - t) * (1 - t) * startX + 2 * (1 - t) * t * controlX + t * t * officeX;
    const curveY = (1 - t) * (1 - t) * startY + 2 * (1 - t) * t * controlY + t * t * officeY;
    ctx.beginPath();
    ctx.arc(curveX, curveY, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = "#4fd8e8";
    ctx.fill();
  });
  ctx.restore();
}

function drawFallbackRain(ctx, width, height, elapsed, rainRate) {
  const count = Math.min(42, Math.round(rainRate * .42));
  ctx.save();
  ctx.strokeStyle = "rgba(177,208,215,.3)";
  ctx.lineWidth = .8;
  for (let i = 0; i < count; i++) {
    const x = (i * 97 + elapsed * (18 + i % 7 * 3)) % width;
    const y = (i * 61 + elapsed * (65 + i % 9 * 5)) % height;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 3, y + 8);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFallbackSceneCaption(ctx, width, height, selectedStation) {
  const title = selectedStation >= 0 ? `${SIM_CONFIG.stations[selectedStation].name} STATION` : fallbackViewMode.startsWith("office") ? "OFFICE RECEIVER" : "LABO RIVER BASIN · SIMULATED MONITORING NETWORK";
  ctx.save();
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(207,222,227,.56)";
  ctx.font = "500 9px 'IBM Plex Mono', monospace";
  ctx.fillText(title, width - 25, height - 130);
  ctx.fillStyle = "rgba(79,216,232,.75)";
  ctx.fillRect(width - 131, height - 144, 5, 5);
  ctx.restore();
}

function onFallbackScenePointerDown(event) {
  const rect = fallbackCanvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  for (let i = fallbackHitTargets.length - 1; i >= 0; i--) {
    const hit = fallbackHitTargets[i];
    if (x < hit.x || x > hit.x + hit.width || y < hit.y || y > hit.y + hit.height) continue;
    if (hit.type === "station") {
      inspectTarget(["upstream", "midstream", "downstream"][hit.id]);
      switchCameraView(["upstream", "midstream", "downstream"][hit.id]);
    } else {
      inspectTarget("office");
      switchCameraView("office");
    }
    return;
  }
}

// Lighting Setup
function setupLighting() {
  const hemiLight = new THREE.HemisphereLight(0x849eaa, 0x11151b, 0.38);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xd9e8ed, 0.72);
  dirLight.position.set(25, 45, -20);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;
  dirLight.shadow.camera.near = 1;
  dirLight.shadow.camera.far = 160;
  dirLight.shadow.camera.left = -40;
  dirLight.shadow.camera.right = 40;
  dirLight.shadow.camera.top = 40;
  dirLight.shadow.camera.bottom = -40;
  dirLight.shadow.bias = -0.0005;
  scene.add(dirLight);

  const fillLight = new THREE.DirectionalLight(0x4fd8e8, 0.12);
  fillLight.position.set(-30, 20, 25);
  scene.add(fillLight);
}

// ==============================================================================
// 2. PROCEDURAL RIVER ENVIRONMENT (3 DISTINCT REACHES & WATER ELEVATIONS)
// ==============================================================================
function buildRiverTerrain() {
  const riverWidth = 14.0;
  const riverLength = 80.0;

  // Sloping Riverbed Geometry from Upstream Z=-40 to Downstream Z=+40
  const bedGeo = new THREE.PlaneGeometry(riverWidth + 16, riverLength, 48, 64);
  bedGeo.rotateX(-Math.PI / 2);

  const pos = bedGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);

    const distFromCenter = Math.abs(x);
    let y = 0;
    if (distFromCenter < riverWidth / 2) {
      // Natural parabolic channel
      y = -1.2 + Math.pow(distFromCenter / (riverWidth / 2), 2) * 1.0;
    } else {
      // River banks
      y = -0.2 + (distFromCenter - riverWidth / 2) * 0.45;
    }

    // Natural elevation decline from Upstream (z < 0) down to Downstream (z > 0)
    y += (-z / 40.0) * 0.8;
    pos.setY(i, y);
  }
  bedGeo.computeVertexNormals();

  const bedMat = new THREE.MeshStandardMaterial({
    color: 0x0b1115,
    roughness: 0.94,
    metalness: 0.03
  });
  riverBedMesh = new THREE.Mesh(bedGeo, bedMat);
  riverBedMesh.receiveShadow = true;
  scene.add(riverBedMesh);

  // 3 DISTINCT WATER SECTION REACHES:
  // 1. Upstream Reach: z = -38 to -11 (centered at z = -24.5, length 27m)
  // 2. Midstream Reach: z = -11 to +11 (centered at z = 0, length 22m)
  // 3. Downstream Reach: z = +11 to +38 (centered at z = +24.5, length 27m)
  const reachConfigs = [
    { name: "Upstream_Water", zCenter: -24.5, len: 27, cfg: SIM_CONFIG.stations[0] },
    { name: "Midstream_Water", zCenter: 0.0, len: 22, cfg: SIM_CONFIG.stations[1] },
    { name: "Downstream_Water", zCenter: 24.5, len: 27, cfg: SIM_CONFIG.stations[2] }
  ];

  waterReachMeshes = [];
  reachConfigs.forEach((rc) => {
    const wGeo = new THREE.PlaneGeometry(riverWidth - 0.4, rc.len, 24, 24);
    wGeo.rotateX(-Math.PI / 2);

    const wMat = new THREE.MeshStandardMaterial({
      color: rc.cfg.color,
      roughness: rc.cfg.roughness,
      metalness: 0.06,
      transparent: true,
      opacity: 0.84
    });

    const wMesh = new THREE.Mesh(wGeo, wMat);
    wMesh.position.set(0, rc.cfg.bedY + rc.cfg.waterLevel, rc.zCenter);
    wMesh.receiveShadow = true;
    scene.add(wMesh);

    waterReachMeshes.push({
      mesh: wMesh,
      cfg: rc.cfg
    });
  });

  // Connecting rapids/water chutes between the 3 elevation levels
  const chuteMat = new THREE.MeshStandardMaterial({ color: 0x3b8f98, roughness: 0.28, metalness: 0.08, transparent: true, opacity: 0.42 });
  [-11.0, 11.0].forEach((zChute) => {
    const chuteGeo = new THREE.PlaneGeometry(riverWidth - 0.8, 2.5, 12, 6);
    chuteGeo.rotateX(-Math.PI / 2.8);
    const chute = new THREE.Mesh(chuteGeo, chuteMat);
    chute.position.set(0, 1.8, zChute);
    scene.add(chute);
  });

  // Build Riverside Outpost Platform & Boulders
  createRiverBankDetails(riverWidth, riverLength);

}

function createRiverBankDetails(rw, rl) {
  // Elevated Wooden Platform on +X bank for the PDRRMO Office Device
  // Top floor at Y = 1.2
  const platGeo = new THREE.BoxGeometry(10, 1.2, 10);
  const platMat = new THREE.MeshStandardMaterial({ color: 0x252d35, roughness: 0.88 });
  const platform = new THREE.Mesh(platGeo, platMat);
  platform.position.set(22.0, 0.6, 12.0);
  platform.receiveShadow = true;
  platform.castShadow = true;
  scene.add(platform);

  // Natural Boulders along banks
  const rockGeo = new THREE.DodecahedronGeometry(0.7, 1);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x252c31, roughness: 0.95 });
  for (let i = 0; i < 28; i++) {
    const rock = new THREE.Mesh(rockGeo, rockMat);
    const side = (i % 2 === 0) ? 1 : -1;
    const x = side * (rw / 2 + 0.5 + Math.random() * 2.0);
    const z = -35 + i * 2.5 + (Math.random() - 0.5) * 1.5;
    rock.position.set(x, 0.4 + Math.random() * 0.4, z);
    rock.rotation.set(Math.random(), Math.random(), Math.random());
    const s = 0.5 + Math.random() * 0.9;
    rock.scale.set(s, s * 0.7, s);
    rock.receiveShadow = true;
    rock.castShadow = true;
    scene.add(rock);
  }
}

// ==============================================================================
// 3. PROCEDURAL POLE FALLBACK (used when a Blender GLB cannot be loaded)
// ==============================================================================
function buildRiverNetwork() {
  SIM_CONFIG.stations.forEach((cfg) => {
    const stationGroup = new THREE.Group();
    stationGroup.name = `Station_${cfg.name}`;
    stationGroup.userData.antennaTipPos = new THREE.Vector3(0, 8.42, 0.43);
    stationGroup.position.copy(cfg.pos);
    scene.add(stationGroup);

    // Add 3D Floating Station Pin Badge above the station
    createFloatingStationPin(cfg, stationGroup);

    stationObjects.push({
      group: stationGroup,
      cfg: cfg,
      modelRoot: null,
      propSpinner: null,
      bucketPivot: null,
      bucketAxis: "x", // The Blender tipping-bucket pivot rotates around X in glTF.
      sirenSpinner: null,
      alertLenses: [],
      strobeBeacon: null,
      alertPointLight: null,
      strobeLight: null,
      chargeLed: null
    });
  });

  loadPoleStationModels();
}

function loadPoleStationModels() {
  if (!THREE.GLTFLoader) {
    const error = new Error("Three.js GLTFLoader is unavailable.");
    console.error(error);
    stationObjects.forEach(attachProceduralStationFallback);
    showRendererWarning("The detailed pole model could not load; a simplified procedural model is being used.");
    return;
  }

  const loader = new THREE.GLTFLoader();
  stationObjects.forEach((station) => {
    const assetPath = `assets/poles/${station.cfg.name.toLowerCase()}-pole.glb`;
    loader.load(
      assetPath,
      (gltf) => {
        const model = gltf.scene;
        // GLTFLoader drops the dot in Blender's duplicate suffixes (for example, .001 becomes 001).
        const instanceSuffix = station.cfg.id ? String(station.cfg.id).padStart(3, "0") : "";
        const parts = {
          propSpinner: model.getObjectByName(`${station.cfg.name}_PropSpinner`),
          bucketPivot: model.getObjectByName(`${station.cfg.name}_TippingBucket`),
          sirenSpinner: model.getObjectByName(`${station.cfg.name}_SirenSpinner`),
          strobeBeacon: model.getObjectByName(`Mast_Light_Tube${instanceSuffix}`),
          chargeLed: model.getObjectByName(`Charge_LED${instanceSuffix}`),
          antennaTip: model.getObjectByName(`Antenna_Tip${instanceSuffix}`)
        };
        const missingParts = Object.entries(parts)
          .filter(([, object]) => !object)
          .map(([name]) => name);

        if (missingParts.length) {
          const error = new Error(`Pole model ${assetPath} is missing: ${missingParts.join(", ")}.`);
          console.error(error);
          attachProceduralStationFallback(station);
          showRendererWarning("A detailed pole model is incomplete; a simplified procedural model is being used.");
          return;
        }

        model.traverse((object) => {
          if (object.isMesh) {
            object.castShadow = true;
            object.receiveShadow = true;
          }
        });
        station.group.add(model);
        station.modelRoot = model;
        station.propSpinner = parts.propSpinner;
        station.bucketPivot = parts.bucketPivot;
        station.sirenSpinner = parts.sirenSpinner;
        station.strobeBeacon = parts.strobeBeacon;
        station.chargeLed = parts.chargeLed;
        station.group.userData.modelRoot = model;
        if (parts.strobeBeacon.material.emissive) {
          parts.strobeBeacon.material.emissive.setHex(GAUGE_ZONES[station.cfg.alert].color);
        }

        model.updateMatrixWorld(true);
        station.group.updateMatrixWorld(true);
        const antennaTipPosition = new THREE.Vector3();
        parts.antennaTip.getWorldPosition(antennaTipPosition);
        station.group.worldToLocal(antennaTipPosition);
        station.group.userData.antennaTipPos = antennaTipPosition;

        const lightPosition = new THREE.Vector3();
        parts.strobeBeacon.getWorldPosition(lightPosition);
        station.group.worldToLocal(lightPosition);
        station.alertPointLight = new THREE.PointLight(GAUGE_ZONES[station.cfg.alert].color, 0.25, 8);
        station.alertPointLight.position.copy(lightPosition);
        station.strobeLight = new THREE.PointLight(GAUGE_ZONES[station.cfg.alert].color, 0, 25);
        station.strobeLight.position.copy(lightPosition);
        station.group.add(station.alertPointLight, station.strobeLight);

        station.group.userData.propSpinner = station.propSpinner;
        station.group.userData.bucketPivot = station.bucketPivot;
        station.group.userData.sirenSpinner = station.sirenSpinner;
        station.group.userData.strobeBeacon = station.strobeBeacon;
        station.group.userData.chargeLed = station.chargeLed;
      },
      undefined,
      (error) => {
        console.error(`Failed to load pole model ${assetPath}.`, error);
        attachProceduralStationFallback(station);
        showRendererWarning("A detailed pole model could not load; a simplified procedural model is being used.");
      }
    );
  });
}

function attachProceduralStationFallback(station) {
  if (station.modelRoot) return;
  const fallback = createPoleStation(station.cfg);
  station.group.add(fallback);
  station.modelRoot = fallback;
  station.bucketAxis = "z";
  Object.assign(station, fallback.userData);
  station.group.userData = fallback.userData;
  station.group.userData.modelRoot = fallback;
}

function createFloatingStationPin(cfg, parentGroup) {
  const data = {
    type: "station_pin",
    stnId: cfg.id,
    title: `${cfg.name} station`,
    body: `Water ${cfg.waterLevel.toFixed(2)} m · Flow ${cfg.flow.toFixed(2)} m/s · Rain ${cfg.rain.toFixed(1)} mm/h`
  };
  const line = document.getElementById(["leader-up", "leader-mid", "leader-down"][cfg.id]);
  const label = createSceneLabel({
    id: `label-${cfg.id}`,
    title: `${cfg.name.charAt(0)}${cfg.name.slice(1).toLowerCase()} station`,
    subtitle: `LVL ${cfg.waterLevel.toFixed(2)} m · ${GAUGE_ZONES[cfg.alert].name}`,
    data,
    parent: parentGroup,
    position: new THREE.Vector3(1.7, 10.2, 0),
    line
  });
  cfg.sceneLabel = label;
}

function createSceneLabel(options) {
  const element = document.createElement("button");
  element.type = "button";
  element.id = options.id;
  element.className = "scene-label";
  const title = document.createElement("strong");
  const subtitle = document.createElement("small");
  title.textContent = options.title;
  subtitle.textContent = options.subtitle;
  element.append(title, subtitle);
  element.addEventListener("click", () => onInteractiveObjectClicked(options.data));
  document.getElementById("scene-labels").appendChild(element);
  const item = {
    element,
    title,
    subtitle,
    parent: options.parent,
    localPosition: options.position,
    worldPosition: new THREE.Vector3(),
    projected: new THREE.Vector3(),
    line: options.line,
    data: options.data,
    visible: false
  };
  sceneLabels.push(item);
  return item;
}

function addHardwareOutline(mesh) {
  if (!hardwareOutlineMaterial) {
    hardwareOutlineMaterial = new THREE.LineBasicMaterial({
      color: 0x4fd8e8,
      transparent: true,
      opacity: 0.2,
      depthWrite: false
    });
  }
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 28), hardwareOutlineMaterial);
  mesh.add(outline);
}

function updateSceneLabels() {
  if (!sceneLabels.length) return;
  if (!renderer) {
    document.getElementById("scene-labels").style.display = "none";
    return;
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  const shouldCheckOcclusion = (cameraFrame++ % 8) === 0;
  const labelsRoot = document.getElementById("scene-labels");

  sceneLabels.forEach((item) => {
    item.worldPosition.copy(item.localPosition);
    item.parent.localToWorld(item.worldPosition);
    item.projected.copy(item.worldPosition).project(camera);
    const x = (item.projected.x * 0.5 + 0.5) * width;
    const y = (-item.projected.y * 0.5 + 0.5) * height;
    const onScreen = sceneLabelsEnabled && item.projected.z > -1 && item.projected.z < 1 &&
      x > 0 && x < width && y > 0 && y < height;
    if (onScreen && shouldCheckOcclusion && riverBedMesh) {
      labelCameraVector.subVectors(item.worldPosition, camera.position);
      const distance = labelCameraVector.length();
      labelCameraVector.normalize();
      labelOcclusionRaycaster.set(camera.position, labelCameraVector);
      labelOcclusionRaycaster.far = Math.max(0, distance - 0.35);
      labelRayHits.length = 0;
      labelOcclusionRaycaster.intersectObject(riverBedMesh, false, labelRayHits);
      item.occluded = labelRayHits.length > 0;
    }

    const show = onScreen && !item.occluded;
    item.element.style.display = show ? "grid" : "none";
    item.visible = show;
    if (!show || !item.line) {
      if (item.line) item.line.style.display = "none";
      return;
    }

    item.element.style.left = `${x + 14}px`;
    item.element.style.top = `${y - 18}px`;
    item.line.style.display = "block";
    item.line.setAttribute("x1", `${x}`);
    item.line.setAttribute("y1", `${y}`);
    item.line.setAttribute("x2", `${x + 14}`);
    item.line.setAttribute("y2", `${y - 5}`);
  });
  labelsRoot.style.display = sceneLabelsEnabled ? "block" : "none";
}

function createPoleStation(cfg) {
  const root = new THREE.Group();
  root.name = `Station_${cfg.name}`;

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x89969d, metalness: 0.78, roughness: 0.38 });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e2329, metalness: 0.8, roughness: 0.4 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.35 });
  const batteryMat = new THREE.MeshStandardMaterial({ color: 0x1f242b, roughness: 0.5 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.3 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xffb347, roughness: 0.4 });
  const blackRubber = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.8 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x71717a, roughness: 0.95 });
  const propMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.4, roughness: 0.3 });
  const sensorMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.85, roughness: 0.3 });
  const guardMat = new THREE.MeshStandardMaterial({ color: 0xcfd8dc, metalness: 0.95, roughness: 0.25 });
  const sirenRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, metalness: 0.5, roughness: 0.3 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xcceeff,
    transparent: true,
    opacity: 0.25,
    roughness: 0.05,
    transmission: 0.9
  });

  const solarCanvas = document.createElement("canvas");
  solarCanvas.width = 128;
  solarCanvas.height = 128;
  const sctx = solarCanvas.getContext("2d");
  sctx.fillStyle = "#0c1e3d";
  sctx.fillRect(0, 0, 128, 128);
  sctx.strokeStyle = "#1d4ed8";
  sctx.lineWidth = 2;
  for (let i = 0; i < 128; i += 16) {
    sctx.strokeRect(i, 0, 16, 128);
    sctx.strokeRect(0, i, 128, 16);
  }
  const solarTex = new THREE.CanvasTexture(solarCanvas);
  const solarCellMat = new THREE.MeshStandardMaterial({ map: solarTex, metalness: 0.4, roughness: 0.18 });

  // 1. Concrete Footing (1.10 x 1.10 x 0.40 at z=0.20)
  const footing = new THREE.Mesh(new THREE.BoxGeometry(1.10, 0.40, 1.10), concreteMat);
  footing.position.set(0, 0.20, 0);
  footing.receiveShadow = true;
  root.add(footing);

  // 2. Base Plate (0.56 x 0.56 x 0.03 at z=0.415)
  const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.03, 0.56), steelMat);
  basePlate.position.set(0, 0.415, 0);
  root.add(basePlate);

  // Anchor bolts & nuts
  [ [1, 1], [1, -1], [-1, 1], [-1, -1] ].forEach(([sx, sz]) => {
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.10, 12), darkSteelMat);
    bolt.position.set(0.22 * sx, 0.48, 0.22 * sz);
    root.add(bolt);

    const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.03, 6), darkSteelMat);
    nut.position.set(0.22 * sx, 0.445, 0.22 * sz);
    root.add(nut);
  });

  // 4 Gusset Ribs
  [45, 135, 225, 315].forEach((deg) => {
    const rad = THREE.MathUtils.degToRad(deg);
    const shape = new THREE.Shape();
    shape.moveTo(0.12, 0.43);
    shape.lineTo(0.55, 0.43);
    shape.lineTo(0.12, 1.40);
    shape.closePath();

    const extrudeSettings = { depth: 0.035, bevelEnabled: false };
    const gussetGeo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
    gussetGeo.center();
    const gussetMesh = new THREE.Mesh(gussetGeo, steelMat);
    gussetMesh.position.set(Math.cos(rad) * 0.32, 0.915, Math.sin(rad) * 0.32);
    gussetMesh.rotation.y = -rad + Math.PI / 2;
    root.add(gussetMesh);
  });

  // Lower Mast (radius 0.13, height 1.60 from y=0.4 -> 2.0)
  const lowerMast = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.60, 32), steelMat);
  lowerMast.position.set(0, 1.20, 0);
  lowerMast.castShadow = true;
  root.add(lowerMast);

  const collarGeo = new THREE.TorusGeometry(0.142, 0.02, 12, 32);
  collarGeo.rotateX(Math.PI / 2);
  const collar = new THREE.Mesh(collarGeo, darkSteelMat);
  collar.position.set(0, 0.45, 0);
  root.add(collar);

  // Mast Taper (radius 0.13 -> 0.09, height 0.20 from y=2.0 -> 2.2)
  const taperGeo = new THREE.CylinderGeometry(0.09, 0.13, 0.20, 32);
  const taper = new THREE.Mesh(taperGeo, steelMat);
  taper.position.set(0, 2.10, 0);
  root.add(taper);

  // Main Mast (radius 0.09, height 3.60 from y=2.2 -> 5.8)
  const mainMast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.60, 32), steelMat);
  mainMast.position.set(0, 4.00, 0);
  mainMast.castShadow = true;
  root.add(mainMast);
  addHardwareOutline(mainMast);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.03, 32), steelMat);
  cap.position.set(0, 5.815, 0);
  root.add(cap);

  // 3. Integrated color-banded staff gauge on the lower mast
  root.add(createStaffGaugeSleeve());

  // 4. Data Logger (Front -Z side) & Battery Box (+Z)
  const boxZ = 2.70;
  const off = 0.19;

  const loggerBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.16), whiteMat);
  loggerBox.position.set(0, boxZ, -off);
  loggerBox.castShadow = true;
  root.add(loggerBox);

  const logoPlate = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.01, 16), blueMat);
  logoPlate.rotation.x = Math.PI / 2;
  logoPlate.position.set(0, boxZ + 0.02, -off - 0.085);
  root.add(logoPlate);

  [-0.08, 0, 0.08].forEach((x) => {
    const gland = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.05, 12), blackRubber);
    gland.position.set(x, boxZ - 0.235, -off);
    root.add(gland);
  });

  const batteryBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.16), batteryMat);
  batteryBox.position.set(0, boxZ, off);
  batteryBox.castShadow = true;
  root.add(batteryBox);

  const warnPlate = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.06, 0.005), yellowMat);
  warnPlate.position.set(0, boxZ, off + 0.0825);
  root.add(warnPlate);

  const chargeLedMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const chargeLed = new THREE.Mesh(new THREE.SphereGeometry(0.015, 12, 12), chargeLedMat);
  chargeLed.position.set(0.09, boxZ + 0.14, off + 0.0825);
  root.add(chargeLed);

  [-0.14, 0.14].forEach((dy) => {
    const clampTorus = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.012, 8, 24), darkSteelMat);
    clampTorus.rotation.x = Math.PI / 2;
    clampTorus.position.set(0, boxZ + dy, 0);
    root.add(clampTorus);
  });

  // 5. LoRa RF Telemetry Antenna (-Z side, height 4.30)
  const antY = 4.30;
  const antArm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 12), steelMat);
  antArm.rotation.x = Math.PI / 2;
  antArm.position.set(0, antY, -0.23);
  root.add(antArm);

  const antBase = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.06, 12), blackRubber);
  antBase.position.set(0, antY + 0.03, -0.37);
  root.add(antBase);

  const antWhip = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.90, 12), darkSteelMat);
  antWhip.position.set(0, antY + 0.51, -0.37);
  root.add(antWhip);

  const antTip = new THREE.Mesh(new THREE.SphereGeometry(0.014, 12, 12), blackRubber);
  antTip.position.set(0, antY + 0.96, -0.37);
  root.add(antTip);

  root.userData.antennaTipPos = new THREE.Vector3(0, antY + 0.96, -0.37);

  // 6. Solar Panel (-X side at y=4.00, tilted 30 deg)
  const spY = 4.00;
  const tilt = THREE.MathUtils.degToRad(-30);
  const solArm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.50, 12), steelMat);
  solArm.rotation.z = Math.PI / 2;
  solArm.position.set(-0.34, spY - 0.05, 0);
  root.add(solArm);

  const solFrame = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.04, 0.60), darkSteelMat);
  solFrame.position.set(-0.85, spY, 0);
  solFrame.rotation.x = tilt;
  root.add(solFrame);

  const solPanel = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.042, 0.56), solarCellMat);
  solPanel.position.set(-0.85, spY + 0.005, 0);
  solPanel.rotation.x = tilt;
  root.add(solPanel);

  // 7. Water Level Sensor (submerged at y=1.30, -Z side)
  const lvlY = 1.30;
  const lvlSensor = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.34, 16), sensorMat);
  lvlSensor.position.set(0, lvlY, -0.22);
  root.add(lvlSensor);

  const lvlTip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 16), blackRubber);
  lvlTip.position.set(0, lvlY - 0.195, -0.22);
  root.add(lvlTip);

  // 8. Flow Sensor + Hydro Generator & Propeller (y=0.85)
  const fz = 0.85;
  const flowArm = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 12), steelMat);
  flowArm.rotation.x = Math.PI / 2;
  flowArm.position.set(0, fz, -0.22);
  root.add(flowArm);

  const genHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.20, 16), sensorMat);
  genHousing.rotation.x = Math.PI / 2;
  genHousing.position.set(0, fz, -0.36);
  root.add(genHousing);

  const genBand = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.02, 16), blueMat);
  genBand.rotation.x = Math.PI / 2;
  genBand.position.set(0, fz, -0.30);
  root.add(genBand);

  // Rotating Propeller Spinner Group
  const propSpinner = new THREE.Group();
  propSpinner.position.set(0, fz, -0.52);
  root.add(propSpinner);

  const propHub = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.09, 16), propMat);
  propHub.rotation.x = -Math.PI / 2;
  propSpinner.add(propHub);

  for (let i = 0; i < 4; i++) {
    const angle = i * (Math.PI / 2);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, 0.008), propMat);
    blade.position.set((0.11 / 2) * Math.cos(angle), (0.11 / 2) * Math.sin(angle), 0.02);
    blade.rotation.z = angle;
    blade.rotation.y = THREE.MathUtils.degToRad(30);
    propSpinner.add(blade);
  }

  // Debris Guard Shroud & Cage
  const ductGeo = new THREE.CylinderGeometry(0.145, 0.145, 0.16, 24, 1, true);
  ductGeo.rotateX(Math.PI / 2);
  const duct = new THREE.Mesh(ductGeo, guardMat);
  duct.position.set(0, fz, -0.52);
  root.add(duct);

  const noseTip = new THREE.Vector3(0, fz, -0.82);
  const noseSphere = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 12), guardMat);
  noseSphere.position.copy(noseTip);
  root.add(noseSphere);

  const cageRingGeo = new THREE.TorusGeometry(0.145, 0.006, 8, 24);
  cageRingGeo.rotateX(Math.PI / 2);
  const cageRing = new THREE.Mesh(cageRingGeo, guardMat);
  cageRing.position.set(0, fz, -0.60);
  root.add(cageRing);

  for (let i = 0; i < 8; i++) {
    const a = i * (Math.PI / 4);
    const p1 = new THREE.Vector3(0.145 * Math.cos(a), fz + 0.145 * Math.sin(a), -0.60);
    const barGeo = new THREE.CylinderGeometry(0.005, 0.005, p1.distanceTo(noseTip), 6);
    const bar = new THREE.Mesh(barGeo, guardMat);
    bar.position.copy(p1.clone().add(noseTip).multiplyScalar(0.5));
    bar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), noseTip.clone().sub(p1).normalize());
    root.add(bar);
  }

  // 9. Tipping-Bucket Rain Gauge (+Z side boom at y=4.90)
  const rz = 4.90;
  const ry = 0.95;

  const rainBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.05, 12), steelMat);
  rainBoom.rotation.x = Math.PI / 2;
  rainBoom.position.set(0, rz, 0.615);
  root.add(rainBoom);

  const braceGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.95, 8);
  const brace = new THREE.Mesh(braceGeo, steelMat);
  brace.position.set(0, rz - 0.28, 0.47);
  brace.rotation.x = Math.PI / 4.5;
  root.add(brace);

  const rainBase = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.03, 24), steelMat);
  rainBase.position.set(0, rz + 0.045, ry);
  root.add(rainBase);

  const rainGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.34, 24), glassMat);
  rainGlass.position.set(0, rz + 0.23, ry);
  root.add(rainGlass);

  const rainFunnel = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.14, 24, 1, true), whiteMat);
  rainFunnel.rotation.x = Math.PI;
  rainFunnel.position.set(0, rz + 0.475, ry);
  root.add(rainFunnel);

  const rainRim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.01, 8, 24), steelMat);
  rainRim.rotation.x = Math.PI / 2;
  rainRim.position.set(0, rz + 0.545, ry);
  root.add(rainRim);

  const bucketPivot = new THREE.Group();
  bucketPivot.position.set(0, rz + 0.18, ry);
  root.add(bucketPivot);

  const bucketAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.30, 8), steelMat);
  bucketAxle.rotation.z = Math.PI / 2;
  bucketPivot.add(bucketAxle);

  const bucketDivider = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.10, 0.012), darkSteelMat);
  bucketPivot.add(bucketDivider);

  [-1, 1].forEach((s) => {
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.012, 0.085), blueMat);
    tray.position.set(0, -0.045, 0.04 * s);
    tray.rotation.x = THREE.MathUtils.degToRad(35) * -s;
    bucketPivot.add(tray);
  });

  // 10. TOP: Siren + 4-Lens Signal Stack + Strobe Beacon
  const sirenY = 5.50;
  const sirenMount = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 16), darkSteelMat);
  sirenMount.position.set(0, sirenY - 0.16, 0);
  root.add(sirenMount);

  const sirenSpinner = new THREE.Group();
  sirenSpinner.position.set(0, sirenY, 0);
  root.add(sirenSpinner);

  const sirenHub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 16), darkSteelMat);
  sirenSpinner.add(sirenHub);

  for (let i = 0; i < 4; i++) {
    const a = i * (Math.PI / 2);
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.30, 16), sirenRedMat);
    horn.rotation.z = -Math.PI / 2;
    horn.rotation.y = a;
    horn.position.set(0.30 * Math.cos(a), 0, 0.30 * Math.sin(a));
    sirenSpinner.add(horn);
  }

  const alertLenses = [];
  const stackBase = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 24), darkSteelMat);
  stackBase.position.set(0, 5.83, 0);
  root.add(stackBase);

  GAUGE_ZONES.forEach((zone, i) => {
    const ly = 5.86 + 0.08 + 0.16 * i;
    const lensMat = new THREE.MeshStandardMaterial({
      color: zone.color,
      emissive: zone.color,
      emissiveIntensity: 0.2,
      roughness: 0.25
    });
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.14, 24), lensMat);
    lens.position.set(0, ly, 0);
    root.add(lens);
    alertLenses.push(lens);

    const sep = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.02, 24), darkSteelMat);
    sep.position.set(0, ly + 0.08, 0);
    root.add(sep);
  });

  const strobeBase = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.02, 24), darkSteelMat);
  strobeBase.position.set(0, 6.51, 0);
  root.add(strobeBase);

  const strobeMat = new THREE.MeshStandardMaterial({
    color: 0xff3300,
    emissive: 0xff2200,
    emissiveIntensity: 0.3,
    roughness: 0.1
  });
  const strobeBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 16), strobeMat);
  strobeBeacon.position.set(0, 6.62, 0);
  root.add(strobeBeacon);

  const alertPointLight = new THREE.PointLight(0x46d17d, 0.25, 8);
  alertPointLight.position.set(0, 6.0, 0);
  root.add(alertPointLight);

  const strobeLight = new THREE.PointLight(0xff2200, 0.0, 25);
  strobeLight.position.set(0, 6.62, 0);
  root.add(strobeLight);

  root.userData = {
    propSpinner,
    bucketPivot,
    sirenSpinner,
    alertLenses,
    strobeBeacon,
    alertPointLight,
    strobeLight,
    chargeLed,
    antennaTipPos: new THREE.Vector3(0, antY + 0.96, -0.37)
  };

  return root;
}

function createStaffGaugeSleeve() {
  const gaugeGroup = new THREE.Group();
  const gaugeMin = 0.5;
  const gaugeMax = 5.0;
  const gaugeBottom = 0.5;
  const gaugeHeight = 4.5;
  const yForLevel = (level) => gaugeBottom + ((level - gaugeMin) / (gaugeMax - gaugeMin)) * gaugeHeight;
  const zones = [
    { min: 0.5, max: 2.0, color: 0x46d17d },
    { min: 2.0, max: 3.0, color: 0xffb347 },
    { min: 3.0, max: 4.0, color: 0xff874a },
    { min: 4.0, max: 5.0, color: 0xff6a5f }
  ];

  zones.forEach((zone) => {
    const bottom = yForLevel(zone.min);
    const top = yForLevel(zone.max);
    const sleeve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.137, 0.137, top - bottom + 0.004, 32),
      new THREE.MeshStandardMaterial({ color: zone.color, roughness: 0.52 })
    );
    sleeve.position.y = (bottom + top) / 2;
    sleeve.castShadow = true;
    gaugeGroup.add(sleeve);
  });

  const tickMaterial = new THREE.MeshStandardMaterial({ color: 0x172126, roughness: 0.65 });
  for (let level = gaugeMin; level <= gaugeMax; level += 0.5) {
    const major = Number.isInteger(level);
    const tick = new THREE.Mesh(
      new THREE.BoxGeometry(major ? 0.11 : 0.065, 0.024, 0.022),
      tickMaterial
    );
    tick.position.set(0, yForLevel(level), -0.15);
    gaugeGroup.add(tick);
  }

  return gaugeGroup;
}

// ==============================================================================
// 4. 3D OFFICE MONITORING DEVICE (Blender GLB with procedural fallback)
// ==============================================================================
function buildOfficeSetup() {
  officeStationGroup = new THREE.Group();
  officeStationGroup.position.copy(SIM_CONFIG.officePos);
  // Sits on terrace floor at Y = 1.2, faces -X towards river
  officeStationGroup.rotation.y = -Math.PI / 2;
  scene.add(officeStationGroup);

  // Floating Station Pin for Office
  createOfficeStationPin(officeStationGroup);

  const deskMat = new THREE.MeshStandardMaterial({ color: 0x54331d, roughness: 0.65 });
  const deskEdgeMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.5, roughness: 0.4 });
  const caseMat = new THREE.MeshStandardMaterial({ color: 0x13171f, roughness: 0.38 });
  const bezelMat = new THREE.MeshStandardMaterial({ color: 0x3f4652, metalness: 0.8, roughness: 0.28 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x090a0d, roughness: 0.85 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x8b95a5, metalness: 0.85, roughness: 0.25 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xff6a5f, emissive: 0xff6a5f, emissiveIntensity: 0.8 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xeef2f6, roughness: 0.35 });

  const fallbackDeviceGroup = new THREE.Group();
  fallbackDeviceGroup.name = "ProceduralOfficeDeviceFallback";
  officeStationGroup.add(fallbackDeviceGroup);

  // 1. Table / Desk (1.65 x 0.82 x 0.76)
  const deskH = 0.76;
  const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.07, 0.82), deskMat);
  tableTop.position.set(0, deskH, 0);
  tableTop.receiveShadow = true;
  tableTop.castShadow = true;
  officeStationGroup.add(tableTop);

  const tableFrontEdge = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.045, 0.025), deskEdgeMat);
  tableFrontEdge.position.set(0, deskH, -0.82 / 2 - 0.005);
  officeStationGroup.add(tableFrontEdge);

  [-1, 1].forEach((sx) => {
    [-1, 1].forEach((sz) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.065, deskH - 0.06, 0.065), deskEdgeMat);
      leg.position.set(sx * (1.65 / 2 - 0.08), (deskH - 0.06) / 2, sz * (0.82 / 2 - 0.08));
      leg.castShadow = true;
      officeStationGroup.add(leg);
    });
  });

  // 2. Tabletop PDRRMO Monitoring Device
  const deviceW = 0.98, deviceD = 0.36, deviceH = 0.25;
  const deviceZ = deskH + 0.07 + deviceH / 2;

  const mainCase = new THREE.Mesh(new THREE.BoxGeometry(deviceW, deviceH, deviceD), caseMat);
  mainCase.position.set(0, deviceZ, 0);
  mainCase.castShadow = true;
  fallbackDeviceGroup.add(mainCase);
  addHardwareOutline(mainCase);

  [-1, 1].forEach((sx) => {
    [-1, 1].forEach((sz) => {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.025, 0.075), rubberMat);
      foot.position.set(sx * (deviceW / 2 - 0.09), deskH + 0.045, sz * (deviceD / 2 - 0.07));
      fallbackDeviceGroup.add(foot);
    });
  });

  // 3. Screen Bezel & Dynamic LCD Canvas Display
  const screenW = 0.73, screenH = 0.175;
  const frontZ = -deviceD / 2 - 0.006;

  const screenBezel = new THREE.Mesh(new THREE.BoxGeometry(screenW + 0.035, screenH + 0.035, 0.014), bezelMat);
  screenBezel.position.set(0, deviceZ + 0.015, frontZ);
  fallbackDeviceGroup.add(screenBezel);

  // HTML5 Canvas for the Physical 3D Device Screen
  officeScreenCanvas = document.createElement("canvas");
  officeScreenCanvas.width = 2048;
  officeScreenCanvas.height = 384;
  officeScreenCtx = officeScreenCanvas.getContext("2d");

  officeScreenTexture = new THREE.CanvasTexture(officeScreenCanvas);
  officeScreenTexture.anisotropy = 4;

  const screenMat = new THREE.MeshBasicMaterial({
    map: officeScreenTexture,
    color: 0xffffff
  });

  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenH), screenMat);
  screenMesh.position.set(0, deviceZ + 0.015, frontZ - 0.012);
  screenMesh.rotation.y = Math.PI;
  fallbackDeviceGroup.add(screenMesh);

  screenMesh.userData = {
    type: "screen",
    title: "🖥️ PDRRMO LCD Screen",
    body: "Click to cycle display modes (Tri-Split, Station Focus, Prediction)"
  };
  interactiveMeshes.push(screenMesh);

  // 4. Status LEDs on Left of Screen (Green, Yellow, Red)
  const ledX = -deviceW / 2 + 0.045;
  const ledMats = [
    new THREE.MeshBasicMaterial({ color: 0x46d17d }),
    new THREE.MeshBasicMaterial({ color: 0xffb347 }),
    new THREE.MeshBasicMaterial({ color: 0xff6a5f })
  ];

  officeStationGroup.userData.officeLeds = [];
  ledMats.forEach((mat, i) => {
    const ly = deviceZ + 0.015 + 0.052 - i * 0.048;
    const lBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.006, 16), metalMat);
    lBezel.rotation.x = Math.PI / 2;
    lBezel.position.set(ledX, ly, frontZ - 0.004);
    fallbackDeviceGroup.add(lBezel);

    const ledSphere = new THREE.Mesh(new THREE.SphereGeometry(0.007, 12, 12), mat);
    ledSphere.position.set(ledX, ly, frontZ - 0.009);
    fallbackDeviceGroup.add(ledSphere);
    officeStationGroup.userData.officeLeds.push(ledSphere);
  });

  // 5. Speaker Grille (4 rows x 3 columns) on Right
  const speakerX = deviceW / 2 - 0.055;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.004, 12), metalMat);
      hole.rotation.x = Math.PI / 2;
      hole.position.set(speakerX + (c - 1) * 0.012, deviceZ + 0.04 - r * 0.014, frontZ - 0.004);
      fallbackDeviceGroup.add(hole);
    }
  }

  // 6. Channel Selector Knob beneath grille
  const knobY = deviceZ - 0.05;
  const knobBase = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.010, 16), bezelMat);
  knobBase.rotation.x = Math.PI / 2;
  knobBase.position.set(speakerX, knobY, frontZ - 0.006);
  fallbackDeviceGroup.add(knobBase);

  const knobGroup = new THREE.Group();
  knobGroup.position.set(speakerX, knobY, frontZ - 0.016);
  fallbackDeviceGroup.add(knobGroup);

  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.02, 16), caseMat);
  knob.rotation.x = Math.PI / 2;
  knobGroup.add(knob);

  const knobNotch = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.01, 0.012), whiteMat);
  knobNotch.position.set(0, 0.008, -0.01);
  knobGroup.add(knobNotch);

  knobGroup.userData = {
    type: "knob",
    title: "🎛️ Rotary Channel Knob",
    body: "Click to turn 45° and switch active channel (CH 1..5)"
  };
  interactiveMeshes.push(knob);
  knob.userData = knobGroup.userData;
  officeStationGroup.userData.knobGroup = knobGroup;

  // 7. Warning Beacon on Top-Right of Case
  const beaconX = deviceW / 2 - 0.075;
  const beaconY = deviceZ + deviceH / 2 + 0.012;
  const beaconBase = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.018, 16), caseMat);
  beaconBase.position.set(beaconX, beaconY, 0);
  fallbackDeviceGroup.add(beaconBase);

  const beaconDome = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 16), redMat);
  beaconDome.position.set(beaconX, beaconY + 0.018, 0);
  fallbackDeviceGroup.add(beaconDome);
  officeStationGroup.userData.beaconDome = beaconDome;

  beaconDome.userData = {
    type: "beacon",
    title: "🚨 Emergency Warning Beacon",
    body: "Click to test disaster warning siren and flashing beacon"
  };
  interactiveMeshes.push(beaconDome);

  const beaconLight = new THREE.PointLight(0xef4444, 0.0, 6);
  beaconLight.position.set(beaconX, beaconY + 0.03, 0);
  fallbackDeviceGroup.add(beaconLight);
  officeStationGroup.userData.beaconLight = beaconLight;

  officeStationGroup.userData.radioTargetPos = new THREE.Vector3(0, deviceZ + deviceH / 2, 0);
  officeStationGroup.userData.proceduralDeviceGroup = fallbackDeviceGroup;
  loadOfficeDeviceModel(fallbackDeviceGroup);
}

function loadOfficeDeviceModel(fallbackDeviceGroup) {
  if (!THREE.GLTFLoader) {
    const error = new Error("Three.js GLTFLoader is unavailable for the office device model.");
    console.error(error);
    showRendererWarning("The detailed office device could not load; a simplified procedural model is being used.");
    return;
  }

  const loader = new THREE.GLTFLoader();
  const assetPath = "assets/office/office-device.glb";
  loader.load(
    assetPath,
    (gltf) => {
      const model = gltf.scene;
      const display = model.getObjectByName("Screen_Active_Display");
      const knob = model.getObjectByName("Channel_Knob");
      const beacon = model.getObjectByName("Warning_Beacon_Red_Dome");
      const caseBody = model.getObjectByName("Device_Main_Case");
      const leds = [0, 1, 2].map((index) => model.getObjectByName(`Status_LED_${index}`));
      const missingParts = [
        ["active display", display],
        ["channel knob", knob],
        ["warning beacon", beacon],
        ["main case", caseBody]
      ].filter(([, object]) => !object).map(([name]) => name);

      if (missingParts.length) {
        const error = new Error(`Office model ${assetPath} is missing: ${missingParts.join(", ")}.`);
        console.error(error);
        showRendererWarning("The detailed office device is incomplete; a simplified procedural model is being used.");
        return;
      }

      model.name = "ImportedOfficeDevice";
      model.rotation.y = Math.PI;
      model.position.z = 0.665;
      model.traverse((object) => {
        if (object.isMesh) {
          object.castShadow = true;
          object.receiveShadow = true;
        }
      });

      display.visible = false;
      const screenMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.698, 0.131),
        new THREE.MeshBasicMaterial({
        map: officeScreenTexture,
        color: 0xffffff,
        side: THREE.DoubleSide,
        toneMapped: false
        })
      );
      screenMesh.name = "OfficeDynamicDisplay";
      screenMesh.position.copy(display.position);
      screenMesh.position.z += 0.0015;
      model.add(screenMesh);
      screenMesh.userData = {
        type: "screen",
        title: "🖥️ PDRRMO LCD Screen",
        body: "Click to cycle display modes (Tri-Split, Station Focus, Prediction)"
      };
      interactiveMeshes.push(screenMesh);

      const knobPivot = new THREE.Group();
      knobPivot.name = "OfficeChannelKnobPivot";
      knob.parent.add(knobPivot);
      knobPivot.position.copy(knob.position);
      knobPivot.attach(knob);
      knob.userData = {
        type: "knob",
        title: "🎛️ Rotary Channel Knob",
        body: "Click to turn 45° and switch active channel (CH 1..5)"
      };
      interactiveMeshes.push(knob);

      beacon.material = beacon.material.clone();
      if (beacon.material.emissive) {
        beacon.material.emissive.setHex(0xff6a5f);
        beacon.material.emissiveIntensity = 0.2;
      }
      beacon.userData = {
        type: "beacon",
        title: "🚨 Emergency Warning Beacon",
        body: "Click to test disaster warning siren and flashing beacon"
      };
      interactiveMeshes.push(beacon);

      officeStationGroup.add(model);
      officeStationGroup.userData.modelRoot = model;
      officeStationGroup.userData.proceduralDeviceGroup = null;
      officeStationGroup.userData.knobGroup = knobPivot;
      officeStationGroup.userData.beaconDome = beacon;
      officeStationGroup.userData.officeLeds = leds.filter(Boolean);
      model.updateMatrixWorld(true);
      modelMaterialStates = [];
      applyModelView(modelViewMode);

      const beaconPosition = new THREE.Vector3();
      beacon.getWorldPosition(beaconPosition);
      officeStationGroup.worldToLocal(beaconPosition);
      officeStationGroup.userData.beaconLight = new THREE.PointLight(0xef4444, 0.0, 6);
      officeStationGroup.userData.beaconLight.position.copy(beaconPosition);
      officeStationGroup.userData.beaconLight.position.y += 0.04;
      officeStationGroup.add(officeStationGroup.userData.beaconLight);

      const radioTarget = caseBody.localToWorld(new THREE.Vector3(0, 0.125, 0));
      officeStationGroup.worldToLocal(radioTarget);
      officeStationGroup.userData.radioTargetPos = radioTarget;

      interactiveMeshes = interactiveMeshes.filter((object) => {
        let parent = object;
        while (parent && parent !== fallbackDeviceGroup) parent = parent.parent;
        return parent !== fallbackDeviceGroup;
      });
      officeStationGroup.remove(fallbackDeviceGroup);
      officeStationGroup.userData.explodeParts = null;
      setExplodedView(document.getElementById("exploded-toggle").checked);
    },
    undefined,
    (error) => {
      console.error(`Failed to load office device model ${assetPath}.`, error);
      showRendererWarning("The detailed office device could not load; a simplified procedural model is being used.");
    }
  );
}

function createOfficeStationPin(parentGroup) {
  const data = {
    type: "office_pin",
    title: "PDRRMO office receiver",
    body: "Non-cellular LoRa Terminal (Click to inspect device)"
  };
  createSceneLabel({
    id: "label-office",
    title: "Office receiver",
    subtitle: "LORA · 915 MHz",
    data,
    parent: parentGroup,
    position: new THREE.Vector3(0, 2.1, 0),
    line: document.getElementById("leader-office")
  });
}

// ==============================================================================
// 5. 5-CHANNEL DYNAMIC LCD SCREEN ENGINE
// ==============================================================================
function updateOfficeScreenCanvas() {
  if (!officeScreenCtx) return;
  const ctx = officeScreenCtx;
  const w = 2048, h = 384;
  const xScale = w / 1024;

  ctx.fillStyle = "#031326";
  ctx.fillRect(0, 0, w, h);

  // Background scanline grid
  ctx.strokeStyle = "rgba(0, 229, 255, 0.05)";
  ctx.lineWidth = 1;
  for (let y = 0; y < h; y += 8) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Top Title Bar
  ctx.fillStyle = "rgba(0, 229, 255, 0.15)";
  ctx.fillRect(0, 0, w, 44);

  const chTitles = [
    "CH 1: TRI-STATION BASIN OVERVIEW",
    "CH 2: UPSTREAM CATCHMENT TELEMETRY (STN-01)",
    "CH 3: MIDSTREAM BASIN TELEMETRY (STN-02)",
    "CH 4: DOWNSTREAM SETTLEMENT TELEMETRY (STN-03)",
    "CH 5: HYDROLOGICAL RUNOFF & FLOOD PREDICTION"
  ];

  ctx.fillStyle = "#38bdf8";
  ctx.font = "bold 27px 'Archivo', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`PDRRMO BASE RECEIVER • ${chTitles[SIM_CONFIG.officeChannel]}`, 24 * xScale, 28);

  ctx.textAlign = "right";
  if (SIM_CONFIG.isManualAlarmTesting) {
    ctx.fillStyle = "#ef4444";
    ctx.font = "bold 24px 'IBM Plex Mono', monospace";
    ctx.fillText("⚠️ MANUAL ALARM TEST IN PROGRESS", w - 24, 28);
  } else {
    ctx.fillStyle = "#10b981";
    ctx.font = "bold 24px 'IBM Plex Mono', monospace";
    ctx.fillText("RF LINK: LORA 915MHz DIRECT [ONLINE]", w - 24, 28);
  }

  // Render Based on Active Channel
  switch (SIM_CONFIG.officeChannel) {
    case 0:
      renderTriSplitScreen(ctx, w, h);
      break;
    case 1:
      renderStationDetailScreen(ctx, w, h, 0);
      break;
    case 2:
      renderStationDetailScreen(ctx, w, h, 1);
      break;
    case 3:
      renderStationDetailScreen(ctx, w, h, 2);
      break;
    case 4:
      renderPredictionScreen(ctx, w, h);
      break;
  }

  // Bottom Status Ribbon
  ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
  ctx.fillRect(0, h - 34, w, 34);
  ctx.fillStyle = "#38bdf8";
  ctx.font = "bold 20px 'IBM Plex Mono', monospace";
  ctx.textAlign = "center";

  const predText = SIM_CONFIG.downstreamTimeToRiseHours > 0
    ? `PREDICTIVE FORECAST: WATER RISES DOWNSTREAM IN ${Math.floor(SIM_CONFIG.downstreamTimeToRiseHours)}h ${Math.round((SIM_CONFIG.downstreamTimeToRiseHours % 1) * 60)}m • EXPECTED PEAK: ${SIM_CONFIG.downstreamPeakLevel.toFixed(2)}m (CRITICAL)`
    : `PREDICTIVE FORECAST: BASEFLOW NORMAL • NO THREAT DETECTED • NEXT PACKET WINDOW ACTIVE`;
  ctx.fillText(predText, w / 2, h - 11);

  officeScreenTexture.needsUpdate = true;
}

function renderTriSplitScreen(ctx, w, h) {
  const colWidth = w / 3;
  const xScale = w / 1024;
  const titles = ["UPSTREAM (STN-01)", "MIDSTREAM (STN-02)", "DOWNSTREAM (STN-03)"];

  SIM_CONFIG.stations.forEach((stn, idx) => {
    const cx = idx * colWidth;

    if (idx > 0) {
      ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, 44);
      ctx.lineTo(cx, h - 34);
      ctx.stroke();
    }

    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 32px 'Archivo', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(titles[idx], cx + colWidth / 2, 85);

    const zInfo = GAUGE_ZONES[stn.alert];
    ctx.fillStyle = zInfo.hex;
    ctx.font = "bold 25px 'IBM Plex Mono', monospace";
    ctx.fillText(`ZONE: ${zInfo.name}`, cx + colWidth / 2, 118);

    ctx.textAlign = "left";
    const startX = cx + 36 * xScale;
    let currY = 165;

    ctx.fillStyle = "#94a3b8";
    ctx.font = "23px 'IBM Plex Sans', sans-serif";
    ctx.fillText("WATER LEVEL:", startX, currY);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 35px 'IBM Plex Mono', monospace";
    ctx.fillText(`${stn.waterLevel.toFixed(2)} m`, startX + 155 * xScale, currY);

    currY += 48;
    ctx.fillStyle = "#94a3b8";
    ctx.font = "23px 'IBM Plex Sans', sans-serif";
    ctx.fillText("VELOCITY:", startX, currY);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 35px 'IBM Plex Mono', monospace";
    ctx.fillText(`${stn.flow.toFixed(2)} m/s`, startX + 155 * xScale, currY);

    currY += 48;
    ctx.fillStyle = "#94a3b8";
    ctx.font = "23px 'IBM Plex Sans', sans-serif";
    ctx.fillText("RAIN RATE:", startX, currY);
    ctx.fillStyle = "#34d399";
    ctx.font = "bold 35px 'IBM Plex Mono', monospace";
    ctx.fillText(`${stn.rain.toFixed(1)} mm/h`, startX + 155 * xScale, currY);

    currY += 40;
    const barW = colWidth - 72 * xScale;
    ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
    ctx.fillRect(startX, currY, barW, 16);

    const fillRatio = Math.min(1.0, Math.max(0.0, (stn.waterLevel - 0.5) / 4.5));
    ctx.fillStyle = zInfo.hex;
    ctx.fillRect(startX, currY, barW * fillRatio, 16);
  });
}

function renderStationDetailScreen(ctx, w, h, stnIdx) {
  const stn = SIM_CONFIG.stations[stnIdx];
  const zInfo = GAUGE_ZONES[stn.alert];
  const xScale = w / 1024;

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 42px 'Archivo', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(`${stn.name} HYDROLOGICAL SENSOR STATION`, 40 * xScale, 90);

  ctx.fillStyle = zInfo.hex;
  ctx.font = "bold 30px 'IBM Plex Mono', monospace";
  ctx.fillText(`STAFF GAUGE ZONE: ${zInfo.name} (${zInfo.min}m - ${zInfo.max}m)`, 40 * xScale, 125);

  const metrics = [
    { label: "WATER LEVEL", val: `${stn.waterLevel.toFixed(2)} m`, sub: "Hydrostatic Sensor", col: "#ffffff" },
    { label: "STREAM VELOCITY", val: `${stn.flow.toFixed(2)} m/s`, sub: "4-Blade Propeller", col: "#38bdf8" },
    { label: "RAINFALL INTENSITY", val: `${stn.rain.toFixed(1)} mm/h`, sub: "Tipping Bucket 0.2mm", col: "#34d399" }
  ];

  metrics.forEach((m, idx) => {
    const boxX = (40 + idx * 315) * xScale;
    const boxY = 150;
    ctx.fillStyle = "rgba(15, 23, 42, 0.65)";
    ctx.fillRect(boxX, boxY, 295 * xScale, 120);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.3)";
    ctx.strokeRect(boxX, boxY, 295 * xScale, 120);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 20px 'Archivo', sans-serif";
    ctx.fillText(m.label, boxX + 16 * xScale, boxY + 30);

    ctx.fillStyle = m.col;
    ctx.font = "bold 48px 'IBM Plex Mono', monospace";
    ctx.fillText(m.val, boxX + 16 * xScale, boxY + 75);

    ctx.fillStyle = "#64748b";
    ctx.font = "19px 'IBM Plex Sans', sans-serif";
    ctx.fillText(m.sub, boxX + 16 * xScale, boxY + 102);
  });

  ctx.fillStyle = "rgba(0, 229, 255, 0.12)";
  ctx.fillRect(40 * xScale, 290, 944 * xScale, 42);
  ctx.fillStyle = "#38bdf8";
  ctx.font = "bold 22px 'IBM Plex Mono', monospace";
  ctx.fillText(`RF TELEMETRY: LoRa 915 MHz • RSSI: -71 dBm • SNR: 10.4 dB • BATT: 12.6V • SOLAR: 18.4W • ZERO CELLULAR REQUIRED`, 55 * xScale, 317);
}

function renderPredictionScreen(ctx, w, h) {
  const xScale = w / 1024;
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 40px 'Archivo', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("RUNOFF PROPAGATION & FLOOD ADVANCE FORECAST", 40 * xScale, 90);

  ctx.fillStyle = "#38bdf8";
  ctx.font = "22px 'IBM Plex Sans', sans-serif";
  ctx.fillText("Real-time watershed flood routing using Saint-Venant Shallow Water Celerity equations", 40 * xScale, 118);

  ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
  ctx.fillRect(40 * xScale, 140, 450 * xScale, 130);
  ctx.strokeStyle = "rgba(0, 229, 255, 0.4)";
  ctx.strokeRect(40 * xScale, 140, 450 * xScale, 130);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "bold 22px 'Archivo', sans-serif";
  ctx.fillText("HOURS LEFT TILL DOWNSTREAM WATER RISES", 55 * xScale, 172);

  const hrs = Math.floor(SIM_CONFIG.downstreamTimeToRiseHours);
  const mins = Math.round((SIM_CONFIG.downstreamTimeToRiseHours % 1) * 60);
  ctx.fillStyle = SIM_CONFIG.downstreamTimeToRiseHours > 0 ? "#00e5ff" : "#10b981";
  ctx.font = "bold 58px 'IBM Plex Mono', monospace";
  ctx.fillText(SIM_CONFIG.downstreamTimeToRiseHours > 0 ? `${hrs}h ${mins}m` : "BASEFLOW SAFE", 55 * xScale, 225);

  ctx.fillStyle = "#64748b";
  ctx.font = "19px 'IBM Plex Sans', sans-serif";
  ctx.fillText(`Estimated wave speed: ${(SIM_CONFIG.stations[0].flow * 1.4 * 3.6).toFixed(1)} km/h across 16.0 km river reach`, 55 * xScale, 254);

  ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
  ctx.fillRect(510 * xScale, 140, 474 * xScale, 130);
  ctx.strokeStyle = "rgba(239, 68, 68, 0.4)";
  ctx.strokeRect(510 * xScale, 140, 474 * xScale, 130);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "bold 22px 'Archivo', sans-serif";
  ctx.fillText("PROJECTED DOWNSTREAM CREST LEVEL", 525 * xScale, 172);

  ctx.fillStyle = SIM_CONFIG.downstreamPeakLevel >= 4.0 ? "#ef4444" : "#f97316";
  ctx.font = "bold 58px 'IBM Plex Mono', monospace";
  ctx.fillText(`${SIM_CONFIG.downstreamPeakLevel.toFixed(2)} meters`, 525 * xScale, 225);

  ctx.fillStyle = "#64748b";
  ctx.font = "19px 'IBM Plex Sans', sans-serif";
  ctx.fillText("Based on upstream precipitation accumulation and velocity", 525 * xScale, 254);

  ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
  ctx.fillRect(40 * xScale, 290, 944 * xScale, 20);

  const pct = SIM_CONFIG.downstreamTimeToRiseHours > 0
    ? Math.min(95, Math.max(10, (1.0 - (SIM_CONFIG.downstreamTimeToRiseHours / 6.0)) * 100))
    : 10;
  ctx.fillStyle = "#0284c7";
  ctx.fillRect(40 * xScale, 290, 944 * xScale * (pct / 100), 20);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "bold 17px 'IBM Plex Mono', monospace";
  ctx.fillText("UPSTREAM (0 km)", 40 * xScale, 328);
  ctx.textAlign = "center";
  ctx.fillText("MIDSTREAM (8 km)", 512 * xScale, 328);
  ctx.textAlign = "right";
  ctx.fillText("DOWNSTREAM SETTLEMENT (16 km)", 984 * xScale, 328);
}

// ==============================================================================
// 6. RAYCASTING & 3D HARDWARE INTERACTION
// ==============================================================================
function setupRaycastingEvents() {
  const container = document.getElementById("canvas-container");
  const tooltip = document.getElementById("scene-tooltip");
  const titleEl = document.getElementById("tooltip-title");
  const bodyEl = document.getElementById("tooltip-body");

  container.addEventListener("pointermove", (e) => {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObjects(interactiveMeshes, true);

    if (intersects.length > 0) {
      let hit = intersects[0].object;
      while (hit && !hit.userData.type && hit.parent) {
        hit = hit.parent;
      }

      if (hit && hit.userData.type) {
        hoveredMesh = hit;
        document.body.style.cursor = "pointer";

        titleEl.textContent = hit.userData.title;
        bodyEl.textContent = hit.userData.body;
        tooltip.style.left = `${e.clientX}px`;
        tooltip.style.top = `${e.clientY}px`;
        tooltip.classList.remove("hidden");
        return;
      }
    }

    hoveredMesh = null;
    document.body.style.cursor = "default";
    tooltip.classList.add("hidden");
  });

  container.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;

    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObjects(interactiveMeshes, true);

    if (intersects.length > 0) {
      let hit = intersects[0].object;
      while (hit && !hit.userData.type && hit.parent) {
        hit = hit.parent;
      }

      if (hit && hit.userData.type) {
        onInteractiveObjectClicked(hit.userData);
      }
    }
  });
}

function onInteractiveObjectClicked(data) {
  initAudioContext();
  openInspectCard(data.type, data.stnId);

  switch (data.type) {
    case "knob":
      rotateChannelKnob();
      break;
    case "beacon":
      triggerManualBeaconAlarmTest();
      break;
    case "screen":
      rotateChannelKnob();
      break;
    case "station_pin":
      if (data.stnId === 0) switchCameraView("upstream");
      else if (data.stnId === 1) switchCameraView("midstream");
      else if (data.stnId === 2) switchCameraView("downstream");
      break;
    case "office_pin":
      switchCameraView("office");
      break;
  }
}

function rotateChannelKnob() {
  playKnobClickSound();

  knobRotationTarget += Math.PI / 4;
  if (officeStationGroup && officeStationGroup.userData.knobGroup) {
    officeStationGroup.userData.knobGroup.rotation.z = knobRotationTarget;
  }

  SIM_CONFIG.officeChannel = (SIM_CONFIG.officeChannel + 1) % 5;

  const chBtns = document.querySelectorAll(".ch-btn");
  chBtns.forEach((btn) => {
    btn.classList.toggle("active", parseInt(btn.dataset.ch) === SIM_CONFIG.officeChannel);
  });

  updateOfficeScreenCanvas();
}

function triggerManualBeaconAlarmTest() {
  initAudioContext();
  if (SIM_CONFIG.isManualAlarmTesting) return;

  SIM_CONFIG.isManualAlarmTesting = true;
  playSirenAlarmTest(4000);

  if (sirenTestTimeout) clearTimeout(sirenTestTimeout);
  sirenTestTimeout = setTimeout(() => {
    SIM_CONFIG.isManualAlarmTesting = false;
    updateOfficeScreenCanvas();
  }, 4000);

  updateOfficeScreenCanvas();
}

// ==============================================================================
// 7. CAMERA NAVIGATION & USER ORBIT TRANSITIONS
// ==============================================================================
function transitionCameraTo(endPos, endLookAt, duration = 1050) {
  if (reducedMotion) {
    camera.position.copy(endPos);
    controls.target.copy(endLookAt);
    controls.update();
    isCameraTransitioning = false;
    return;
  }
  isCameraTransitioning = true;
  camTransitionStartTime = performance.now();
  camTransitionDuration = duration;
  camStartPos.copy(camera.position);
  camEndPos.copy(endPos);
  camStartLookAt.copy(controls.target);
  camEndLookAt.copy(endLookAt);
}

function switchCameraView(mode) {
  fallbackViewMode = mode;
  const deck = document.getElementById("office-interactive-deck");
  if (mode === "office" || mode === "office-screen" || mode === "office-desk" || mode === "office-orbit") {
    deck.classList.remove("deck-hidden");
  } else {
    deck.classList.add("deck-hidden");
  }

  // Update top active button
  const camBtns = document.querySelectorAll(".cam-btn");
  camBtns.forEach((b) => {
    b.classList.toggle("active", b.dataset.cam === mode || (mode.startsWith("office") && b.dataset.cam === "office"));
  });

  switch (mode) {
    case "overview":
      // Wide panoramic view showing all 3 stations and the office
      transitionCameraTo(new THREE.Vector3(38, 28, -32), new THREE.Vector3(2, 0.5, 2));
      break;

    case "upstream":
      // Upstream Pole: High elevation (Y = 0.0), Z = -22.0
      transitionCameraTo(new THREE.Vector3(-11, 12, -10), new THREE.Vector3(0, 5, -22.0));
      break;

    case "midstream":
      // Midstream Pole: Y = -0.7, Z = 0.0
      transitionCameraTo(new THREE.Vector3(-11, 11.3, 12), new THREE.Vector3(0, 4.3, 0.0));
      break;

    case "downstream":
      // Downstream Pole: Y = -1.4, Z = 22.0
      transitionCameraTo(new THREE.Vector3(-11, 10.6, 34), new THREE.Vector3(0, 3.6, 22.0));
      break;

    case "office":
    case "office-screen":
      // Office Device: Terrace at X = 22.0, Y = 1.2, Z = 12.0
      // Frame the receiver and its reference antenna together.
      transitionCameraTo(new THREE.Vector3(27.2, 3.6, 12.0), new THREE.Vector3(22.0, 3.3, 12.0));
      break;

    case "office-desk":
      // Desk perspective view showing the receiver
      transitionCameraTo(new THREE.Vector3(25.5, 3.4, 9.5), new THREE.Vector3(22.0, 3.3, 12.0));
      break;

    case "office-orbit":
      // Free orbit mode centered on the office unit
      transitionCameraTo(new THREE.Vector3(27.2, 3.6, 10.5), new THREE.Vector3(22.0, 3.3, 12.0));
      break;
  }
}

// ==============================================================================
// 8. LORA RF TELEMETRY TRANSMISSION (Direct RF Wireless Simulation)
// ==============================================================================
function setupLoRaTransmissionSystem() {
  const packetGeometry = new THREE.SphereGeometry(0.13, 10, 10);
  const packetMaterial = new THREE.MeshBasicMaterial({ color: 0x4fd8e8 });

  for (let i = 0; i < 6; i++) {
    const packetMesh = new THREE.Mesh(packetGeometry, packetMaterial);
    packetMesh.visible = false;
    scene.add(packetMesh);
    loraWavePackets.push({
      mesh: packetMesh,
      active: false,
      progress: 0,
      start: new THREE.Vector3(),
      target: new THREE.Vector3(),
      arcHeight: 12.0
    });
  }

}

function triggerLoRaPacketTransmission() {
  if (!SIM_CONFIG.packetAnimationsEnabled) return;

  const targetWorld = new THREE.Vector3();
  if (officeStationGroup) {
    officeStationGroup.localToWorld(targetWorld.copy(officeStationGroup.userData.radioTargetPos));
  } else {
    targetWorld.copy(SIM_CONFIG.officePos).add(new THREE.Vector3(0, 2, 0));
  }

  stationObjects.forEach((stn, idx) => {
    setTimeout(() => {
      const p = loraWavePackets.find((pkt) => !pkt.active);
      if (p) {
        p.active = true;
        p.progress = 0;
        stn.group.localToWorld(p.start.copy(stn.group.userData.antennaTipPos || new THREE.Vector3(0, 5, 0)));
        p.target.copy(targetWorld);
        p.mesh.visible = true;

        SIM_CONFIG.totalPacketsSent++;
        document.getElementById("packets-count-val").textContent = SIM_CONFIG.totalPacketsSent;

        playLoRaChirp();
        flashPacketRxBlinker();
        logLoRaPacket(stn.cfg);
      }
    }, idx * 600);
  });
}

function updateLoRaPackets(delta) {
  loraWavePackets.forEach((p) => {
    if (!p.active) return;
    p.progress += delta * 0.85;

    if (p.progress >= 1.0) {
      p.active = false;
      p.mesh.visible = false;
    } else {
      p.mesh.position.lerpVectors(p.start, p.target, p.progress);
      p.mesh.position.y += Math.sin(p.progress * Math.PI) * p.arcHeight;
      p.mesh.scale.setScalar(1.0 + Math.sin(p.progress * Math.PI) * 0.8);
    }
  });
}

function logLoRaPacket(cfg) {
  const stream = document.getElementById("lora-log-stream");
  if (!stream) return;

  const now = new Date();
  const ts = now.toTimeString().split(" ")[0];
  const rssi = -68 - Math.floor(Math.random() * 12);
  const snr = (7.5 + Math.random() * 4.0).toFixed(1);

  const line = document.createElement("div");
  line.className = "log-line packet";
  line.innerHTML = `<span class="ts">${ts}</span> [RX_OK] <strong>${cfg.name}</strong>: RAIN=${cfg.rain.toFixed(1)}mm/h | VEL=${cfg.flow.toFixed(2)}m/s | LVL=${cfg.waterLevel.toFixed(2)}m | RSSI=${rssi}dBm SNR=${snr}dB`;

  stream.appendChild(line);
  stream.scrollTop = stream.scrollHeight;

  while (stream.children.length > 40) {
    stream.removeChild(stream.firstChild);
  }
}

function flashPacketRxBlinker() {
  const blinker = document.getElementById("packet-blinker");
  if (blinker) {
    blinker.style.color = "#00e5ff";
    setTimeout(() => {
      blinker.style.color = "";
    }, 300);
  }
}

// ==============================================================================
// 9. RAIN WEATHER PARTICLE SYSTEM
// ==============================================================================
function setupRainParticles() {
  const rainCount = 4500;
  const rainGeo = new THREE.BufferGeometry();
  const positions = new Float32Array(rainCount * 3);
  const velocities = new Float32Array(rainCount);

  for (let i = 0; i < rainCount; i++) {
    positions[i * 3 + 0] = (Math.random() - 0.5) * 70;
    positions[i * 3 + 1] = Math.random() * 45;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 80;
    velocities[i] = 18 + Math.random() * 15;
  }

  rainGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  rainGeo.userData.velocities = velocities;

  const rainMat = new THREE.PointsMaterial({
    color: 0x93c5fd,
    size: 0.07,
    transparent: true,
    opacity: 0.25
  });

  rainParticleSystem = new THREE.Points(rainGeo, rainMat);
  scene.add(rainParticleSystem);
}

function updateRainParticles(delta) {
  if (!rainParticleSystem) return;

  const maxRainRate = Math.max(
    SIM_CONFIG.stations[0].rain,
    SIM_CONFIG.stations[1].rain,
    SIM_CONFIG.stations[2].rain
  );

  rainParticleSystem.visible = SIM_CONFIG.rainParticlesEnabled && maxRainRate > 2.0;
  if (!rainParticleSystem.visible) return;

  rainParticleSystem.material.opacity = Math.min(0.85, 0.2 + (maxRainRate / 100.0) * 0.65);

  const positions = rainParticleSystem.geometry.attributes.position.array;
  const vels = rainParticleSystem.geometry.userData.velocities;
  const count = positions.length / 3;

  for (let i = 0; i < count; i++) {
    positions[i * 3 + 1] -= vels[i] * delta * (1.0 + maxRainRate / 50.0);
    positions[i * 3 + 0] += delta * 1.5;

    if (positions[i * 3 + 1] < 0.2) {
      positions[i * 3 + 1] = 40 + Math.random() * 10;
      positions[i * 3 + 0] = (Math.random() - 0.5) * 70;
    }
  }

  rainParticleSystem.geometry.attributes.position.needsUpdate = true;
}

// ==============================================================================
// 10. HYDROLOGICAL PREDICTIVE ENGINE & RUNOFF MODEL
// ==============================================================================
function updateHydrologyAndPredictions(delta) {
  const scaledDelta = delta * SIM_CONFIG.timeScale;

  const up = SIM_CONFIG.stations[0];
  const mid = SIM_CONFIG.stations[1];
  const down = SIM_CONFIG.stations[2];

  // Upstream: Responds directly to mountain rainfall intensity
  const targetUpLevel = 1.0 + (up.rain / 100.0) * 3.8;
  up.waterLevel += (targetUpLevel - up.waterLevel) * (0.15 * scaledDelta);
  up.flow = 0.5 + (up.waterLevel / 5.0) * 2.2;

  // Saint-Venant shallow water celerity: c ~ 1.4 * v
  const waveCelerity = up.flow * 1.4; // m/s
  const waveSpeedKmh = waveCelerity * 3.6; // km/h
  document.getElementById("wave-speed-val").textContent = `${waveSpeedKmh.toFixed(1)} km/h`;

  const reachDistanceKm = 16.0;

  // Downstream flood rise countdown calculation:
  // When upstream has high rain or enters Alert/Warning, calculate exact hours & mins left!
  if (up.rain > 10.0 || up.waterLevel > 2.0) {
    const travelTimeHours = reachDistanceKm / Math.max(1.0, waveSpeedKmh);
    SIM_CONFIG.downstreamTimeToRiseHours = Math.max(0.2, travelTimeHours);

    SIM_CONFIG.downstreamPeakLevel = Math.min(
      4.95,
      1.1 + (up.rain * 0.045) + (mid.rain * 0.02) + (down.rain * 0.01)
    );
  } else {
    SIM_CONFIG.downstreamTimeToRiseHours = 0;
    SIM_CONFIG.downstreamPeakLevel = 1.40;
  }

  // Midstream & Downstream lag behind according to flow distance
  const targetMidLevel = 0.9 + (mid.rain / 100.0) * 2.5 + (up.waterLevel - 1.0) * 0.55;
  mid.waterLevel += (targetMidLevel - mid.waterLevel) * (0.08 * scaledDelta);
  mid.flow = 0.3 + (mid.waterLevel / 5.0) * 1.5;

  const targetDownLevel = 0.8 + (down.rain / 100.0) * 2.0 + (mid.waterLevel - 0.9) * 0.65;
  down.waterLevel += (targetDownLevel - down.waterLevel) * (0.04 * scaledDelta);
  down.flow = 0.2 + (down.waterLevel / 5.0) * 1.1;

  // Set alert zones for each station independently
  let maxAlert = 0;
  SIM_CONFIG.stations.forEach((stn) => {
    if (stn.waterLevel >= 4.0) {
      stn.alert = 3; // CRITICAL
    } else if (stn.waterLevel >= 3.0) {
      stn.alert = 2; // WARNING
    } else if (stn.waterLevel >= 2.0) {
      stn.alert = 1; // ALERT
    } else {
      stn.alert = 0; // NORMAL
    }
    maxAlert = Math.max(maxAlert, stn.alert);
  });

  // UPDATE EACH OF THE 3 PHYSICAL WATER SURFACES INDEPENDENTLY!
  // Each reaches its station's actual water height along the staff gauge
  waterReachMeshes.forEach((w) => {
    w.mesh.position.y = w.cfg.bedY + w.cfg.waterLevel;
    const zone = GAUGE_ZONES[w.cfg.alert];
    w.mesh.material.color.setRGB(
      0.006 + zone.rgb[0] * 0.025,
      0.02 + zone.rgb[1] * 0.035,
      0.03 + zone.rgb[2] * 0.035
    );
  });

  if ((maxAlert >= 2 || SIM_CONFIG.isManualAlarmTesting) && SIM_CONFIG.sirenAudioEnabled) {
    startSirenSound();
  } else {
    stopSirenSound();
  }

  updateDOMUI(maxAlert);
}

function updateDOMUI(maxAlert) {
  const banner = document.getElementById("overall-status-banner");
  const alertText = document.getElementById("overall-alert-text");
  const alertClasses = ["status-normal", "status-alert", "status-warning", "status-critical"];
  const alertLabels = [
    "NORMAL (MONITORING)",
    "ALERT (STANDBY)",
    "WARNING (RISING WATERS)",
    "CRITICAL (EVACUATION)"
  ];

  banner.className = `${alertClasses[maxAlert]} status-compact`;
  alertText.textContent = alertLabels[maxAlert].split(" ")[0];
  document.getElementById("dashboard-status-text").textContent = alertLabels[maxAlert].split(" ")[0];
  const zoneName = ["normal", "alert", "warning", "critical"][maxAlert];
  document.getElementById("dashboard-status-zone").className = `status-dot ${zoneName}`;
  document.getElementById("dashboard-status").className = `dashboard-status status-${zoneName}`;

  const predHoursEl = document.getElementById("pred-hours");
  const predMinsEl = document.getElementById("pred-mins");
  const predEtaClock = document.getElementById("pred-eta-clock");
  const predPeakLevel = document.getElementById("pred-peak-level");
  const predPeakTrend = document.getElementById("pred-peak-trend");
  const waveProgress = document.getElementById("flood-wave-progress");
  const targetLabel = document.getElementById("downstream-target-label");

  if (SIM_CONFIG.downstreamTimeToRiseHours > 0) {
    const hrs = Math.floor(SIM_CONFIG.downstreamTimeToRiseHours);
    const mins = Math.round((SIM_CONFIG.downstreamTimeToRiseHours % 1) * 60);

    predHoursEl.textContent = hrs.toString().padStart(2, "0");
    predMinsEl.textContent = mins.toString().padStart(2, "0");

    const now = new Date();
    const etaDate = new Date(now.getTime() + SIM_CONFIG.downstreamTimeToRiseHours * 3600 * 1000);
    predEtaClock.textContent = `Downstream arrival ETA: ${etaDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

    predPeakLevel.textContent = SIM_CONFIG.downstreamPeakLevel.toFixed(2);

    if (SIM_CONFIG.downstreamPeakLevel >= 4.0) {
      predPeakTrend.className = "stat-sub trend-danger";
      predPeakTrend.textContent = "Critical flood threat";
      targetLabel.textContent = "Risk: CRITICAL";
      targetLabel.style.color = "#ff6a5f";
    } else if (SIM_CONFIG.downstreamPeakLevel >= 3.0) {
      predPeakTrend.className = "stat-sub trend-rising";
      predPeakTrend.textContent = "Approaching warning";
      targetLabel.textContent = "Risk: WARNING";
      targetLabel.style.color = "#ff874a";
    } else {
      predPeakTrend.className = "stat-sub trend-stable";
      predPeakTrend.textContent = "Moderate inflow";
      targetLabel.textContent = "Risk: ADVISORY";
      targetLabel.style.color = "#ffb347";
    }

    const pct = Math.min(95, Math.max(10, (1.0 - (SIM_CONFIG.downstreamTimeToRiseHours / 6.0)) * 100));
    waveProgress.style.width = `${pct}%`;
  } else {
    predHoursEl.textContent = "--";
    predMinsEl.textContent = "--";
    predEtaClock.textContent = "Catchment baseflow stable";
    predPeakLevel.textContent = "1.40";
    predPeakTrend.className = "stat-sub trend-stable";
    predPeakTrend.textContent = "Baseflow stable";
    waveProgress.style.width = "15%";
    targetLabel.textContent = "Risk: SAFE";
    targetLabel.style.color = "#46d17d";
  }

  document.getElementById("dash-hours").textContent = predHoursEl.textContent;
  document.getElementById("dash-mins").textContent = predMinsEl.textContent;
  document.getElementById("dash-peak").textContent = predPeakLevel.textContent;

  // Update 3-Station Summary Cards + Top Navigation Badges
  const ids = ["up", "mid", "down"];
  SIM_CONFIG.stations.forEach((stn, i) => {
    const id = ids[i];
    document.getElementById(`${id}-rain-val`).textContent = stn.rain.toFixed(1);
    document.getElementById(`${id}-lvl-val`).textContent = stn.waterLevel.toFixed(2);
    document.getElementById(`${id}-flow-val`).textContent = stn.flow.toFixed(2);

    const badge = document.getElementById(`${id}-zone-badge`);
    const zInfo = GAUGE_ZONES[stn.alert];
    badge.className = `stn-zone-badge ${zInfo.name.toLowerCase()}`;
    badge.textContent = zInfo.name;

    const fill = document.getElementById(`${id}-level-fill`);
    const pct = Math.min(100, Math.max(0, ((stn.waterLevel - 0.5) / 4.5) * 100));
    fill.style.width = `${pct}%`;
    fill.className = `fill ${zInfo.name.toLowerCase()}`;

    // Update Top Navigation Mini Badge with Live Level
    const navBadge = document.getElementById(`nav-badge-${id}`);
    if (navBadge) {
      navBadge.className = `nav-mini-badge ${zInfo.name.toLowerCase()}`;
      navBadge.textContent = `${stn.waterLevel.toFixed(1)}m`;
    }
    if (stn.sceneLabel) {
      stn.sceneLabel.subtitle.textContent = `LVL ${stn.waterLevel.toFixed(2)} m · ${zInfo.name}`;
    }
  });
}

// ==============================================================================
// 11. 3D COMPONENT ANIMATION LOOP & SMOOTH CONTROLS
// ==============================================================================
function animate() {
  requestAnimationFrame(animate);

  const delta = clock.getDelta();
  animTime += delta;

  // Hydrology & Runoff calculations
  updateHydrologyAndPredictions(delta);

  // Update LoRa transmission wave packets
  updateLoRaPackets(delta);

  // Update Rain Particles
  updateRainParticles(delta);

  // Animate 3D Pole Device Components
  stationObjects.forEach((stn) => {
    const cfg = stn.cfg;

    // 1. Flow Propeller Spinner (Spins based on its station's water velocity)
    if (stn.propSpinner) {
      stn.propSpinner.rotation.y += delta * cfg.flow * 8.0;
    }

    // 2. Tipping Bucket Seesaw (Rocking based on rain rate)
    if (stn.bucketPivot) {
      const tipsPerHr = cfg.rain / 0.2;
      const tipsPerSec = tipsPerHr / 3600.0;
      const rockingFreq = tipsPerSec * 40.0;
      stn.bucketPivot.rotation[stn.bucketAxis] = Math.sin(animTime * rockingFreq) * 0.35;
    }

    // 3. Siren 4-Horn Spinner
    if (stn.sirenSpinner) {
      if (cfg.alert >= 2 || SIM_CONFIG.isManualAlarmTesting) {
        stn.sirenSpinner.rotation.y += delta * 6.5;
      }
    }

    // 4. 4-Lens Signal Stack Lighting
    if (stn.alertLenses) {
      stn.alertLenses.forEach((lens, idx) => {
        const isCurrentAlert = (idx === cfg.alert);
        if (isCurrentAlert) {
          if (idx >= 2 || SIM_CONFIG.isManualAlarmTesting) {
            const flash = (Math.floor(animTime * 6) % 2 === 0);
            lens.material.emissiveIntensity = flash ? 3.5 : 0.4;
          } else {
            lens.material.emissiveIntensity = 2.2;
          }
        } else {
          lens.material.emissiveIntensity = 0.15;
        }
      });
    }

    // 5. Strobe Beacon Flash
    if (stn.strobeBeacon && stn.strobeLight) {
      const alertColor = GAUGE_ZONES[cfg.alert].color;
      if (stn.strobeBeacon.material.emissive) {
        stn.strobeBeacon.material.emissive.setHex(alertColor);
      }
      stn.strobeLight.color.setHex(alertColor);

      if (cfg.alert >= 2 || SIM_CONFIG.isManualAlarmTesting) {
        const strobeFlash = (Math.floor(animTime * 10) % 2 === 0);
        stn.strobeBeacon.material.emissiveIntensity = strobeFlash ? 6.0 : 0.2;
        stn.strobeLight.intensity = strobeFlash ? 3.0 : 0.0;
      } else {
        stn.strobeBeacon.material.emissiveIntensity = 0.2;
        stn.strobeLight.intensity = 0.0;
      }
    }

    // 6. Point Light Alert Color
    if (stn.alertPointLight) {
      const zColor = GAUGE_ZONES[cfg.alert].color;
      stn.alertPointLight.color.setHex(zColor);
    }

    // 7. Battery Blinking LED
    if (stn.chargeLed) {
      stn.chargeLed.visible = (Math.floor(animTime * 2) % 2 === 0);
    }
  });

  // Animate 3D Office Device
  if (officeStationGroup) {
    const maxAlert = Math.max(...SIM_CONFIG.stations.map((s) => s.alert));
    const beacon = officeStationGroup.userData.beaconDome;
    const bLight = officeStationGroup.userData.beaconLight;

    if (beacon && bLight) {
      if (maxAlert >= 2 || SIM_CONFIG.isManualAlarmTesting) {
        const pulse = 0.5 + 0.5 * Math.sin(animTime * 14);
        beacon.material.emissiveIntensity = 1.0 + pulse * 3.0;
        bLight.intensity = 1.8 + pulse * 3.5;
      } else {
        beacon.material.emissiveIntensity = 0.2;
        bLight.intensity = 0.0;
      }
    }

    updateOfficeScreenCanvas();
  }

  // Camera Transition Interpolation
  if (isCameraTransitioning) {
    const elapsed = performance.now() - camTransitionStartTime;
    const t = Math.min(1.0, elapsed / camTransitionDuration);
    const ease = 1 - Math.pow(1 - t, 3);

    camera.position.lerpVectors(camStartPos, camEndPos, ease);
    controls.target.lerpVectors(camStartLookAt, camEndLookAt, ease);
    controls.update();

    if (t >= 1.0) {
      isCameraTransitioning = false;
    }
  } else {
    controls.update();
  }

  updateSceneLabels();
  if (renderer) {
    renderer.render(scene, camera);
  } else {
    drawFallbackScene();
  }
}

// ==============================================================================
// 12. WEB AUDIO API SYNTHESIZER
// ==============================================================================
function initAudioContext() {
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
}

function playLoRaChirp() {
  initAudioContext();
  if (!audioCtx || audioCtx.state === "suspended") return;

  try {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(2400, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1200, audioCtx.currentTime + 0.08);

    gain.gain.setValueAtTime(0.04, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.08);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.09);
  } catch (e) {}
}

function playKnobClickSound() {
  initAudioContext();
  if (!audioCtx || audioCtx.state === "suspended") return;

  try {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(800, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(180, audioCtx.currentTime + 0.04);

    gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.04);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.05);
  } catch (e) {}
}

function playSirenAlarmTest(durationMs = 4000) {
  startSirenSound();
  setTimeout(() => {
    if (!SIM_CONFIG.isManualAlarmTesting) {
      stopSirenSound();
    }
  }, durationMs);
}

function startSirenSound() {
  initAudioContext();
  if (!audioCtx || isSirenSoundPlaying || !SIM_CONFIG.sirenAudioEnabled) return;

  try {
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }

    sirenOscillator = audioCtx.createOscillator();
    sirenGain = audioCtx.createGain();

    sirenOscillator.type = "sawtooth";
    sirenOscillator.frequency.setValueAtTime(450, audioCtx.currentTime);

    const lfo = audioCtx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.setValueAtTime(0.4, audioCtx.currentTime);

    const lfoGain = audioCtx.createGain();
    lfoGain.gain.setValueAtTime(250, audioCtx.currentTime);

    lfo.connect(sirenOscillator.frequency);

    sirenGain.gain.setValueAtTime(0.06, audioCtx.currentTime);

    sirenOscillator.connect(sirenGain);
    sirenGain.connect(audioCtx.destination);

    sirenOscillator.start();
    lfo.start();
    isSirenSoundPlaying = true;
  } catch (e) {}
}

function stopSirenSound() {
  if (isSirenSoundPlaying && sirenGain && audioCtx) {
    try {
      sirenGain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.3);
      setTimeout(() => {
        if (sirenOscillator) {
          sirenOscillator.stop();
          sirenOscillator.disconnect();
          sirenOscillator = null;
        }
        isSirenSoundPlaying = false;
      }, 350);
    } catch (e) {
      isSirenSoundPlaying = false;
    }
  }
}

// ==============================================================================
// 13. UI EVENT HANDLERS & SIMULATION CONTROLS
// ==============================================================================
function setupUIHandlers() {
  window.addEventListener("click", () => initAudioContext(), { once: true });

  const camBtns = document.querySelectorAll(".cam-btn");
  camBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      camBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      const mode = btn.dataset.cam;
      switchCameraView(mode);
    });
  });

  const chBtns = document.querySelectorAll(".ch-btn");
  chBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      chBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      SIM_CONFIG.officeChannel = parseInt(btn.dataset.ch);
      playKnobClickSound();
      updateOfficeScreenCanvas();
    });
  });

  document.getElementById("deck-view-screen").addEventListener("click", () => {
    setActiveDeckView("deck-view-screen");
    switchCameraView("office-screen");
  });
  document.getElementById("deck-view-desk").addEventListener("click", () => {
    setActiveDeckView("deck-view-desk");
    switchCameraView("office-desk");
  });
  document.getElementById("deck-view-orbit").addEventListener("click", () => {
    setActiveDeckView("deck-view-orbit");
    switchCameraView("office-orbit");
  });

  document.getElementById("deck-knob-turn-btn").addEventListener("click", () => {
    rotateChannelKnob();
  });
  document.getElementById("deck-beacon-test-btn").addEventListener("click", () => {
    triggerManualBeaconAlarmTest();
  });
  document.getElementById("deck-ping-rf-btn").addEventListener("click", () => {
    triggerLoRaPacketTransmission();
  });
  document.getElementById("close-deck-btn").addEventListener("click", () => {
    document.getElementById("office-interactive-deck").classList.add("deck-hidden");
  });

  const presetBtns = document.querySelectorAll(".preset-btn");
  presetBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      presetBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      const scenario = btn.dataset.scenario;
      loadScenario(scenario);
      document.getElementById("timeline-scenario").value = scenario;
    });
  });

  setupSlider("slider-up-rain", "slider-up-val", (val) => {
    SIM_CONFIG.stations[0].rain = parseFloat(val);
  });
  setupSlider("slider-mid-rain", "slider-mid-val", (val) => {
    SIM_CONFIG.stations[1].rain = parseFloat(val);
  });
  setupSlider("slider-down-rain", "slider-down-val", (val) => {
    SIM_CONFIG.stations[2].rain = parseFloat(val);
  });

  const timeBtns = document.querySelectorAll(".time-btn");
  timeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      timeBtns.forEach((b) => {
        const selected = b.dataset.speed === btn.dataset.speed;
        b.classList.toggle("active", selected);
        if (b.hasAttribute("aria-checked")) b.setAttribute("aria-checked", selected ? "true" : "false");
      });
      SIM_CONFIG.timeScale = parseFloat(btn.dataset.speed);
    });
  });

  document.getElementById("toggle-siren").addEventListener("change", (e) => {
    SIM_CONFIG.sirenAudioEnabled = e.target.checked;
    if (!SIM_CONFIG.sirenAudioEnabled) stopSirenSound();
  });
  document.getElementById("toggle-packets").addEventListener("change", (e) => {
    SIM_CONFIG.packetAnimationsEnabled = e.target.checked;
  });
  document.getElementById("toggle-rain-particles").addEventListener("change", (e) => {
    SIM_CONFIG.rainParticlesEnabled = e.target.checked;
  });

  const drawer = document.getElementById("controls-drawer");
  const toggleDrawerBtn = document.getElementById("toggle-drawer-btn");
  toggleDrawerBtn.addEventListener("click", () => {
    drawer.classList.toggle("collapsed");
    toggleDrawerBtn.textContent = drawer.classList.contains("collapsed") ? "+" : "−";
    toggleDrawerBtn.setAttribute("aria-label", drawer.classList.contains("collapsed") ? "Expand dashboard" : "Collapse dashboard");
  });

  document.getElementById("clear-log-btn").addEventListener("click", () => {
    document.getElementById("lora-log-stream").innerHTML =
      '<div class="log-line sys"><span class="ts">00:00:00</span> [LOG_CLEARED] Sniffer buffer reset.</div>';
  });

  setupPresentationUI();
}

function setActiveDeckView(activeId) {
  ["deck-view-screen", "deck-view-desk", "deck-view-orbit"].forEach((id) => {
    document.getElementById(id).classList.toggle("active", id === activeId);
  });
}

const JOURNEY_STAGE_DURATION_MS = 5000;
const JOURNEY_STAGES = [
  {
    title: "Rainfall at upstream",
    description: "Rain begins over the upstream catchment. The station measures rainfall and watches the river level respond.",
    why: "Local measurements show where runoff is entering the river system first.",
    note: "Illustrative rainfall and level values are simulated, not a local weather observation.",
    camera: "upstream"
  },
  {
    title: "Upstream level rises",
    description: "The upstream staff gauge tracks a changing water level while the modeled flow responds.",
    why: "A consistent upstream signal gives downstream teams time to monitor the next reach.",
    note: "The response follows the existing simplified hydrology model.",
    camera: "upstream"
  },
  {
    title: "LoRa packet to base station",
    description: "A small packet marker travels from a river node to the office receiver over the simulated radio path.",
    why: "The same reading can reach the receiver without cellular or Wi-Fi service.",
    note: "The radio link and signal readings are simulated; no physical transmitter is connected.",
    camera: "overview"
  },
  {
    title: "Downstream arrival forecast",
    description: "The receiver estimates how long until the rise reaches downstream and the likely peak level, giving communities time to prepare and evacuate early.",
    why: "Arrival time and projected peak are the key information for planning protective action.",
    note: "Forecast time and peak are simulated examples, not operational evacuation guidance.",
    camera: "overview"
  },
  {
    title: "Midstream crest",
    description: "Watch the midstream reading rise as the simulated flood wave moves through the basin.",
    why: "A second measurement point helps compare conditions across the basin.",
    note: "Station behavior is driven by the existing demonstration equations.",
    camera: "midstream"
  },
  {
    title: "Downstream level rises",
    description: "The downstream staff gauge and forecast update as the simulated water approaches the settlement.",
    why: "Tracking the downstream rise helps communicate when residents may need to act.",
    note: "Threshold colors describe the demonstration's staff-gauge bands only.",
    camera: "downstream"
  },
  {
    title: "Alert and siren",
    description: "The station beacon and office alert respond when the model enters a warning zone.",
    why: "A local audible and visual signal illustrates how an alert could be made noticeable.",
    note: "Audio is synthesized in the browser and can be disabled in Network controls.",
    camera: "downstream"
  },
  {
    title: "Office dashboard",
    description: "The office receiver brings station readings, a packet link, and the forecast display together.",
    why: "A central view helps staff compare the three monitoring points.",
    note: "All on-screen values and the tabletop device display are simulated.",
    camera: "office"
  }
];

const GUIDE_STEPS = [
  { title: "Start with the river", copy: "This 3D view links three river stations with an office receiver.", camera: "overview", stage: 0 },
  { title: "Watch rainfall upstream", copy: "The first node measures illustrative rainfall and water level in the upstream catchment.", camera: "upstream", stage: 0, scenario: "monsoon" },
  { title: "Compare a calmer basin", copy: "The Calm preset lowers the rainfall inputs so you can compare how the existing model responds.", camera: "overview", stage: 1, scenario: "normal" },
  { title: "Follow the sensor pole", copy: "The pole model brings together a staff gauge, rain gauge, flow sensor and radio node.", camera: "midstream", stage: 1 },
  { title: "Send a radio reading", copy: "Packet dots trace a simulated LoRa path to the office receiver.", camera: "overview", stage: 2, scenario: "monsoon" },
  { title: "Trace the river reach", copy: "The estimated arrival window and wave speed are shown in the Journey card.", camera: "overview", stage: 3 },
  { title: "Watch the downstream zone", copy: "The status color follows the configured staff-gauge thresholds.", camera: "downstream", stage: 5, scenario: "storm" },
  { title: "See the alert hardware", copy: "Beacon and siren behavior follows the current simulated alert state.", camera: "downstream", stage: 6, scenario: "flashflood" },
  { title: "Open the office receiver", copy: "The tabletop LCD cycles through the basin, individual stations and prediction views.", camera: "office", stage: 7 },
  { title: "Explore at your pace", copy: "Use the mode tabs, timeline and scenario controls to continue the demonstration.", camera: "overview", stage: 0, scenario: "normal" }
];

function setAppMode(mode) {
  const app = document.getElementById("app");
  app.dataset.mode = mode;
  document.querySelectorAll(".mode-tab").forEach((tab) => {
    const active = tab.dataset.modeTarget === mode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
  });
  document.getElementById("sr-live").textContent = `${mode.charAt(0).toUpperCase()}${mode.slice(1)} view`;
}

function setJourneyStage(index, moveCamera = true) {
  currentStage = Math.max(0, Math.min(JOURNEY_STAGES.length - 1, index));
  document.getElementById("stage-track").classList.remove("is-finished");
  const stage = JOURNEY_STAGES[currentStage];
  setAppMode(currentStage === JOURNEY_STAGES.length - 1 ? "explore" : "journey");
  document.getElementById("stage-counter").firstChild.nodeValue = `STAGE ${currentStage + 1} OF ${JOURNEY_STAGES.length} `;
  document.getElementById("stage-title").textContent = stage.title;
  document.getElementById("stage-description").textContent = stage.description;
  document.getElementById("stage-why").textContent = stage.why;
  document.getElementById("stage-note").textContent = stage.note;
  document.getElementById("stage-live").textContent = `Stage ${currentStage + 1} of ${JOURNEY_STAGES.length}: ${stage.title}`;
  document.getElementById("sr-live").textContent = `Stage ${currentStage + 1}: ${stage.title}`;
  document.querySelectorAll(".stage-stop").forEach((stop) => {
    const stopIndex = Number(stop.dataset.stage);
    stop.classList.toggle("active", stopIndex === currentStage);
    stop.classList.toggle("complete", stopIndex < currentStage);
    if (stopIndex === currentStage) stop.setAttribute("aria-current", "step");
    else stop.removeAttribute("aria-current");
  });
  document.getElementById("stage-zone-dot").className = `zone-indicator ${["normal", "alert", "warning", "critical"][Math.max(...SIM_CONFIG.stations.map((station) => station.alert))]}`;
  if (moveCamera) switchCameraView(stage.camera);
  if (currentStage === 2) triggerLoRaPacketTransmission();
}

function setScenario(scenario) {
  loadScenario(scenario);
  const select = document.getElementById("timeline-scenario");
  if (select) select.value = scenario;
  document.querySelectorAll(".preset-btn").forEach((button) => {
    button.classList.toggle("active", button.dataset.scenario === scenario);
  });
}

function setupPresentationUI() {
  const app = document.getElementById("app");
  const stagePlayButton = document.getElementById("timeline-play");
  const stageTrack = document.getElementById("stage-track");
  const scenarioSelect = document.getElementById("timeline-scenario");
  const guidePanel = document.getElementById("guide-panel");
  stageTrack.style.setProperty("--stage-duration", `${JOURNEY_STAGE_DURATION_MS}ms`);
  document.getElementById("setting-reduced-motion").checked = reducedMotion;
  document.getElementById("renderer-retry").addEventListener("click", () => {
    if (createRenderer(document.getElementById("canvas-container"))) {
      createOrbitControls();
      if (fallbackCanvas) {
        fallbackCanvas.remove();
        fallbackCanvas = null;
        fallbackContext = null;
      }
      hideRendererWarning();
    } else {
      showRendererWarning("WebGL is still unavailable. The illustrated river scene remains active; enable browser hardware acceleration and reload for full 3D.");
    }
  });

  document.querySelectorAll(".mode-tab").forEach((tab) => {
    tab.addEventListener("click", () => setAppMode(tab.dataset.modeTarget));
  });
  document.querySelectorAll(".stage-stop").forEach((stop) => {
    stop.addEventListener("click", () => setJourneyStage(Number(stop.dataset.stage)));
  });
  document.getElementById("stage-prev").addEventListener("click", () => setJourneyStage(currentStage - 1));
  document.getElementById("stage-next").addEventListener("click", () => setJourneyStage(currentStage + 1));
  stagePlayButton.addEventListener("click", () => {
    if (stagePlayTimer) {
      clearInterval(stagePlayTimer);
      stagePlayTimer = null;
      stageTrack.classList.add("is-paused");
      stagePlayButton.textContent = "▶";
      stagePlayButton.setAttribute("aria-label", "Play auto-advancing flood-rise forecast");
      return;
    }
    if (currentStage >= JOURNEY_STAGES.length - 1) setJourneyStage(0);
    stageTrack.classList.remove("is-paused", "is-finished");
    stageTrack.classList.add("is-playing");
    stagePlayButton.textContent = "Ⅱ";
    stagePlayButton.setAttribute("aria-label", "Pause auto-advancing flood-rise forecast");
    stagePlayTimer = setInterval(() => {
      if (currentStage >= JOURNEY_STAGES.length - 1) {
        clearInterval(stagePlayTimer);
        stagePlayTimer = null;
        stageTrack.classList.remove("is-playing", "is-paused");
        stageTrack.classList.add("is-finished");
        stagePlayButton.textContent = "▶";
        stagePlayButton.setAttribute("aria-label", "Play auto-advancing flood-rise forecast");
      } else {
        setJourneyStage(currentStage + 1);
      }
    }, JOURNEY_STAGE_DURATION_MS);
  });
  document.getElementById("timeline-restart").addEventListener("click", () => {
    if (stagePlayTimer) clearInterval(stagePlayTimer);
    stagePlayTimer = null;
    stageTrack.classList.remove("is-playing", "is-paused", "is-finished");
    stagePlayButton.textContent = "▶";
    stagePlayButton.setAttribute("aria-label", "Play auto-advancing flood-rise forecast");
    setScenario("normal");
    setJourneyStage(0);
  });
  scenarioSelect.addEventListener("change", () => setScenario(scenarioSelect.value));

  document.querySelectorAll(".drawer-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".drawer-tab").forEach((button) => {
        const selected = button === tab;
        button.classList.toggle("active", selected);
        button.setAttribute("aria-selected", selected ? "true" : "false");
      });
      document.querySelectorAll(".drawer-section").forEach((panel) => {
        panel.classList.toggle("active", panel.dataset.drawerPanel === tab.dataset.drawerTarget);
      });
    });
  });
  document.querySelectorAll(".explore-item").forEach((button) => {
    button.addEventListener("click", () => inspectTarget(button.dataset.inspect));
  });
  document.getElementById("view-options").addEventListener("click", () => setAppMode("explore"));
  document.querySelectorAll(".view-mode").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".view-mode").forEach((choice) => {
        const selected = choice === button;
        choice.classList.toggle("active", selected);
        choice.setAttribute("aria-checked", selected ? "true" : "false");
      });
      applyModelView(button.dataset.view);
    });
  });
  document.getElementById("exploded-toggle").addEventListener("change", (event) => {
    setExplodedView(event.target.checked);
  });
  document.getElementById("reset-camera").addEventListener("click", () => switchCameraView("overview"));
  document.getElementById("inspect-close").addEventListener("click", () => {
    document.getElementById("inspect-card").hidden = true;
  });
  document.getElementById("inspect-action").addEventListener("click", () => {
    const type = document.getElementById("inspect-card").dataset.type;
    const id = Number(document.getElementById("inspect-card").dataset.stationId);
    if (type === "station_pin") switchCameraView(["upstream", "midstream", "downstream"][id]);
    else switchCameraView("office");
  });

  document.getElementById("guide-open").addEventListener("click", startGuide);
  document.getElementById("guide-next").addEventListener("click", () => showGuideStep(currentGuideStep + 1));
  document.getElementById("guide-back").addEventListener("click", () => showGuideStep(currentGuideStep - 1));
  document.getElementById("guide-exit").addEventListener("click", stopGuide);
  document.getElementById("guide-resume").addEventListener("click", () => {
    guidedTourPaused = false;
    guidePanel.classList.remove("paused");
    document.getElementById("guide-resume").hidden = true;
    showGuideStep(currentGuideStep, false);
  });

  document.getElementById("details-toggle").addEventListener("click", (event) => {
    const panel = document.getElementById("prediction-panel");
    const expanded = panel.classList.toggle("details-open");
    event.currentTarget.setAttribute("aria-expanded", expanded ? "true" : "false");
    event.currentTarget.textContent = expanded ? "Close details" : "Details";
  });
  document.getElementById("fullscreen-button").addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await app.requestFullscreen();
    } catch (error) {
      console.warn("Fullscreen request was not available.", error);
      document.getElementById("sr-live").textContent = "Fullscreen is not available in this browser.";
    }
  });
  document.addEventListener("fullscreenchange", () => {
    const fullscreen = Boolean(document.fullscreenElement);
    const button = document.getElementById("fullscreen-button");
    button.setAttribute("aria-label", fullscreen ? "Exit fullscreen" : "Enter fullscreen");
    button.title = fullscreen ? "Exit fullscreen" : "Fullscreen";
  });
  document.getElementById("settings-open").addEventListener("click", () => {
    document.getElementById("settings-dialog").showModal();
  });
  document.getElementById("setting-reduced-motion").addEventListener("change", (event) => {
    reducedMotion = event.target.checked;
    savePreferences();
  });
  document.getElementById("setting-labels").addEventListener("change", (event) => {
    sceneLabelsEnabled = event.target.checked;
    savePreferences();
  });
  document.getElementById("export-summary").addEventListener("click", async () => {
    const summary = `PDRRMO River Monitor — SIMULATED\nStatus: ${document.getElementById("overall-alert-text").textContent}\nDownstream arrival: ${document.getElementById("pred-hours").textContent}h ${document.getElementById("pred-mins").textContent}m\nProjected peak: ${document.getElementById("pred-peak-level").textContent} m\nValues are illustrative and not for operational use.`;
    const feedback = document.getElementById("export-feedback");
    try {
      await navigator.clipboard.writeText(summary);
      feedback.textContent = "Summary copied to clipboard.";
    } catch (error) {
      console.warn("Could not copy the simulated summary.", error);
      feedback.textContent = "Clipboard access was unavailable. Select and copy the on-screen readings instead.";
    }
  });

  loadPreferences();
  SIM_CONFIG.stations.forEach((station, index) => {
    const prefix = ["up", "mid", "down"][index];
    document.getElementById(`slider-${prefix}-rain`).value = station.rain;
    document.getElementById(`slider-${prefix}-val`).textContent = `${station.rain.toFixed(0)} mm/h`;
  });
  setJourneyStage(0, true);
}

function inspectTarget(target) {
  const stationIds = { upstream: 0, midstream: 1, downstream: 2 };
  if (Object.prototype.hasOwnProperty.call(stationIds, target)) {
    onInteractiveObjectClicked({
      type: "station_pin",
      stnId: stationIds[target],
      title: `${target} station`,
      body: "Simulated river station telemetry"
    });
  } else {
    onInteractiveObjectClicked({
      type: "office_pin",
      title: "Office receiver",
      body: "Central LoRa receiver and tabletop display"
    });
  }
}

function openInspectCard(type, stationId) {
  const card = document.getElementById("inspect-card");
  const title = document.getElementById("inspect-title");
  const description = document.getElementById("inspect-description");
  const eyebrow = document.getElementById("inspect-eyebrow");
  const specs = document.getElementById("inspect-specs");
  let heading = "Office receiver";
  let copy = "Receives simulated station data and presents basin status on the tabletop LCD.";
  let list = ["LoRa point-to-multipoint link · 915 MHz", "Interactive five-channel LCD", "Clickable channel knob and warning beacon"];
  let focusType = "office_pin";

  if (type === "station_pin") {
    const station = SIM_CONFIG.stations[stationId];
    heading = `${station.name.charAt(0)}${station.name.slice(1).toLowerCase()} station`;
    copy = "A modeled river node combines a staff gauge, rainfall input, flow sensor and radio telemetry.";
    list = [`Water level ${station.waterLevel.toFixed(2)} m · ${GAUGE_ZONES[station.alert].name}`, `Rainfall ${station.rain.toFixed(1)} mm/h · Flow ${station.flow.toFixed(2)} m/s`, "All values are simulated"];
    focusType = "station_pin";
  } else if (type === "knob" || type === "screen" || type === "beacon") {
    heading = type === "knob" ? "Channel selector" : type === "screen" ? "LCD display" : "Warning beacon";
    copy = type === "knob" ? "The rotary control changes the active office display channel." : type === "screen" ? "Click the screen to cycle through the station and prediction views." : "The beacon can run a short browser-generated siren test.";
    list = type === "beacon" ? ["Visual alert responds to modeled zone", "Audio can be disabled in Network controls", "Click the 3D beacon to test"] : ["Five display channels", "Screen and interaction are local to this simulation"];
  }
  eyebrow.textContent = type === "station_pin" ? "RIVER STATION" : "OFFICE DEVICE";
  title.textContent = heading;
  description.textContent = copy;
  specs.replaceChildren(...list.map((text) => {
    const item = document.createElement("li");
    item.textContent = text;
    return item;
  }));
  card.dataset.type = focusType;
  card.dataset.stationId = String(stationId === undefined ? 0 : stationId);
  card.hidden = false;
  setAppMode("explore");
}

function startGuide() {
  guidedTourActive = true;
  guidedTourPaused = false;
  document.getElementById("guide-panel").hidden = false;
  document.getElementById("guide-resume").hidden = true;
  showGuideStep(0);
}

function showGuideStep(stepIndex, applyActions = true) {
  if (stepIndex < 0 || stepIndex >= GUIDE_STEPS.length) {
    stopGuide();
    return;
  }
  currentGuideStep = stepIndex;
  const step = GUIDE_STEPS[stepIndex];
  document.getElementById("guide-step").textContent = `${stepIndex + 1} / ${GUIDE_STEPS.length}`;
  document.getElementById("guide-title").textContent = step.title;
  document.getElementById("guide-copy").textContent = step.copy;
  document.getElementById("guide-back").disabled = stepIndex === 0;
  document.getElementById("guide-next").textContent = stepIndex === GUIDE_STEPS.length - 1 ? "Finish" : "Next";
  document.getElementById("guide-resume").hidden = !guidedTourPaused;
  if (applyActions && !guidedTourPaused) {
    if (step.scenario) setScenario(step.scenario);
    setJourneyStage(step.stage);
    if (step.camera !== JOURNEY_STAGES[step.stage].camera) switchCameraView(step.camera);
  }
}

function stopGuide() {
  guidedTourActive = false;
  guidedTourPaused = false;
  document.getElementById("guide-panel").hidden = true;
}

function applyModelView(mode) {
  modelViewMode = mode;
  if (!modelMaterialStates.length) {
    const seenMaterials = new Set();
    scene.traverse((object) => {
      if (!object.isMesh) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => {
        if (seenMaterials.has(material)) return;
        seenMaterials.add(material);
        modelMaterialStates.push({
          material,
          transparent: material.transparent,
          opacity: material.opacity,
          depthWrite: material.depthWrite,
          clippingPlanes: material.clippingPlanes
        });
      });
    });
  }
  if (renderer) renderer.localClippingEnabled = mode === "cutaway";
  modelMaterialStates.forEach((state) => {
    const material = state.material;
    material.transparent = state.transparent;
    material.opacity = state.opacity;
    material.depthWrite = state.depthWrite;
    material.clippingPlanes = state.clippingPlanes;
    if (mode === "xray") {
      material.transparent = true;
      material.opacity = Math.min(state.opacity, 0.28);
      material.depthWrite = false;
    } else if (mode === "cutaway") {
      material.clippingPlanes = [cutawayPlane];
    }
    material.needsUpdate = true;
  });
}

function setExplodedView(enabled) {
  const groups = stationObjects.map((station) => station.group);
  if (officeStationGroup) groups.push(officeStationGroup);
  groups.forEach((group) => {
    const isOffice = group === officeStationGroup;
    const modelRoot = group.userData.modelRoot || (isOffice ? group : null);
    if (!modelRoot) return;
    const partRoot = isOffice && !group.userData.modelRoot
      ? group
      : (isOffice ? modelRoot : (modelRoot.children[0] || modelRoot));

    if (!group.userData.explodeParts) {
      const center = isOffice && group.userData.modelRoot
        ? new THREE.Vector3(0, 0.955, 0.665)
        : new THREE.Vector3(0, isOffice ? 0.12 : 5.0, 0);
      group.userData.explodeParts = partRoot.children.map((object) => ({
        object,
        position: object.position.clone(),
        direction: object.position.clone().sub(center).normalize()
      }));
    }
    group.userData.explodeParts.forEach((part) => {
      part.object.position.copy(part.position);
      if (enabled) part.object.position.addScaledVector(part.direction, isOffice ? 0.14 : 0.32);
    });
  });
}

function loadPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem("pdrrmo-river-preferences") || "{}");
    if (typeof saved.reducedMotion === "boolean") {
      reducedMotion = saved.reducedMotion;
      document.getElementById("setting-reduced-motion").checked = reducedMotion;
    }
    if (typeof saved.sceneLabelsEnabled === "boolean") {
      sceneLabelsEnabled = saved.sceneLabelsEnabled;
      document.getElementById("setting-labels").checked = sceneLabelsEnabled;
    }
  } catch (error) {
    console.warn("Could not load presentation preferences.", error);
  }
}

function savePreferences() {
  try {
    localStorage.setItem("pdrrmo-river-preferences", JSON.stringify({ reducedMotion, sceneLabelsEnabled }));
  } catch (error) {
    console.warn("Could not save presentation preferences.", error);
  }
}

function setupSlider(sliderId, labelId, onChange) {
  const slider = document.getElementById(sliderId);
  const label = document.getElementById(labelId);
  slider.addEventListener("input", (e) => {
    const val = e.target.value;
    label.textContent = `${val} mm/h`;
    onChange(val);
  });
}

function loadScenario(scenario) {
  const upSlider = document.getElementById("slider-up-rain");
  const midSlider = document.getElementById("slider-mid-rain");
  const downSlider = document.getElementById("slider-down-rain");

  switch (scenario) {
    case "normal":
      setStationRain(0, 4.0, upSlider, "slider-up-val");
      setStationRain(1, 2.0, midSlider, "slider-mid-val");
      setStationRain(2, 0.0, downSlider, "slider-down-val");
      break;

    case "monsoon":
      setStationRain(0, 38.0, upSlider, "slider-up-val");
      setStationRain(1, 16.0, midSlider, "slider-mid-val");
      setStationRain(2, 6.0, downSlider, "slider-down-val");
      break;

    case "storm":
      setStationRain(0, 68.0, upSlider, "slider-up-val");
      setStationRain(1, 42.0, midSlider, "slider-mid-val");
      setStationRain(2, 22.0, downSlider, "slider-down-val");
      break;

    case "flashflood":
      setStationRain(0, 95.0, upSlider, "slider-up-val");
      setStationRain(1, 75.0, midSlider, "slider-mid-val");
      setStationRain(2, 45.0, downSlider, "slider-down-val");
      break;
  }
}

function setStationRain(index, rainVal, sliderEl, labelId) {
  SIM_CONFIG.stations[index].rain = rainVal;
  sliderEl.value = rainVal;
  document.getElementById(labelId).textContent = `${rainVal.toFixed(0)} mm/h`;
}

function onWindowResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  if (renderer) renderer.setSize(window.innerWidth, window.innerHeight);
  else resizeFallbackCanvas();
}

window.addEventListener("DOMContentLoaded", init);
