/* Lantern Hall. First-person 3D maze chase. The warden predicts your next hall. */

const canvas = document.getElementById("view");
const ctx = canvas.getContext("2d");

const HALLS = ["northwest", "northeast", "southwest", "southeast"];
const HALL_LABEL = ["northwest hall", "northeast hall", "southwest hall", "southeast hall"];
const WALLS = ["#ff4d6d", "#38bdf8", "#facc15", "#a78bfa", "#34d399", "#fb923c"];

const game = {
  mode: "title",
  map: [],
  px: 1.5,
  py: 1.5,
  pa: 0,
  keys: {},
  lanterns: [],
  taken: 0,
  exit: { x: 1, y: 1 },
  warden: { x: 3.5, y: 3.5 },
  target: null,
  speed: 1.6,
  history: [0],
  zone: 0,
  hall: "northeast",
  prob: 0,
  lives: 3,
  hurt: 0,
  ambushIn: 1.2,
  ambushBusy: false,
  intel: null,
  token: "",
  wonCount: 0,
  hits: [],
  last: 0,
  z: [],
};

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener("resize", resize);
resize();

function rngOf(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeMaze(rng) {
  const w = 15;
  const h = 15;
  const grid = Array.from({ length: h }, () => Array(w).fill(1));
  const carve = (x, y) => {
    grid[y][x] = 0;
    const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
    for (let i = dirs.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [dirs[i], dirs[j]] = [dirs[j], dirs[i]];
    }
    dirs.forEach(([dx, dy]) => {
      const nx = x + dx;
      const ny = y + dy;
      if (nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1 && grid[ny][nx] === 1) {
        grid[y + dy / 2][x + dx / 2] = 0;
        carve(nx, ny);
      }
    });
  };
  carve(1, 1);
  return grid;
}

function opens() {
  const list = [];
  for (let y = 0; y < game.map.length; y += 1) {
    for (let x = 0; x < game.map[0].length; x += 1) {
      if (game.map[y][x] === 0) list.push({ x, y });
    }
  }
  return list;
}

function neighbors(x, y) {
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => {
    const ny = y + dy;
    const nx = x + dx;
    return game.map[ny] && game.map[ny][nx] === 0;
  }).length;
}

function zoneOf(x, y) {
  const midX = game.map[0].length / 2;
  const midY = game.map.length / 2;
  return (y >= midY ? 2 : 0) + (x >= midX ? 1 : 0);
}

function cellInZone(index) {
  const cells = opens().filter((cell) => zoneOf(cell.x, cell.y) === index);
  if (!cells.length) return null;
  const midX = index % 2 === 0 ? game.map[0].length * 0.25 : game.map[0].length * 0.75;
  const midY = index < 2 ? game.map.length * 0.25 : game.map.length * 0.75;
  cells.sort((a, b) => Math.hypot(a.x - midX, a.y - midY) - Math.hypot(b.x - midX, b.y - midY));
  return cells[0];
}

function blocked(x, y) {
  const r = 0.18;
  return [[-r, -r], [-r, r], [r, -r], [r, r]].some(([a, b]) => {
    const ix = (x + a) | 0;
    const iy = (y + b) | 0;
    return iy < 0 || ix < 0 || iy >= game.map.length || ix >= game.map[0].length || game.map[iy][ix] === 1;
  });
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const scale = Math.max(0, Math.min(1, amount));
  const r = ((n >> 16) & 255) * scale;
  const g = ((n >> 8) & 255) * scale;
  const b = (n & 255) * scale;
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function buildWorld() {
  const rng = rngOf((Date.now() ^ (game.wonCount * 97)) >>> 0);
  game.map = makeMaze(rng);
  game.px = 1.5;
  game.py = 1.5;
  game.pa = 0.4;
  game.taken = 0;
  game.lives = 3;
  game.hurt = 0;
  game.history = [zoneOf(1, 1)];
  game.zone = game.history[0];
  game.target = null;
  game.ambushIn = 1.2;
  const far = opens().filter((cell) => !(cell.x === 1 && cell.y === 1));
  far.sort((a, b) => (b.x + b.y) - (a.x + a.y));
  game.exit = far[0];
  const ends = far.filter((cell) => neighbors(cell.x, cell.y) === 1 && cell !== game.exit);
  const pool = ends.length >= 4 ? ends : far;
  game.lanterns = pool.slice(0, 4).map((cell) => ({ x: cell.x + 0.5, y: cell.y + 0.5, on: true }));
  const hide = far[Math.min(3, far.length - 1)];
  game.warden = { x: hide.x + 0.5, y: hide.y + 0.5 };
}

function bfs(from, to) {
  const w = game.map[0].length;
  const key = (x, y) => y * w + x;
  const start = { x: from.x | 0, y: from.y | 0 };
  const goal = { x: to.x | 0, y: to.y | 0 };
  const queue = [start];
  const prev = new Map();
  prev.set(key(start.x, start.y), null);
  while (queue.length) {
    const cell = queue.shift();
    if (cell.x === goal.x && cell.y === goal.y) break;
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
      const nx = cell.x + dx;
      const ny = cell.y + dy;
      const id = key(nx, ny);
      if (prev.has(id) || !game.map[ny] || game.map[ny][nx] !== 0) return;
      prev.set(id, cell);
      queue.push({ x: nx, y: ny });
    });
  }
  const path = [];
  let cursor = goal;
  if (!prev.has(key(goal.x, goal.y))) return path;
  while (cursor) {
    path.push(cursor);
    cursor = prev.get(key(cursor.x, cursor.y));
  }
  return path.reverse();
}

function moveWarden(dt) {
  if (!game.target || game.hurt > 1.4) return;
  const path = bfs(game.warden, game.target);
  if (path.length < 2) return;
  const next = path[1];
  const tx = next.x + 0.5;
  const ty = next.y + 0.5;
  const dx = tx - game.warden.x;
  const dy = ty - game.warden.y;
  const len = Math.hypot(dx, dy) || 1;
  const step = Math.min(len, game.speed * dt);
  game.warden.x += (dx / len) * step;
  game.warden.y += (dy / len) * step;
}

function catchPlayer() {
  if (game.hurt > 0) return;
  if (Math.hypot(game.warden.x - game.px, game.warden.y - game.py) > 0.48) return;
  game.lives -= 1;
  game.hurt = 2.2;
  game.target = null;
  const far = opens().sort((a, b) => Math.hypot(b.x - game.px, b.y - game.py) - Math.hypot(a.x - game.px, a.y - game.py));
  if (far[0]) {
    game.warden.x = far[0].x + 0.5;
    game.warden.y = far[0].y + 0.5;
  }
  if (game.lives <= 0) {
    game.mode = "lose";
    saveResult(0);
  }
}

function collect() {
  game.lanterns.forEach((lamp) => {
    if (!lamp.on) return;
    if (Math.hypot(lamp.x - game.px, lamp.y - game.py) < 0.45) {
      lamp.on = false;
      game.taken += 1;
    }
  });
  const door = Math.abs(game.px - (game.exit.x + 0.5)) < 0.4 && Math.abs(game.py - (game.exit.y + 0.5)) < 0.4;
  if (door && game.taken >= 4) {
    game.mode = "win";
    saveResult(1);
  }
}

async function ambush() {
  if (game.ambushBusy || game.mode !== "play") return;
  game.ambushBusy = true;
  try {
    const data = await fetch("/api/ambush", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ history: game.history }),
    }).then((response) => response.json());
    if (data.intel) game.intel = data.intel;
    game.hall = data.hall || HALLS[data.index || 0];
    game.prob = data.probs && data.probs[game.hall] ? data.probs[game.hall] : 0;
    game.speed = 1.15 + (data.speed || 0.4) * 1.7;
    const cell = cellInZone(HALLS.indexOf(game.hall));
    if (cell) game.target = cell;
  } catch (err) {
    game.target = game.target || cellInZone(1);
  }
  game.ambushBusy = false;
}

function step(dt) {
  if (game.mode !== "play") return;
  let turn = 0;
  let move = 0;
  let strafe = 0;
  if (game.keys.KeyA || game.keys.ArrowLeft) turn -= 1;
  if (game.keys.KeyD || game.keys.ArrowRight) turn += 1;
  if (game.keys.KeyW || game.keys.ArrowUp) move += 1;
  if (game.keys.KeyS || game.keys.ArrowDown) move -= 1;
  if (game.keys.KeyQ) strafe -= 1;
  if (game.keys.KeyE) strafe += 1;
  game.pa += turn * 2.1 * dt;
  const dirX = Math.cos(game.pa);
  const dirY = Math.sin(game.pa);
  const nx = game.px + (dirX * move + -dirY * strafe) * 2.5 * dt;
  const ny = game.py + (dirY * move + dirX * strafe) * 2.5 * dt;
  if (!blocked(nx, game.py)) game.px = nx;
  if (!blocked(game.px, ny)) game.py = ny;
  const zone = zoneOf(game.px, game.py);
  if (zone !== game.zone) {
    game.zone = zone;
    game.history.push(zone);
    if (game.history.length > 8) game.history.shift();
  }
  if (game.hurt > 0) game.hurt -= dt;
  game.ambushIn -= dt;
  if (game.ambushIn <= 0) {
    game.ambushIn = 2.6;
    ambush();
  }
  moveWarden(dt);
  catchPlayer();
  collect();
}

function cast(width, height) {
  const dirX = Math.cos(game.pa);
  const dirY = Math.sin(game.pa);
  const planeX = -dirY * 0.72;
  const planeY = dirX * 0.72;
  game.z = new Float32Array(width);
  const sky = ctx.createLinearGradient(0, 0, 0, height / 2);
  sky.addColorStop(0, "#38bdf8");
  sky.addColorStop(1, "#fef08a");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height / 2);
  const floor = ctx.createLinearGradient(0, height / 2, 0, height);
  floor.addColorStop(0, "#fb7185");
  floor.addColorStop(1, "#fde68a");
  ctx.fillStyle = floor;
  ctx.fillRect(0, height / 2, width, height / 2);
  for (let x = 0; x < width; x += 1) {
    const cameraX = (2 * x) / width - 1;
    const rayX = dirX + planeX * cameraX;
    const rayY = dirY + planeY * cameraX;
    let mapX = game.px | 0;
    let mapY = game.py | 0;
    const deltaX = rayX === 0 ? 1e30 : Math.abs(1 / rayX);
    const deltaY = rayY === 0 ? 1e30 : Math.abs(1 / rayY);
    let stepX;
    let stepY;
    let sideX;
    let sideY;
    if (rayX < 0) {
      stepX = -1;
      sideX = (game.px - mapX) * deltaX;
    } else {
      stepX = 1;
      sideX = (mapX + 1 - game.px) * deltaX;
    }
    if (rayY < 0) {
      stepY = -1;
      sideY = (game.py - mapY) * deltaY;
    } else {
      stepY = 1;
      sideY = (mapY + 1 - game.py) * deltaY;
    }
    let hit = false;
    let side = 0;
    for (let i = 0; i < 48 && !hit; i += 1) {
      if (sideX < sideY) {
        sideX += deltaX;
        mapX += stepX;
        side = 0;
      } else {
        sideY += deltaY;
        mapY += stepY;
        side = 1;
      }
      if (mapY < 0 || mapX < 0 || mapY >= game.map.length || mapX >= game.map[0].length || game.map[mapY][mapX] === 1) hit = true;
    }
    const dist = Math.max(0.05, side === 0 ? sideX - deltaX : sideY - deltaY);
    game.z[x] = dist;
    const column = Math.min(height, height / dist);
    const top = (height - column) / 2;
    const hex = WALLS[Math.abs(mapX * 3 + mapY * 5) % WALLS.length];
    const dim = (1 / (1 + dist * 0.16)) * (side ? 0.7 : 1);
    ctx.fillStyle = shade(hex, dim);
    ctx.fillRect(x, top, 1, column);
  }
  return { dirX, dirY, planeX, planeY };
}

function billboard(width, height, cam, wx, wy, body, scale) {
  const dx = wx - game.px;
  const dy = wy - game.py;
  const inv = 1 / (cam.planeX * cam.dirY - cam.dirX * cam.planeY);
  const tx = inv * (cam.dirY * dx - cam.dirX * dy);
  const ty = inv * (-cam.planeY * dx + cam.planeX * dy);
  if (ty <= 0.12) return;
  const screenX = (width / 2) * (1 + tx / ty);
  const spriteH = Math.min(height * 0.9, Math.abs(height / ty) * scale);
  const spriteW = spriteH * 0.62;
  const top = height / 2 - spriteH * 0.15;
  const left = screenX - spriteW / 2;
  const start = Math.max(0, left | 0);
  const end = Math.min(width, (left + spriteW) | 0);
  ctx.fillStyle = body;
  let run = -1;
  for (let stripe = start; stripe <= end; stripe += 1) {
    const vis = stripe < end && ty < game.z[stripe];
    if (vis && run < 0) run = stripe;
    if (!vis && run >= 0) {
      ctx.fillRect(run, top, stripe - run, spriteH * 0.72);
      run = -1;
    }
  }
  const mid = screenX | 0;
  if (mid > 1 && mid < width - 1 && ty < game.z[mid]) {
    ctx.fillStyle = "#fff7ed";
    ctx.fillRect(mid - spriteW * 0.12, top + spriteH * 0.16, spriteW * 0.08, spriteH * 0.08);
    ctx.fillRect(mid + spriteW * 0.04, top + spriteH * 0.16, spriteW * 0.08, spriteH * 0.08);
  }
}

function drawWorld() {
  const { width, height } = canvas;
  const cam = cast(width, height);
  game.lanterns.forEach((lamp) => {
    if (lamp.on) billboard(width, height, cam, lamp.x, lamp.y, "#facc15", 0.42);
  });
  const doorOpen = game.taken >= 4;
  billboard(width, height, cam, game.exit.x + 0.5, game.exit.y + 0.5, doorOpen ? "#4ade80" : "#166534", 0.7);
  billboard(width, height, cam, game.warden.x, game.warden.y, "#ff2d6a", 0.85);
  if (game.hurt > 1.5) {
    ctx.fillStyle = "rgba(255, 45, 106, 0.28)";
    ctx.fillRect(0, 0, width, height);
  }
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function button(x, y, w, h, id, label) {
  game.hits.push({ x, y, w, h, id });
  ctx.fillStyle = "#ff4d6d";
  roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 20px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + w / 2, y + h / 2);
}

function paintSky() {
  const { width, height } = canvas;
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#38bdf8");
  sky.addColorStop(0.5, "#fef08a");
  sky.addColorStop(1, "#fb7185");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
}

function drawTitle() {
  const { width, height } = canvas;
  paintSky();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#0f2744";
  ctx.font = "700 15px Segoe UI, sans-serif";
  ctx.fillText("TRACK 2  ·  A CLASSIC MAZE, IN 3D", width / 2, height * 0.22);
  ctx.font = "700 68px Segoe UI, sans-serif";
  ctx.fillStyle = "#ff4d6d";
  ctx.fillText("Lantern Hall", width / 2 + 3, height * 0.34 + 3);
  ctx.fillStyle = "#0f2744";
  ctx.fillText("Lantern Hall", width / 2, height * 0.34);
  ctx.font = "22px Segoe UI, sans-serif";
  ctx.fillText("Walk the halls in first person. The warden predicts the next one you will enter.", width / 2, height * 0.46);
  ctx.font = "18px Segoe UI, sans-serif";
  ctx.fillText("That ambush is the network's choice. A fixed patrol cannot do it.", width / 2, height * 0.52);
  button(width / 2 - 100, height * 0.62, 200, 56, "start", "Start");
  ctx.fillStyle = "#0f2744";
  ctx.font = "16px Segoe UI, sans-serif";
  ctx.fillText("W and S move. A and D turn. Collect 4 lanterns, then the green door.", width / 2, height * 0.78);
  ctx.fillText(`Halls cleared: ${game.wonCount}.`, width / 2, height * 0.84);
}

function drawHud() {
  const { width, height } = canvas;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(255,250,240,0.94)";
  roundRect(16, 16, 460, 78, 12);
  ctx.fill();
  ctx.fillStyle = "#ff4d6d";
  ctx.fillRect(16, 16, 10, 78);
  ctx.fillStyle = "#0f2744";
  ctx.font = "700 18px Segoe UI, sans-serif";
  ctx.fillText(`Lanterns ${game.taken} / 4    Lives ${game.lives}`, 36, 26);
  const sure = game.prob ? `  ·  ${Math.round(game.prob * 100)}%` : "";
  const name = HALL_LABEL[Math.max(0, HALLS.indexOf(game.hall))] || "the next hall";
  ctx.font = "14px Segoe UI, sans-serif";
  ctx.fillText(`Warden is cutting through the ${name}${sure}`, 36, 54);
  ctx.fillStyle = "rgba(255,250,240,0.94)";
  roundRect(width - 168, 16, 152, 152, 12);
  ctx.fill();
  const cell = 8;
  const ox = width - 156;
  const oy = 28;
  for (let y = 0; y < game.map.length; y += 1) {
    for (let x = 0; x < game.map[0].length; x += 1) {
      ctx.fillStyle = game.map[y][x] === 1 ? WALLS[(x * 3 + y) % WALLS.length] : "#fff7ed";
      ctx.fillRect(ox + x * cell, oy + y * cell, cell - 1, cell - 1);
    }
  }
  ctx.fillStyle = "#2563eb";
  ctx.fillRect(ox + game.px * cell - 2, oy + game.py * cell - 2, 5, 5);
  ctx.fillStyle = "#ff2d6a";
  ctx.fillRect(ox + game.warden.x * cell - 2, oy + game.warden.y * cell - 2, 5, 5);
  const line = game.intel
    ? `${game.intel.runtime || "Tutor"} ${game.intel.version || ""} · ${game.intel.device || ""} · ${game.intel.offline ? "offline" : "on the server"}`
    : "Warden runs with the game server";
  ctx.fillStyle = "rgba(255,250,240,0.92)";
  roundRect(12, height - 36, 380, 24, 8);
  ctx.fill();
  ctx.fillStyle = "#0f2744";
  ctx.font = "700 13px Segoe UI, sans-serif";
  ctx.fillText(line, 20, height - 30);
}

function drawEnd(title, line) {
  const { width, height } = canvas;
  paintSky();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#0f2744";
  ctx.font = "700 60px Segoe UI, sans-serif";
  ctx.fillText(title, width / 2, height * 0.36);
  ctx.font = "22px Segoe UI, sans-serif";
  ctx.fillText(line, width / 2, height * 0.48);
  button(width / 2 - 110, height * 0.62, 220, 52, "again", "Play again");
}

function frame(now) {
  const dt = Math.min(0.05, (now - game.last) / 1000 || 0);
  game.last = now;
  game.hits = [];
  step(dt);
  if (game.mode === "title") drawTitle();
  else if (game.mode === "win") drawEnd("The door opens", "The warden kept losing the hall you turned into.");
  else if (game.mode === "lose") drawEnd("The warden caught you", "It was waiting in the hall the model expected.");
  else {
    drawWorld();
    drawHud();
  }
  requestAnimationFrame(frame);
}

async function refreshBoard() {
  try {
    const data = await fetch("/api/board").then((response) => response.json());
    game.wonCount = data.won || 0;
  } catch (err) {
    game.wonCount = game.wonCount || 0;
  }
}

function saveResult(won) {
  if (!game.token) return;
  fetch("/api/clear", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: game.token, lanterns: game.taken, won }),
  }).then(() => refreshBoard());
}

async function begin() {
  if (game.mode === "play") return;
  buildWorld();
  try {
    const health = await fetch("/api/health").then((response) => response.json());
    game.intel = health;
    game.wonCount = health.won || game.wonCount;
  } catch (err) {
    game.intel = null;
  }
  try {
    const run = await fetch("/api/run", { method: "POST" }).then((response) => response.json());
    game.token = run.token || "";
  } catch (err) {
    game.token = "";
  }
  game.mode = "play";
  ambush();
}

function onClick(event) {
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) * (canvas.width / rect.width);
  const y = (event.clientY - rect.top) * (canvas.height / rect.height);
  const hit = game.hits.find((item) => x >= item.x && x <= item.x + item.w && y >= item.y && y <= item.y + item.h);
  if (hit && (hit.id === "start" || hit.id === "again")) begin();
}

function onKey(event) {
  if (["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
    event.preventDefault();
  }
  game.keys[event.code] = event.type === "keydown";
  if (event.type === "keydown" && event.code === "Enter" && game.mode !== "play") begin();
}

window.addEventListener("keydown", onKey);
window.addEventListener("keyup", onKey);
canvas.addEventListener("click", onClick);
requestAnimationFrame(frame);
refreshBoard();
window.__hall = game;
