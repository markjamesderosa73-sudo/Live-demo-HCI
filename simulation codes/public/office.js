const canvas = document.getElementById('office-canvas');
const tapOverlay = document.getElementById('tap-overlay');
const appShell = document.getElementById('app-shell');
const connectionIndicator = document.getElementById('connection-indicator');

const state = {
  levels: [2.2, 1.9, 1.4],
  rain: [38, 18, 8],
  alerts: [1, 0, 0],
  maxAlert: 1,
  timeToRiseHours: 2.19,
  peakLevel: 4.28,
  waveSpeedKmh: 4.2,
  manualAlarm: false,
  packetsSent: 0
};

let currentChannel = 0;
let autoCycleTimer = null;
let autoCycleEnabled = false;
let started = false;
let packetPulse = false;
let wakeLockSentinel = null;
let audioContext = null;
let sirenGain = null;
let sirenOscillator = null;
let touchStartX = 0;
let touchStartY = 0;
let lastPacketAt = 0;

function setConnectionStatus(connected) {
  connectionIndicator.classList.toggle('disconnected', !connected);
  const dot = connectionIndicator.querySelector('.dot');
  if (dot) {
    dot.style.background = connected ? '#46d17d' : '#ff874a';
  }
}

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
}

function playSirenTone() {
  if (!audioContext || !sirenGain) return;
  if (!sirenOscillator) {
    sirenOscillator = audioContext.createOscillator();
    sirenOscillator.type = 'sawtooth';
    sirenOscillator.frequency.value = 460;
    sirenOscillator.connect(sirenGain);
    sirenOscillator.start();
  }
  sirenGain.gain.cancelScheduledValues(audioContext.currentTime);
  sirenGain.gain.setTargetAtTime(0.03, audioContext.currentTime, 0.1);
}

function stopSirenTone() {
  if (!sirenOscillator || !sirenGain || !audioContext) return;
  const oscillator = sirenOscillator;
  sirenOscillator = null;
  sirenGain.gain.cancelScheduledValues(audioContext.currentTime);
  sirenGain.gain.setTargetAtTime(0.0, audioContext.currentTime, 0.12);
  setTimeout(() => {
    oscillator.stop();
    oscillator.disconnect();
  }, 140);
}

function requestWakeLock() {
  if (!('wakeLock' in navigator)) return;
  navigator.wakeLock.request('screen').then((lock) => {
    wakeLockSentinel = lock;
  }).catch(() => {});
}

function startApp() {
  started = true;
  tapOverlay.classList.add('hidden');
  ensureAudio();
  if ('orientation' in screen && screen.orientation && typeof screen.orientation.lock === 'function') {
    screen.orientation.lock('landscape').catch(() => {});
  }
  if (document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
  requestWakeLock();
}

function updateAutoCycle() {
  if (!autoCycleEnabled) {
    if (autoCycleTimer) {
      clearInterval(autoCycleTimer);
      autoCycleTimer = null;
    }
    return;
  }

  if (autoCycleTimer) {
    clearInterval(autoCycleTimer);
  }

  autoCycleTimer = setInterval(() => {
    currentChannel = (currentChannel + 1) % 5;
    render();
  }, 6000);
}

function render() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth || window.innerWidth;
  const height = canvas.clientHeight || window.innerHeight;
  canvas.width = Math.max(1, Math.round(width * dpr));
  canvas.height = Math.max(1, Math.round(height * dpr));

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const shouldAlarm = state.maxAlert >= 2 || state.manualAlarm;
  appShell.classList.toggle('alerting', shouldAlarm);
  if (shouldAlarm) {
    const intensity = (Math.sin(Date.now() / 200) + 1) * 0.5;
    if (intensity > 0.4) {
      navigator.vibrate?.([100, 50, 120]);
      playSirenTone();
    } else {
      stopSirenTone();
    }
  } else {
    stopSirenTone();
  }

  drawOfficeScreen(ctx, width, height, state, currentChannel, packetPulse, shouldAlarm);
}

function handlePointerInteraction(event) {
  const deltaX = event.clientX - touchStartX;
  const deltaY = event.clientY - touchStartY;
  if (Math.abs(deltaX) > 30 || Math.abs(deltaY) > 30) {
    currentChannel = (currentChannel + (deltaX < 0 ? 1 : -1) + 5) % 5;
    touchStartX = event.clientX;
    touchStartY = event.clientY;
    render();
    return;
  }

  if (!started) {
    startApp();
  }
  if (autoCycleEnabled) {
    autoCycleEnabled = false;
    updateAutoCycle();
  }
  currentChannel = (currentChannel + 1) % 5;
  render();
}

canvas.addEventListener('pointerdown', (event) => {
  touchStartX = event.clientX;
  touchStartY = event.clientY;
  if (!started) startApp();
  handlePointerInteraction(event);
}, { passive: true });

canvas.addEventListener('pointermove', (event) => {
  if (!started) return;
  const now = Date.now();
  if (now - lastPacketAt < 80) return;
  lastPacketAt = now;
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowRight' || event.key === 'PageDown') {
    currentChannel = (currentChannel + 1) % 5;
    render();
  }
  if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
    currentChannel = (currentChannel + 4) % 5;
    render();
  }
  if (event.key.toLowerCase() === 'f') {
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    } else {
      document.documentElement.requestFullscreen?.();
    }
  }
  if (event.key.toLowerCase() === 'a') {
    autoCycleEnabled = !autoCycleEnabled;
    updateAutoCycle();
  }
});

window.addEventListener('dblclick', () => {
  autoCycleEnabled = !autoCycleEnabled;
  updateAutoCycle();
});

window.addEventListener('resize', render);

const riverClient = RiverClient.connect({
  role: 'office',
  onOpen: () => setConnectionStatus(true),
  onClose: () => setConnectionStatus(false),
  onState: (nextState) => {
    Object.assign(state, nextState || {});
    render();
  },
  onPacket: (packet) => {
    packetPulse = true;
    state.packetsSent = (state.packetsSent || 0) + 1;
    setTimeout(() => {
      packetPulse = false;
      render();
    }, 260);
    render();
  }
});

tapOverlay.addEventListener('pointerdown', () => {
  startApp();
}, { passive: true });

setConnectionStatus(true);
render();
setInterval(render, 120);
