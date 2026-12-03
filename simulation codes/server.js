const express = require('express');
const http = require('http');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');
const qr = require('qrcode-terminal');

const PORT = Number(process.env.PORT || 3000);
const publicDir = path.join(__dirname, 'public');
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const GAUGE_ZONES = [
  { name: 'NORMAL', min: 0.5, max: 2.0, color: '#46d17d', rgb: [0.27, 0.82, 0.49] },
  { name: 'ALERT', min: 2.0, max: 3.0, color: '#ffb347', rgb: [1.0, 0.70, 0.28] },
  { name: 'WARNING', min: 3.0, max: 4.0, color: '#ff874a', rgb: [1.0, 0.48, 0.25] },
  { name: 'CRITICAL', min: 4.0, max: 5.0, color: '#ff6a5f', rgb: [1.0, 0.29, 0.26] }
];

const SCENARIO_PRESETS = {
  normal: [4.0, 2.0, 0.0],
  monsoon: [38.0, 16.0, 6.0],
  storm: [68.0, 42.0, 22.0],
  flashflood: [95.0, 75.0, 45.0]
};

function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

function createDefaultState() {
  return {
    rain: [38.0, 16.0, 6.0],
    levels: [3.20, 2.30, 1.25],
    flows: [1.45, 0.80, 0.35],
    alerts: [2, 1, 0],
    maxAlert: 2,
    timeToRiseHours: 2.19,
    peakLevel: 4.28,
    waveSpeedKmh: 4.2,
    timeScale: 1,
    scenario: 'monsoon',
    manualAlarm: false,
    packetsSent: 0
  };
}

let state = createDefaultState();
let packetStationIndex = 0;
const clients = new Set();

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function getZoneIndexForLevel(level) {
  if (level >= 4.0) return 3;
  if (level >= 3.0) return 2;
  if (level >= 2.0) return 1;
  return 0;
}

function applyScenario(name) {
  const preset = SCENARIO_PRESETS[name] || SCENARIO_PRESETS.monsoon;
  state.rain = preset.slice();
  state.scenario = name;
}

function updateHydrology(deltaSeconds) {
  const scaledDelta = deltaSeconds * state.timeScale;
  const up = state.rain[0];
  const midRain = state.rain[1];
  const downRain = state.rain[2];

  const targetUp = 1.0 + (up / 100.0) * 3.8;
  state.levels[0] += (targetUp - state.levels[0]) * (0.15 * scaledDelta);
  state.flows[0] = 0.5 + (state.levels[0] / 5.0) * 2.2;

  const waveCelerity = state.flows[0] * 1.4;
  state.waveSpeedKmh = waveCelerity * 3.6;

  const reachDistanceKm = 16.0;
  if (up > 10.0 || state.levels[0] > 2.0) {
    const travelTimeHours = reachDistanceKm / Math.max(1.0, state.waveSpeedKmh);
    state.timeToRiseHours = Math.max(0.2, travelTimeHours);
    state.peakLevel = Math.min(4.95, 1.1 + (up * 0.045) + (midRain * 0.02) + (downRain * 0.01));
  } else {
    state.timeToRiseHours = 0;
    state.peakLevel = 1.40;
  }

  const targetMid = 0.9 + (midRain / 100.0) * 2.5 + (state.levels[0] - 1.0) * 0.55;
  state.levels[1] += (targetMid - state.levels[1]) * (0.08 * scaledDelta);
  state.flows[1] = 0.3 + (state.levels[1] / 5.0) * 1.5;

  const targetDown = 0.8 + (downRain / 100.0) * 2.0 + (state.levels[1] - 0.9) * 0.65;
  state.levels[2] += (targetDown - state.levels[2]) * (0.04 * scaledDelta);
  state.flows[2] = 0.2 + (state.levels[2] / 5.0) * 1.1;

  state.levels[0] = clamp(state.levels[0], 0.5, 5.0);
  state.levels[1] = clamp(state.levels[1], 0.5, 5.0);
  state.levels[2] = clamp(state.levels[2], 0.5, 5.0);

  state.alerts = state.levels.map(getZoneIndexForLevel);
  state.maxAlert = Math.max(...state.alerts, 0);
}

function sendToClient(ws, message) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(message));
  }
}

function broadcast(message) {
  for (const client of clients) {
    sendToClient(client, message);
  }
}

function broadcastState() {
  broadcast({ type: 'state', state: cloneState(state) });
}

function emitPacket() {
  const stationIndex = packetStationIndex % 3;
  packetStationIndex += 1;
  const packet = {
    type: 'packet',
    station: stationIndex,
    rssi: -40 - Math.random() * 28
  };
  state.packetsSent += 1;
  broadcast(packet);
}

app.get('/siren.m4a', (req, res) => {
  res.type('audio/mp4').sendFile(path.join(__dirname, 'siren.m4a'));
});

app.use(express.static(publicDir));

app.get('/', (req, res) => res.sendFile(path.join(publicDir, 'index.html')));
app.get('/office', (req, res) => res.sendFile(path.join(publicDir, 'office.html')));
app.get('/control', (req, res) => res.sendFile(path.join(publicDir, 'control.html')));
app.get('/manifest.webmanifest', (req, res) => res.sendFile(path.join(publicDir, 'manifest.webmanifest')));
app.get('/sw.js', (req, res) => res.sendFile(path.join(publicDir, 'sw.js')));

wss.on('connection', (ws) => {
  clients.add(ws);
  ws.role = 'unknown';
  ws.isAlive = true;

  sendToClient(ws, { type: 'state', state: cloneState(state) });

  ws.on('message', (raw) => {
    try {
      const message = JSON.parse(raw.toString());

      if (message.role) {
        ws.role = message.role;
        if (message.role === 'control') {
          sendToClient(ws, { type: 'state', state: cloneState(state) });
        }
      }

      if (ws.role !== 'control' || !message.type) {
        return;
      }

      switch (message.type) {
        case 'setRain': {
          const station = Number(message.station);
          const value = Number(message.value);
          if (Number.isFinite(station) && station >= 0 && station <= 2 && Number.isFinite(value)) {
            state.rain[station] = clamp(value, 0, 100);
            const scenarioNames = Object.keys(SCENARIO_PRESETS);
            state.scenario = scenarioNames.find((name) => {
              const preset = SCENARIO_PRESETS[name];
              return preset[0] === state.rain[0] && preset[1] === state.rain[1] && preset[2] === state.rain[2];
            }) || 'custom';
          }
          break;
        }
        case 'setScenario': {
          if (SCENARIO_PRESETS[message.scenario]) {
            applyScenario(message.scenario);
          }
          break;
        }
        case 'setTimeScale': {
          const value = Number(message.value);
          if (value === 1 || value === 5 || value === 15 || value === 60) {
            state.timeScale = value;
          }
          break;
        }
        case 'manualAlarm': {
          state.manualAlarm = Boolean(message.on);
          break;
        }
        default:
          break;
      }
    } catch (error) {
      console.warn('WS message parse failed', error.message);
    }
  });

  ws.on('close', () => clients.delete(ws));
  ws.on('pong', () => {
    ws.isAlive = true;
  });
});

const heartbeat = setInterval(() => {
  for (const client of clients) {
    if (client.isAlive === false) {
      client.terminate();
      clients.delete(client);
      continue;
    }
    client.isAlive = false;
    client.ping();
  }
}, 30000);

const hydrology = setInterval(() => {
  updateHydrology(0.05);
  broadcastState();
}, 50);

const packetTicker = setInterval(() => {
  emitPacket();
}, 3500);

function getLanAddresses() {
  const interfaces = os.networkInterfaces();
  const addresses = [];
  Object.keys(interfaces).forEach((name) => {
    interfaces[name].forEach((entry) => {
      if (entry.family === 'IPv4' && !entry.internal) {
        addresses.push(entry.address);
      }
    });
  });
  if (!addresses.length) {
    addresses.push('127.0.0.1');
  }
  return [...new Set(addresses)];
}

function printLanUrls() {
  const urls = getLanAddresses().map((address) => ({
    address,
    base: `http://${address}:${PORT}`
  }));

  console.log('');
  console.log('River monitoring demo ready. Open these URLs from devices on the same network:');
  urls.forEach(({ address, base }) => {
    console.log(`  ${address}:`);
    console.log(`    /        -> ${base}/`);
    console.log(`    /office -> ${base}/office`);
    console.log(`    /control -> ${base}/control`);
    qr.generate(`${base}/office`, { small: true }, (string) => {
      console.log(`    QR for /office: \n${string}`);
    });
    qr.generate(`${base}/control`, { small: true }, (string) => {
      console.log(`    QR for /control: \n${string}`);
    });
  });
}

server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  printLanUrls();
});

process.on('SIGINT', () => {
  clearInterval(heartbeat);
  clearInterval(hydrology);
  clearInterval(packetTicker);
  server.close(() => process.exit(0));
});
