const OFFICE_SCREEN_WIDTH = 2231;
const OFFICE_SCREEN_HEIGHT = 768;
const OFFICE_SCREEN_ASSETS = [
  '/assets/office-screens/river-condition-history.png',
  '/assets/office-screens/upstream-station-reference.png',
  '/assets/office-screens/midstream-station-reference.png',
  '/assets/office-screens/downstream-station-reference.png',
  '/assets/office-screens/forecast-reference.png'
].map((src) => {
  const image = new Image();
  image.src = src;
  return image;
});

const OFFICE_ZONE_STYLES = [
  { name: 'NORMAL', range: '0.5 - 2M', color: '#18e900' },
  { name: 'ALERT', range: '2M - 3M', color: '#ffcb00' },
  { name: 'WARNING', range: '3M - 4M', color: '#ff8b16' },
  { name: 'CRITICAL', range: '4M - 5M', color: '#ff443a' }
];

function getOfficeZone(level) {
  if (level >= 4) return OFFICE_ZONE_STYLES[3];
  if (level >= 3) return OFFICE_ZONE_STYLES[2];
  if (level >= 2) return OFFICE_ZONE_STYLES[1];
  return OFFICE_ZONE_STYLES[0];
}

function drawOfficeScreen(ctx, width, height, state = {}, channel = 0, packetActive = false, alarmActive = false) {
  const image = OFFICE_SCREEN_ASSETS[channel] || OFFICE_SCREEN_ASSETS[0];
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#001c2a';
  ctx.fillRect(0, 0, width, height);

  const scale = Math.min(width / OFFICE_SCREEN_WIDTH, height / OFFICE_SCREEN_HEIGHT);
  const imageWidth = OFFICE_SCREEN_WIDTH * scale;
  const imageHeight = OFFICE_SCREEN_HEIGHT * scale;
  const offsetX = (width - imageWidth) / 2;
  const offsetY = (height - imageHeight) / 2;

  if (image && image.complete && image.naturalWidth > 0) {
    ctx.drawImage(image, offsetX, offsetY, imageWidth, imageHeight);
  }

  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  const levels = Array.isArray(state.levels) ? state.levels : [0, 0, 0];
  const flows = Array.isArray(state.flows) ? state.flows : [0, 0, 0];
  const rain = Array.isArray(state.rain) ? state.rain : [0, 0, 0];
  const etaHours = Math.max(0, Number(state.timeToRiseHours) || 0);
  const etaMinutes = Math.round(etaHours * 60);
  const etaText = `${Math.floor(etaMinutes / 60)}H ${String(etaMinutes % 60).padStart(2, '0')}M`;
  const peak = Number(state.peakLevel) || 1.4;
  const peakZone = getOfficeZone(peak);

  function drawText(text, x, y, font, color, align = 'center') {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  }

  function drawStationValues(stationIndex) {
    const level = Number(levels[stationIndex]) || 0;
    const flow = Number(flows[stationIndex]) || 0;
    const rainfall = Number(rain[stationIndex]) || 0;
    const widthOfCard = 661;

    [97, 817, 1538].forEach((left, cardIndex) => {
      ctx.fillStyle = '#002e45';
      ctx.fillRect(left, 390, widthOfCard - 24, 150);
      const values = [`${level.toFixed(2)} m`, `${flow.toFixed(2)} m/s`, `${rainfall.toFixed(1)} mm/h`];
      const fonts = ['bold 104px Arial', 'bold 96px Arial', 'bold 82px Arial'];
      drawText(values[cardIndex], [414, 1135, 1856][cardIndex], 445, fonts[cardIndex], '#f4f4f4');
    });
  }

  function drawForecastRibbon() {
    ctx.fillStyle = '#001c2a';
    ctx.fillRect(0, 668, OFFICE_SCREEN_WIDTH, OFFICE_SCREEN_HEIGHT - 668);
    drawText(
      `PREDICTIVE FORECAST: WATER RISES DOWNSTREAM IN: ${etaText} - EXPECTED WATER PEAK: ${peak.toFixed(2)}M (${peakZone.name})`,
      OFFICE_SCREEN_WIDTH / 2,
      718,
      'bold 30px Arial',
      '#00e0ef'
    );
  }

  if (channel === 0) {
    for (let stationIndex = 0; stationIndex < 3; stationIndex += 1) {
      const startX = [52, 748, 1440][stationIndex];
      const level = Number(levels[stationIndex]) || 0;
      const flow = Number(flows[stationIndex]) || 0;
      const rainfall = Number(rain[stationIndex]) || 0;

      const valueX = [650, 1340, 2190][stationIndex];
      drawText(`${level.toFixed(2)} m`, valueX, 379, 'bold 34px Arial', '#f4f4f4', 'right');
      drawText(`${flow.toFixed(2)} m/s`, valueX, 445, 'bold 34px Arial', '#f4f4f4', 'right');
      drawText(`${rainfall.toFixed(1)} mm/h`, valueX, 511, 'bold 34px Arial', '#f4f4f4', 'right');
    }
  } else if (channel >= 1 && channel <= 3) {
    const stationIndex = channel - 1;
    drawStationValues(stationIndex);

    ctx.fillStyle = '#557e92';
    ctx.fillRect(0, 0, OFFICE_SCREEN_WIDTH, 102);
    drawText(`PDRRMO BASE RECEIVER: CH ${channel + 1}`, OFFICE_SCREEN_WIDTH / 2, 52, 'bold 40px Arial', '#00dff0');
    drawForecastRibbon();
  } else {
    ctx.fillStyle = '#557e92';
    ctx.fillRect(0, 0, OFFICE_SCREEN_WIDTH, 102);
    drawText('PDRRMO BASE RECEIVER: CH 5', OFFICE_SCREEN_WIDTH / 2, 52, 'bold 40px Arial', '#00dff0');

    ctx.fillStyle = '#002e45';
    ctx.fillRect(240, 360, 560, 165);
    ctx.fillRect(1165, 370, 980, 130);
    drawText(etaText, 520, 456, 'bold 110px Arial', '#00d9eb');
    drawText(`${peak.toFixed(2)} meters`, 1660, 430, 'bold 94px Arial', peakZone.color);

    ctx.fillStyle = '#002e45';
    ctx.fillRect(42, 535, 904, 56);
    drawText(
      `ESTIMATED WATER VELOCITY: ${Number(state.waveSpeedKmh || 0).toFixed(1)} km/h`,
      494,
      563,
      'bold 32px Arial',
      '#c4c4c4'
    );

    drawForecastRibbon();
  }

  if (packetActive || Number(state.packetsSent) > 0) {
    ctx.fillStyle = '#001c2a';
    ctx.fillRect(2040, 12, 176, 54);
    drawText(`RX ${Number(state.packetsSent) || 0}`, 2128, 39, 'bold 26px Arial', packetActive ? '#00e0ef' : '#c4c4c4');
  }

  if (alarmActive) {
    const pulse = (Math.sin(Date.now() / 190) + 1) / 2;
    ctx.strokeStyle = `rgba(255, 68, 58, ${0.5 + pulse * 0.5})`;
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, OFFICE_SCREEN_WIDTH - 12, OFFICE_SCREEN_HEIGHT - 12);
    ctx.fillStyle = pulse > 0.45 ? '#ff443a' : '#ff8b16';
    ctx.beginPath();
    ctx.arc(OFFICE_SCREEN_WIDTH - 48, 132, 18, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
