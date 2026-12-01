const ROAD_HALF = 8.5;
const PLAYER_Z = 6;
const MAX_GAP = 28;
const START_SPEED = 20;

const main = document.getElementById('runner');
const canvas = document.getElementById('track');
const ctx = canvas.getContext('2d');
const actionButton = document.getElementById('action');
const overlay = document.getElementById('overlay');
const subtitle = document.getElementById('subtitle');
const statusNode = document.getElementById('status');
const distanceNode = document.getElementById('distance');
const bestNode = document.getElementById('best');
const gapNode = document.getElementById('gap');
const gapFill = document.getElementById('gapFill');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let lang = 'ru';
try {
  if (localStorage.getItem('escape_lava_language') === 'en') lang = 'en';
} catch {
  /* default */
}
document.documentElement.lang = lang;

const copy = {
  ru: {
    title: '\u041f\u043e\u0431\u0435\u0433 \u043f\u043e \u0441\u043a\u043b\u043e\u043d\u0443',
    hint: 'A/D \u0438\u043b\u0438 \u0441\u0442\u0440\u0435\u043b\u043a\u0438 \u2014 \u0434\u0432\u0438\u0436\u0435\u043d\u0438\u0435, Space/W \u2014 \u043f\u0440\u044b\u0436\u043e\u043a, P/Esc \u2014 \u043f\u0430\u0443\u0437\u0430',
    back: '\u2190 \u041c\u0435\u043d\u044e',
    backAria: '\u0412\u0435\u0440\u043d\u0443\u0442\u044c\u0441\u044f \u0432 \u043c\u0435\u043d\u044e',
    distanceLabel: '\u0414\u0438\u0441\u0442\u0430\u043d\u0446\u0438\u044f',
    bestLabel: '\u041b\u0443\u0447\u0448\u0438\u0439',
    gapLabel: '\u0414\u043e \u043b\u0430\u0432\u044b',
    readySubtitle: '\u041d\u0438\u0437\u043a\u0438\u0435 \u0431\u0430\u0440\u044c\u0435\u0440\u044b \u043f\u0440\u044b\u0433\u0430\u0439, \u0432\u044b\u0441\u043e\u043a\u0438\u0435 \u0441\u043a\u0430\u043b\u044b \u043e\u0431\u0445\u043e\u0434\u0438. \u041d\u0435 \u0434\u0430\u0439 \u043b\u0430\u0432\u0435 \u0434\u043e\u0433\u043d\u0430\u0442\u044c!',
    pausedSubtitle: '\u041f\u0430\u0443\u0437\u0430. \u041b\u0430\u0432\u0430 \u0436\u0434\u0451\u0442.',
    caughtSubtitle: '\u041b\u0430\u0432\u0430 \u0434\u043e\u0433\u043d\u0430\u043b\u0430!',
    start: '\u0421\u0422\u0410\u0420\u0422',
    resume: '\u041f\u0420\u041e\u0414\u041e\u041b\u0416\u0418\u0422\u042c',
    retry: '\u0415\u0429\u0401 \u0420\u0410\u0417',
    runningStatus: '\u0417\u0430\u0431\u0435\u0433 \u043d\u0430\u0447\u0430\u043b\u0441\u044f',
    pausedStatus: '\u041f\u0430\u0443\u0437\u0430',
    caughtStatus: '\u041b\u0430\u0432\u0430 \u0434\u043e\u0433\u043d\u0430\u043b\u0430',
    meter: '\u043c',
    runLine: (distance, best) => `\u0417\u0430\u0431\u0435\u0433: ${distance} \u043c \u00b7 \u041b\u0443\u0447\u0448\u0438\u0439: ${best} \u043c`,
    titleTag: 'Escape Lava 3.2 - \u041f\u043e\u0431\u0435\u0433 \u043f\u043e \u0441\u043a\u043b\u043e\u043d\u0443'
  },
  en: {
    title: 'Downhill Escape',
    hint: 'A/D or arrows \u2014 move, Space/W \u2014 jump, P/Esc \u2014 pause',
    back: '\u2190 Menu',
    backAria: 'Back to menu',
    distanceLabel: 'DISTANCE',
    bestLabel: 'BEST',
    gapLabel: 'LAVA GAP',
    readySubtitle: 'Jump the low amber barriers. Dodge the tall dark rocks. Do not let lava catch you!',
    pausedSubtitle: 'Paused. The lava is waiting.',
    caughtSubtitle: 'The lava caught you!',
    start: 'START',
    resume: 'RESUME',
    retry: 'RETRY',
    runningStatus: 'Run started',
    pausedStatus: 'Paused',
    caughtStatus: 'The lava caught you',
    meter: 'm',
    runLine: (distance, best) => `Run: ${distance} m \u00b7 Best: ${best} m`,
    titleTag: 'Escape Lava 3.2 - Downhill Escape'
  }
}[lang];

const waves = [
  [{ x: 0, w: 3.5, low: true }],
  [{ x: -4, w: 5.5, low: false }],
  [{ x: 3.5, w: 6, low: false }],
  [{ x: -5, w: 4, low: false }, { x: 4.8, w: 4, low: true }],
  [{ x: 0, w: 7.5, low: true }],
  [{ x: -4.5, w: 5, low: true }, { x: 4.2, w: 5, low: false }],
  [{ x: 1, w: 6, low: true }]
];

let state = 'ready';
let distance = 0;
let best = 0;
let gap = MAX_GAP;
let x = 0;
let vx = 0;
let height = 0;
let vy = 0;
let obstacles = [];
let nextSpawn = 52;
let wave = 0;
let hitFlash = 0;
let lastFrameTime = performance.now();
let lastDistanceShown = -1;
let lastBestShown = -1;
let lastGapShown = -1;
const pressed = new Set();
const leftKeys = ['ArrowLeft', 'KeyA'];
const rightKeys = ['ArrowRight', 'KeyD'];

try {
  best = Math.max(0, Math.floor(Number(localStorage.getItem('escape_lava_runner_best')) || 0));
} catch {
  best = 0;
}

function project(xUnit, yUnit, zUnit) {
  const scale = 330 / (Math.max(0, zUnit) + 10);
  return [480 + xUnit * scale, 132 + (16 - yUnit) * scale];
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function formatMeters(value) {
  return `${Math.max(0, Math.floor(value))} ${copy.meter}`;
}

function setText(selector, value) {
  const node = document.querySelector(selector);
  if (node) node.textContent = value;
}

function localize() {
  document.title = copy.titleTag;
  document.querySelectorAll('[data-label], [data-aria]').forEach((node) => {
    const label = node.getAttribute('data-label');
    if (label && copy[label]) node.textContent = copy[label];
    const aria = node.getAttribute('data-aria');
    if (aria && copy[aria]) node.setAttribute('aria-label', copy[aria]);
  });
}

function updateHud(force = false) {
  const shownDistance = Math.floor(distance);
  const shownBest = Math.floor(best);
  const shownGap = Math.max(0, Math.floor(gap));
  if (force || shownDistance !== lastDistanceShown) {
    distanceNode.textContent = formatMeters(shownDistance);
    lastDistanceShown = shownDistance;
  }
  if (force || shownBest !== lastBestShown) {
    bestNode.textContent = formatMeters(shownBest);
    lastBestShown = shownBest;
  }
  if (force || shownGap !== lastGapShown) {
    gapNode.textContent = formatMeters(shownGap);
    lastGapShown = shownGap;
  }
  gapFill.style.transform = `scaleX(${clamp(gap / MAX_GAP, 0, 1)})`;
}

function resetRun() {
  pressed.clear();
  distance = 0;
  gap = MAX_GAP;
  x = 0;
  vx = 0;
  height = 0;
  vy = 0;
  obstacles = [];
  nextSpawn = 52;
  wave = 0;
  hitFlash = 0;
  spawnObstacles();
  updateHud(true);
}

function setState(next) {
  state = next;
  main.dataset.state = next;
  overlay.inert = next === 'running';
  if (next === 'ready') {
    subtitle.textContent = copy.readySubtitle;
    actionButton.textContent = copy.start;
  } else if (next === 'paused') {
    subtitle.textContent = copy.pausedSubtitle;
    actionButton.textContent = copy.resume;
    statusNode.textContent = copy.pausedStatus;
  } else if (next === 'caught') {
    subtitle.textContent = `${copy.caughtSubtitle} ${copy.runLine(Math.floor(distance), Math.floor(best))}`;
    actionButton.textContent = copy.retry;
    statusNode.textContent = copy.caughtStatus;
  } else if (next === 'running') {
    statusNode.textContent = copy.runningStatus;
  }
}

function saveBest() {
  best = Math.max(best, Math.floor(distance));
  try {
    localStorage.setItem('escape_lava_runner_best', String(best));
  } catch {
    /* Best remains in memory. */
  }
  updateHud(true);
}

function startRun() {
  resetRun();
  setState('running');
  actionButton.blur();
  canvas.focus({ preventScroll: true });
}

function pauseRun() {
  if (state !== 'running') return;
  pressed.clear();
  setState('paused');
}

function resumeRun() {
  if (state !== 'paused') return;
  setState('running');
  actionButton.blur();
  canvas.focus({ preventScroll: true });
}

function catchPlayer() {
  if (state !== 'running') return;
  pressed.clear();
  saveBest();
  setState('caught');
}

function activate() {
  if (state === 'running') return;
  if (state === 'paused') resumeRun();
  else startRun();
}

function jump() {
  if (state !== 'running' || height !== 0) return;
  vy = 8.5;
}

function spawnObstacles() {
  while (nextSpawn - distance < 115) {
    for (const entry of waves[wave]) {
      obstacles.push({ ...entry, at: nextSpawn, passed: false });
    }
    wave = (wave + 1) % waves.length;
    nextSpawn += 28;
  }
}

function update(dt) {
  const direction = (rightKeys.some((key) => pressed.has(key)) ? 1 : 0) - (leftKeys.some((key) => pressed.has(key)) ? 1 : 0);
  const targetVx = direction * 10;
  vx += (targetVx - vx) * Math.min(1, dt * 12);
  x = clamp(x + vx * dt, -ROAD_HALF + 0.65, ROAD_HALF - 0.65);
  if (height > 0 || vy > 0) {
    vy -= 21 * dt;
    height = Math.max(0, height + vy * dt);
    if (height === 0) vy = 0;
  }
  const speed = Math.min(38, START_SPEED + distance * 0.025);
  distance += speed * dt;
  spawnObstacles();
  for (const obstacle of obstacles) {
    const z = obstacle.at - distance;
    if (!obstacle.passed && z <= PLAYER_Z) {
      obstacle.passed = true;
      const overlaps = Math.abs(x - obstacle.x) < obstacle.w / 2 + 0.48;
      const blocked = !obstacle.low || height < 0.84;
      if (overlaps && blocked) {
        gap -= 11;
        hitFlash = 0.45;
      }
    }
  }
  obstacles = obstacles.filter((obstacle) => obstacle.at - distance > -10);
  gap = Math.min(MAX_GAP, gap + dt * 0.45);
  hitFlash = Math.max(0, hitFlash - dt);
  if (gap <= 0) catchPlayer();
  updateHud();
}

function polygon(points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeLine(a, b, color, width = 1) {
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function drawBackground() {
  const sky = ctx.createLinearGradient(0, 0, 0, 600);
  sky.addColorStop(0, '#050814');
  sky.addColorStop(0.44, '#111827');
  sky.addColorStop(1, '#2b0b07');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 960, 600);

  ctx.fillStyle = 'rgba(249, 115, 22, 0.14)';
  ctx.beginPath();
  ctx.ellipse(480, 164, 390, 92, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#0b1020';
  ctx.beginPath();
  ctx.moveTo(0, 172);
  for (let px = 0; px <= 960; px += 48) {
    const peak = 112 + Math.sin(px * 0.031) * 18 + Math.sin(px * 0.083) * 10;
    ctx.lineTo(px + 24, peak);
    ctx.lineTo(px + 48, 172);
  }
  ctx.lineTo(960, 260);
  ctx.lineTo(0, 260);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#131a2b';
  ctx.beginPath();
  ctx.moveTo(0, 220);
  for (let px = 0; px <= 960; px += 64) {
    const peak = 154 + Math.cos(px * 0.025) * 20 + Math.sin(px * 0.057) * 9;
    ctx.lineTo(px + 32, peak);
    ctx.lineTo(px + 64, 220);
  }
  ctx.lineTo(960, 330);
  ctx.lineTo(0, 330);
  ctx.closePath();
  ctx.fill();

  const haze = ctx.createRadialGradient(480, 505, 40, 480, 505, 470);
  haze.addColorStop(0, 'rgba(255, 209, 102, 0.35)');
  haze.addColorStop(0.42, 'rgba(249, 115, 22, 0.18)');
  haze.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 120, 960, 480);
}

function drawRoad() {
  const nearL = project(-ROAD_HALF, 0, 0);
  const nearR = project(ROAD_HALF, 0, 0);
  const farL = project(-ROAD_HALF, 0, 115);
  const farR = project(ROAD_HALF, 0, 115);
  polygon([nearL, nearR, farR, farL], '#111a2c');

  const centerGlow = ctx.createLinearGradient(0, farL[1], 0, nearL[1]);
  centerGlow.addColorStop(0, 'rgba(103, 232, 249, 0.03)');
  centerGlow.addColorStop(1, 'rgba(249, 115, 22, 0.12)');
  polygon([nearL, nearR, farR, farL], centerGlow);

  strokeLine(nearL, farL, 'rgba(251, 146, 60, 0.76)', 3);
  strokeLine(nearR, farR, 'rgba(251, 146, 60, 0.76)', 3);
  strokeLine(project(-ROAD_HALF - 0.45, 0, 0), project(-ROAD_HALF - 0.45, 0, 115), 'rgba(103, 232, 249, 0.16)', 2);
  strokeLine(project(ROAD_HALF + 0.45, 0, 0), project(ROAD_HALF + 0.45, 0, 115), 'rgba(103, 232, 249, 0.16)', 2);

  for (let k = 0; k < 17; k++) {
    const z = k * 8 - (distance % 8);
    if (z < 0.2 || z > 115) continue;
    const left = project(-ROAD_HALF, 0, z);
    const right = project(ROAD_HALF, 0, z);
    const alpha = clamp(1 - z / 115, 0.1, 0.72);
    strokeLine(left, right, `rgba(103, 232, 249, ${alpha * 0.28})`, Math.max(1, 7 - z * 0.06));
  }

  if (!reducedMotion) {
    for (let i = 0; i < 12; i++) {
      const z = ((i * 13 + distance * 1.7) % 105) + 4;
      const side = i % 2 === 0 ? -1 : 1;
      const a = project(side * (ROAD_HALF + 1.2), 0, z);
      const b = project(side * (ROAD_HALF + 2.3), 0, Math.min(115, z + 5));
      strokeLine(a, b, `rgba(251, 146, 60, ${clamp(1 - z / 110, 0.05, 0.5)})`, 2);
    }
  }
}

function drawLava() {
  const frontZ = PLAYER_Z - 4 * clamp(gap / MAX_GAP, 0, 1);
  const urgency = 1 - clamp(gap / MAX_GAP, 0, 1);
  const samples = [];
  for (let i = 0; i <= 28; i++) {
    const xUnit = -12 + (24 * i) / 28;
    const point = project(xUnit, 0, frontZ);
    point[1] += Math.sin(distance * 0.18 + i * 0.9) * (2.5 + urgency * 4);
    samples.push(point);
  }
  const bottomRight = project(12, 0, 0);
  const bottomLeft = project(-12, 0, 0);
  ctx.beginPath();
  ctx.moveTo(samples[0][0], samples[0][1]);
  for (const point of samples.slice(1)) ctx.lineTo(point[0], point[1]);
  ctx.lineTo(bottomRight[0], bottomRight[1] + 70);
  ctx.lineTo(bottomLeft[0], bottomLeft[1] + 70);
  ctx.closePath();
  const lava = ctx.createLinearGradient(0, samples[0][1] - 20, 0, 620);
  lava.addColorStop(0, `rgba(255, 209, 102, ${0.72 + urgency * 0.2})`);
  lava.addColorStop(0.28, `rgba(249, 115, 22, ${0.82 + urgency * 0.12})`);
  lava.addColorStop(1, 'rgba(124, 45, 18, 0.96)');
  ctx.fillStyle = lava;
  ctx.fill();
  strokeLine(samples[0], samples[samples.length - 1], `rgba(255, 209, 102, ${0.45 + urgency * 0.5})`, 3 + urgency * 4);
}

function drawObstacle(obstacle) {
  const z = obstacle.at - distance;
  const h = obstacle.low ? 0.85 : 3.1;
  const depth = obstacle.low ? 1.2 : 1.7;
  const left = obstacle.x - obstacle.w / 2;
  const right = obstacle.x + obstacle.w / 2;
  const frontZ = Math.max(0, z);
  const backZ = Math.max(0, z + depth);
  const fbL = project(left, 0, frontZ);
  const fbR = project(right, 0, frontZ);
  const ftL = project(left, h, frontZ);
  const ftR = project(right, h, frontZ);
  const btL = project(left, h, backZ);
  const btR = project(right, h, backZ);
  const bbL = project(left, 0, backZ);
  const bbR = project(right, 0, backZ);
  const colors = obstacle.low
    ? { front: '#d97706', side: '#92400e', top: '#fdba74', edge: 'rgba(255, 209, 102, 0.8)' }
    : { front: '#1e293b', side: '#0f172a', top: '#475569', edge: 'rgba(103, 232, 249, 0.34)' };
  polygon([ftL, btL, bbL, fbL], colors.side);
  polygon([ftR, fbR, bbR, btR], colors.side);
  polygon([ftL, ftR, btR, btL], colors.top);
  polygon([ftL, ftR, fbR, fbL], colors.front);
  strokeLine(ftL, ftR, colors.edge, obstacle.low ? 3 : 2);
  if (obstacle.low) {
    const midA = project(obstacle.x - obstacle.w * 0.22, h * 0.52, frontZ);
    const midB = project(obstacle.x, h * 0.18, frontZ);
    const midC = project(obstacle.x + obstacle.w * 0.22, h * 0.52, frontZ);
    strokeLine(midA, midB, '#fff7ed', 2);
    strokeLine(midB, midC, '#fff7ed', 2);
  } else {
    const crackA = project(obstacle.x - obstacle.w * 0.18, h * 0.88, frontZ);
    const crackB = project(obstacle.x - obstacle.w * 0.05, h * 0.35, frontZ);
    const crackC = project(obstacle.x + obstacle.w * 0.1, h * 0.58, frontZ);
    strokeLine(crackA, crackB, 'rgba(103, 232, 249, 0.42)', 2);
    strokeLine(crackB, crackC, 'rgba(103, 232, 249, 0.24)', 2);
  }
}

function drawRider() {
  const scale = 330 / (PLAYER_Z + 10);
  const ground = project(x, 0, PLAYER_Z);
  const feet = project(x, height, PLAYER_Z);
  const shadowWidth = scale * (1.45 - clamp(height / 5, 0, 0.5));
  ctx.beginPath();
  ctx.ellipse(ground[0], ground[1] + 4, shadowWidth, scale * 0.24, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(0, 0, 0, ${0.44 - clamp(height / 8, 0, 0.22)})`;
  ctx.fill();

  const bodyW = scale * 1.02;
  const bodyH = scale * 1.32;
  const head = scale * 0.72;
  const legH = scale * 0.55;
  const cx = feet[0];
  const bottom = feet[1];
  ctx.fillStyle = '#7c2d12';
  ctx.fillRect(cx - bodyW * 0.42, bottom - legH, bodyW * 0.28, legH);
  ctx.fillRect(cx + bodyW * 0.14, bottom - legH, bodyW * 0.28, legH);
  ctx.fillStyle = '#f97316';
  ctx.fillRect(cx - bodyW / 2, bottom - legH - bodyH, bodyW, bodyH);
  ctx.fillStyle = '#fb923c';
  ctx.fillRect(cx - bodyW / 2, bottom - legH - bodyH, bodyW, bodyH * 0.22);
  ctx.fillStyle = '#17243a';
  ctx.fillRect(cx - head / 2, bottom - legH - bodyH - head * 0.86, head, head);
  ctx.fillStyle = '#67e8f9';
  ctx.fillRect(cx - head * 0.31, bottom - legH - bodyH - head * 0.56, head * 0.62, head * 0.18);
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(cx - bodyW * 0.18, bottom - legH - bodyH * 0.68, bodyW * 0.36, bodyW * 0.12);
}

function render() {
  drawBackground();
  drawRoad();
  drawLava();
  const visible = obstacles
    .map((obstacle) => ({ obstacle, z: obstacle.at - distance }))
    .filter((entry) => entry.z > -8 && entry.z < 118);
  visible
    .filter((entry) => entry.z >= PLAYER_Z)
    .sort((a, b) => b.z - a.z)
    .forEach((entry) => drawObstacle(entry.obstacle));
  drawRider();
  visible
    .filter((entry) => entry.z < PLAYER_Z)
    .sort((a, b) => b.z - a.z)
    .forEach((entry) => drawObstacle(entry.obstacle));

  if (hitFlash > 0 && !reducedMotion) {
    ctx.fillStyle = `rgba(249, 115, 22, ${hitFlash * 0.32})`;
    ctx.fillRect(0, 0, 960, 600);
  }
  if (state === 'paused') {
    ctx.fillStyle = 'rgba(8, 5, 16, 0.32)';
    ctx.fillRect(0, 0, 960, 600);
  }
}

let renderedState;
function frame(now) {
  const dt = Math.min((now - lastFrameTime) / 1000, 0.05);
  lastFrameTime = now;
  if (state === 'running' || state !== renderedState) {
    if (state === 'running') update(dt);
    render();
    renderedState = state;
  }
  requestAnimationFrame(frame);
}

window.addEventListener('keydown', (event) => {
  const { code } = event;
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
  if ((code === 'Space' || code === 'Enter') && event.target instanceof HTMLElement && event.target.closest('button, a')) return;

  const movement = leftKeys.includes(code) || rightKeys.includes(code);
  const jumpKey = code === 'Space' || code === 'ArrowUp' || code === 'KeyW';
  if (movement || jumpKey) event.preventDefault();

  if (movement) {
    pressed.add(code);
    return;
  }
  if ((code === 'KeyP' || code === 'Escape') && !event.repeat) {
    if (state === 'running') pauseRun();
    else if (state === 'paused') resumeRun();
    return;
  }
  if (code === 'Enter' && !event.repeat && state !== 'running') {
    activate();
    return;
  }
  if (jumpKey && !event.repeat) {
    if (state === 'running') jump();
    else if (code === 'Space') activate();
  }
});

window.addEventListener('keyup', (event) => {
  pressed.delete(event.code);
});

window.addEventListener('blur', () => {
  pressed.clear();
  pauseRun();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pressed.clear();
    pauseRun();
  }
});

actionButton.addEventListener('click', activate);

localize();
resetRun();
setState('ready');
updateHud(true);
requestAnimationFrame(frame);
