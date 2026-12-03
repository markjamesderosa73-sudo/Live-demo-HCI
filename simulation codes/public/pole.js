const canvas = document.getElementById('river-canvas');
const tapOverlay = document.getElementById('tap-overlay');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050b12);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 300);
camera.position.set(58, 18, 0);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const controls = new THREE.OrbitControls(camera, canvas);
controls.enablePan = false;
controls.enableZoom = false;
controls.enableRotate = false;
controls.enableDamping = false;
controls.autoRotate = false;
controls.target.set(0, 2.5, 0);
controls.update();

const hemi = new THREE.HemisphereLight(0x9ad6ff, 0x152530, 1.2);
scene.add(hemi);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.1);
dirLight.position.set(12, 24, 8);
dirLight.castShadow = true;
scene.add(dirLight);

const bankMaterial = new THREE.MeshStandardMaterial({ color: 0x1b302a, roughness: 0.95 });
[-19, 19].forEach((x) => {
  const bank = new THREE.Mesh(new THREE.PlaneGeometry(20, 90), bankMaterial);
  bank.rotation.x = -Math.PI / 2;
  bank.position.set(x, -1.8, 0);
  bank.receiveShadow = true;
  scene.add(bank);
});

const stationColors = {
  normal: 0x46d17d,
  alert: 0xffb347,
  warning: 0xff874a,
  critical: 0xff6a5f
};

const stationPositions = [
  new THREE.Vector3(0, 0, -22),
  new THREE.Vector3(0, 0, 0),
  new THREE.Vector3(0, 0, 22)
];

const waterBedY = [0.0, -0.7, -1.4];
const waterMeshes = [];
const stationModels = [];
const rainParticles = [];

function zoneForLevel(level) {
  if (level >= 4.0) return 3;
  if (level >= 3.0) return 2;
  if (level >= 2.0) return 1;
  return 0;
}

function getHexForAlert(alert) {
  const colors = ['#46d17d', '#ffb347', '#ff874a', '#ff6a5f'];
  return colors[alert] || colors[0];
}

function createWaterReach(index, level, bedY, zPos) {
  const geometry = new THREE.PlaneGeometry(18, 22, 24, 24);
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#125363'),
    transparent: true,
    opacity: 0.82,
    emissive: 0x061d25,
    side: THREE.DoubleSide,
    roughness: 0.32,
    metalness: 0.12
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(0, bedY + level, zPos);
  mesh.receiveShadow = true;
  scene.add(mesh);
  waterMeshes.push({ mesh, bedY, alert: 0 });
}

function buildFallbackStation(index, pos) {
  const group = new THREE.Group();

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 1.8, 0.8, 12),
    new THREE.MeshStandardMaterial({ color: 0x263744, roughness: 0.85, metalness: 0.15 })
  );
  base.position.y = 0.35;
  base.castShadow = true;
  group.add(base);

  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.3, 7.4, 12),
    new THREE.MeshStandardMaterial({ color: 0xdee9ef, metalness: 0.6, roughness: 0.2 })
  );
  mast.position.y = 4.3;
  mast.castShadow = true;
  group.add(mast);

  const lensMat = new THREE.MeshStandardMaterial({
    color: 0x2d2f36,
    emissive: stationColors.normal,
    emissiveIntensity: 1.2
  });

  const lens = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.25), lensMat);
  lens.position.set(0, 7.25, 0.25);
  group.add(lens);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.35, 16, 16),
    new THREE.MeshStandardMaterial({ color: 0xff5b4f, emissive: 0xff5b4f, emissiveIntensity: 0.9 })
  );
  beacon.position.set(0.8, 5.6, 0.3);
  group.add(beacon);

  const staff = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 3.5, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x2d3c46, emissive: 0x142a35 })
  );
  staff.position.set(1.6, 1.8, 0);
  group.add(staff);

  group.position.copy(pos);
  scene.add(group);
  stationModels.push({ group, lens, beacon, base });
}

function loadPoleModel(index, pos, fileName) {
  const loader = new THREE.GLTFLoader();
  loader.load(
    `/assets/poles/${fileName}`,
    (gltf) => {
      const model = gltf.scene;
      model.position.copy(pos);
      model.scale.setScalar(1.15);
      model.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      scene.add(model);
      stationModels[index] = { group: model, lens: model, beacon: model, base: model };
    },
    undefined,
    () => {
      buildFallbackStation(index, pos);
    }
  );
}

function createStation(index) {
  const pos = stationPositions[index];
  loadPoleModel(index, pos, ['upstream', 'midstream', 'downstream'][index] + '-pole.glb');
}

for (let i = 0; i < 3; i += 1) {
  createWaterReach(i, 0, waterBedY[i], stationPositions[i].z);
  createStation(i);
}

function createRainField() {
  const count = 1600;
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * 40;
    positions[i * 3 + 1] = 4 + Math.random() * 25;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 58;
    velocities[i] = 10 + Math.random() * 8;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.userData.velocities = velocities;

  const mat = new THREE.PointsMaterial({
    color: 0x9ecbff,
    size: 0.12,
    transparent: true,
    opacity: 0.4,
    depthWrite: false
  });

  const system = new THREE.Points(geom, mat);
  scene.add(system);
  rainParticles.push(system);
}

createRainField();

let audioContext = null;
let sirenTone = null;
let sirenGain = null;
let sirenInterval = null;
let userAudioEnabled = false;

function ensureAudio() {
  if (!audioContext) {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    audioContext = new AudioCtor();
    sirenGain = audioContext.createGain();
    sirenGain.gain.value = 0.0;
    sirenGain.connect(audioContext.destination);
  }

  if (audioContext.state === 'suspended') {
    audioContext.resume();
  }

  userAudioEnabled = true;
  tapOverlay.classList.add('hidden');
}

tapOverlay.addEventListener('pointerdown', ensureAudio);

document.body.addEventListener('pointerdown', ensureAudio);

function startSiren() {
  if (!audioContext || !sirenGain || !userAudioEnabled) return;
  if (sirenTone) return;
  sirenTone = audioContext.createOscillator();
  sirenTone.type = 'sawtooth';
  sirenTone.frequency.value = 580;
  sirenGain.gain.setValueAtTime(0.0, audioContext.currentTime);
  sirenGain.gain.linearRampToValueAtTime(0.04, audioContext.currentTime + 0.1);
  const oscillator = sirenTone;
  oscillator.connect(sirenGain);
  oscillator.start();

  sirenInterval = setInterval(() => {
    const nextFreq = 420 + Math.random() * 250;
    oscillator.frequency.setTargetAtTime(nextFreq, audioContext.currentTime, 0.18);
  }, 260);
}

function stopSiren() {
  if (sirenTone) {
    const oscillator = sirenTone;
    sirenTone = null;
    sirenGain.gain.cancelScheduledValues(audioContext.currentTime);
    sirenGain.gain.setTargetAtTime(0.0, audioContext.currentTime, 0.15);
    setTimeout(() => {
      oscillator.stop();
      oscillator.disconnect();
    }, 220);
  }
  if (sirenInterval) {
    clearInterval(sirenInterval);
    sirenInterval = null;
  }
}

const state = {
  rain: [0, 0, 0],
  levels: [1.2, 1.1, 1.0],
  alerts: [0, 0, 0],
  maxAlert: 0,
  manualAlarm: false
};

function applyState(nextState) {
  if (!nextState) return;
  state.rain = Array.isArray(nextState.rain) ? nextState.rain.slice() : state.rain;
  state.levels = Array.isArray(nextState.levels) ? nextState.levels.slice() : state.levels;
  state.alerts = Array.isArray(nextState.alerts) ? nextState.alerts.slice() : state.alerts;
  state.maxAlert = Number(nextState.maxAlert || 0);
  state.manualAlarm = !!nextState.manualAlarm;

  waterMeshes.forEach((water, index) => {
    const level = Number(state.levels[index] || 0);
    water.mesh.position.y = water.bedY + level;
    const zoneIndex = zoneForLevel(level);
    const zoneColor = new THREE.Color(getHexForAlert(zoneIndex));
    water.mesh.material.color.copy(zoneColor).lerp(new THREE.Color('#125363'), 0.62);
    water.mesh.material.emissive.copy(zoneColor).multiplyScalar(0.035);
    water.mesh.material.opacity = 0.82 + zoneIndex * 0.035;

  });

  stationModels.forEach((station, index) => {
    const zoneIndex = zoneForLevel(state.levels[index] || 0);
    const zoneHex = getHexForAlert(zoneIndex);
    if (station.lens && station.lens !== station.group && station.lens.material && station.lens.material.emissive) {
      station.lens.material.emissive.setHex(Number('0x' + zoneHex.slice(1)));
      station.lens.material.emissiveIntensity = state.maxAlert >= 2 || state.manualAlarm ? 2.5 : 1.2;
    }
  });

  const rainStrength = Math.max(...state.rain, 0);
  if (rainParticles[0]) {
    const particleSystem = rainParticles[0];
    particleSystem.visible = rainStrength > 1;
    const material = particleSystem.material;
    material.opacity = 0.12 + Math.min(rainStrength / 100, 0.7);
  }

  if (state.maxAlert >= 2 || state.manualAlarm) {
    startSiren();
  } else {
    stopSiren();
  }
}

const client = RiverClient.connect({
  role: 'pole',
  onState: (nextState) => applyState(nextState)
});

let cursorTimeout = null;
function resetCursorTimer() {
  document.body.style.cursor = 'auto';
  clearTimeout(cursorTimeout);
  cursorTimeout = setTimeout(() => {
    document.body.style.cursor = 'none';
  }, 1800);
}

window.addEventListener('pointermove', resetCursorTimer);
window.addEventListener('pointerdown', resetCursorTimer);

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
}

document.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() === 'f') {
    toggleFullscreen();
  }
});

function animateRain() {
  if (!rainParticles[0]) return;
  const positions = rainParticles[0].geometry.attributes.position.array;
  const velocities = rainParticles[0].geometry.userData.velocities;
  const maxRain = Math.max(...state.rain, 0);
  for (let i = 0; i < positions.length; i += 3) {
    positions[i + 1] -= velocities[i / 3] * 0.02 * (1 + maxRain / 40);
    positions[i] += 0.02;

    if (positions[i + 1] < 0.8) {
      positions[i + 1] = 20 + Math.random() * 16;
      positions[i] = (Math.random() - 0.5) * 38;
      positions[i + 2] = (Math.random() - 0.5) * 56;
    }
  }
  rainParticles[0].geometry.attributes.position.needsUpdate = true;
}

function renderFrame() {
  controls.update();
  animateRain();
  renderer.render(scene, camera);
  requestAnimationFrame(renderFrame);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
});

requestAnimationFrame(renderFrame);
