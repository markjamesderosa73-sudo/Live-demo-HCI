const DEFAULT_STATE = {
  rain: [38, 16, 6],
  levels: [3.2, 2.3, 1.25],
  maxAlert: 1,
  timeScale: 1,
  scenario: 'monsoon',
  manualAlarm: false,
  timeToRiseHours: 2.19,
  peakLevel: 4.28,
  packetsSent: 0
};

const state = Object.assign({}, DEFAULT_STATE);
const sliderEls = [
  document.getElementById('rain-0'),
  document.getElementById('rain-1'),
  document.getElementById('rain-2')
];
const valueEls = [
  document.getElementById('rain-0-value'),
  document.getElementById('rain-1-value'),
  document.getElementById('rain-2-value')
];
const scenarioButtons = Array.from(document.querySelectorAll('.scenario-button'));
const timeButtons = Array.from(document.querySelectorAll('.time-button'));
const alarmButton = document.getElementById('manual-alarm-toggle');
const connectionIndicator = document.getElementById('connection-indicator');

function zoneLabelForLevel(level) {
  if (level >= 4.0) return 'CRITICAL';
  if (level >= 3.0) return 'WARNING';
  if (level >= 2.0) return 'ALERT';
  return 'NORMAL';
}

function updateScenarioButtons() {
  scenarioButtons.forEach((button) => {
    const active = button.dataset.scenario === state.scenario;
    button.classList.toggle('active', active);
  });
}

function updateTimeButtons() {
  timeButtons.forEach((button) => {
    const active = Number(button.dataset.timeScale) === Number(state.timeScale);
    button.classList.toggle('active', active);
  });
}

function updateValueLabels() {
  sliderEls.forEach((slider, index) => {
    valueEls[index].textContent = `${slider.value} mm/h`;
  });
}

function updateReadout() {
  document.getElementById('level-up').textContent = `${Number(state.levels[0]).toFixed(2)} m`;
  document.getElementById('level-mid').textContent = `${Number(state.levels[1]).toFixed(2)} m`;
  document.getElementById('level-down').textContent = `${Number(state.levels[2]).toFixed(2)} m`;
  document.getElementById('max-alert').textContent = zoneLabelForLevel(state.levels[0] || 0);
  const totalMinutes = Math.round((Number(state.timeToRiseHours) || 0) * 60);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  document.getElementById('eta-value').textContent = `${hours}h ${mins}m`;
  document.getElementById('packet-value').textContent = String(state.packetsSent || 0);

  const status = state.maxAlert >= 2 || state.manualAlarm ? 'WARN' : 'NORMAL';
  document.getElementById('max-alert').textContent = status === 'WARN' ? 'WARNING' : zoneLabelForLevel(Math.max(...state.levels));
}

function sendRainValue(station, value) {
  riverClient.send({ type: 'setRain', station, value });
}

function relationToScenario() {
  const preset = RiverClient.SCENARIO_PRESETS[state.scenario];
  if (preset) {
    state.rain = preset.slice();
    sliderEls.forEach((slider, index) => {
      slider.value = String(state.rain[index]);
    });
    updateValueLabels();
    riverClient.send({ type: 'setScenario', scenario: state.scenario });
  }
}

function setupRainSliders() {
  sliderEls.forEach((slider, index) => {
    slider.addEventListener('input', () => {
      const value = Number(slider.value);
      state.rain[index] = value;
      valueEls[index].textContent = `${value} mm/h`;
      sendRainValue(index, value);
    });
  });
}

function setupScenarioButtons() {
  scenarioButtons.forEach((button) => {
    button.addEventListener('click', () => {
      state.scenario = button.dataset.scenario;
      updateScenarioButtons();
      relationToScenario();
    });
  });
}

function setupTimeButtons() {
  timeButtons.forEach((button) => {
    button.addEventListener('click', () => {
      state.timeScale = Number(button.dataset.timeScale);
      riverClient.send({ type: 'setTimeScale', value: state.timeScale });
      updateTimeButtons();
    });
  });
}

function setupAlarmButton() {
  alarmButton.addEventListener('pointerdown', () => {
    state.manualAlarm = !state.manualAlarm;
    alarmButton.classList.toggle('engaged', state.manualAlarm);
    riverClient.send({ type: 'manualAlarm', on: state.manualAlarm });
  });
}

function setConnectionStatus(connected) {
  const dot = connectionIndicator.querySelector('.dot');
  if (dot) {
    dot.style.background = connected ? '#46d17d' : '#ff874a';
  }
}

const riverClient = RiverClient.connect({
  role: 'control',
  onOpen: () => setConnectionStatus(true),
  onClose: () => setConnectionStatus(false),
  onState: (nextState) => {
    if (!nextState) return;
    Object.assign(state, nextState);
    sliderEls.forEach((slider, index) => {
      slider.value = String(state.rain[index] || 0);
    });
    updateValueLabels();
    updateScenarioButtons();
    updateTimeButtons();
    updateReadout();
  },
  onPacket: (packet) => {
    state.packetsSent = Number(state.packetsSent || 0) + 1;
    updateReadout();
  }
});

setupRainSliders();
setupScenarioButtons();
setupTimeButtons();
setupAlarmButton();
updateValueLabels();
updateReadout();
setConnectionStatus(true);
