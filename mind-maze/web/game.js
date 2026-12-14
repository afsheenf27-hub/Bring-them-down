/* Clear the Ward. PS01 Rebuild India. Turn the floor tiles. Open the city line. */

const canvas = document.getElementById("view");
const ctx = canvas.getContext("2d");

const SKILL_ORDER = ["flood", "traffic", "water", "drain", "waste"];
const SKILL_LABEL = { flood: "Flood", traffic: "Traffic", water: "Water", drain: "Drains", waste: "Waste" };

const game = {
  mode: "title",
  room: null,
  level: 0,
  hits: [],
  intel: null,
  skill: "flood",
  difficulty: 1,
  probs: null,
  mastery: [0.35, 0.35, 0.35, 0.35, 0.35],
  attempts: [0, 0, 0, 0, 0],
  lastSkill: 0,
  lastCorrect: 1,
  runToken: "",
  roomsSaved: 0,
  busy: false,
  last: 0,
  wait: 0,
};

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener("resize", resize);
resize();

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const CHIP = ["#0ea5e9", "#f97316", "#14b8a6", "#65a30d", "#e11d48"];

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

function paintMenuSky() {
  const { width, height } = canvas;
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#38bdf8");
  sky.addColorStop(0.45, "#fef08a");
  sky.addColorStop(1, "#86efac");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#fff4a8";
  ctx.beginPath();
  ctx.arc(width * 0.86, height * 0.12, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  [[0.14, 0.14, 70], [0.24, 0.18, 46], [0.7, 0.1, 54]].forEach(([x, y, r]) => {
    ctx.beginPath();
    ctx.ellipse(width * x, height * y, r, r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawTitle() {
  const { width, height } = canvas;
  paintMenuSky();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#0f2744";
  ctx.font = "700 15px Segoe UI, sans-serif";
  ctx.fillText("PS01  ·  REBUILD INDIA  ·  OPENVINO ON THIS PC", width / 2, height * 0.16);
  ctx.font = "700 68px Segoe UI, sans-serif";
  ctx.fillStyle = "#ff4d6d";
  ctx.fillText("Clear the Ward", width / 2 + 3, height * 0.28 + 3);
  ctx.fillStyle = "#0f2744";
  ctx.fillText("Clear the Ward", width / 2, height * 0.28);
  ctx.font = "22px Segoe UI, sans-serif";
  ctx.fillText("Six rooms. The tutor on this Intel PC picks the city system that is failing.", width / 2, height * 0.38);
  SKILL_ORDER.forEach((name, index) => {
    const x = width / 2 - 250 + index * 125;
    const y = height * 0.48;
    ctx.fillStyle = CHIP[index];
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 28, y + 16);
    ctx.lineTo(x, y + 32);
    ctx.lineTo(x - 28, y + 16);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#0f2744";
    ctx.font = "700 14px Segoe UI, sans-serif";
    ctx.fillText(SKILL_LABEL[name], x, y + 52);
  });
  button(width / 2 - 100, height * 0.64, 200, 56, "start", game.busy ? "Starting…" : "Start");
  ctx.fillStyle = "#0f2744";
  ctx.font = "16px Segoe UI, sans-serif";
  ctx.fillText("W A S D walks. Stand on a tile and press E, or click it.", width / 2, height * 0.8);
  ctx.font = "14px Segoe UI, sans-serif";
  ctx.fillText(`Flood, traffic, water, drains, and waste. Rooms saved: ${game.roomsSaved}.`, width / 2, height * 0.86);
}

function drawHud() {
  const room = game.room;
  const accent = CHIP[Math.max(0, SKILL_ORDER.indexOf(game.skill))];
  const sure = game.probs && game.probs[game.skill] != null ? `  ·  ${Math.round(game.probs[game.skill] * 100)}%` : "";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(255, 250, 240, 0.94)";
  roundRect(16, 16, 540, 118, 12);
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.fillRect(16, 16, 10, 118);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(17.5, 17.5, 537, 115);
  ctx.lineWidth = 1;
  ctx.fillStyle = accent;
  ctx.font = "700 12px Segoe UI, sans-serif";
  ctx.fillText(`ROOM ${game.level + 1} / ${ROOM_COUNT}  ·  TUTOR CHOSE ${SKILL_LABEL[game.skill].toUpperCase()} ${game.difficulty}${sure}`, 36, 24);
  ctx.fillStyle = "#0f2744";
  ctx.font = "700 20px Segoe UI, sans-serif";
  ctx.fillText(room.plan.title, 36, 44);
  ctx.font = "14px Segoe UI, sans-serif";
  ctx.fillStyle = room.shorted ? "#be123c" : "#1e3a4c";
  const rule = room.shorted ? "Those lines met. Mixed lines fail the ward. Pull them apart." : room.plan.rule;
  wrapHud(rule, 490).forEach((line, index) => ctx.fillText(line, 36, 72 + index * 16));
  ctx.fillStyle = "rgba(255, 250, 240, 0.94)";
  roundRect(canvas.width - 214, 16, 198, 128, 12);
  ctx.fill();
  SKILL_ORDER.forEach((name, index) => {
    const x = canvas.width - 200;
    const y = 28 + index * 22;
    ctx.fillStyle = "#0f2744";
    ctx.font = "700 13px Segoe UI, sans-serif";
    ctx.fillText(SKILL_LABEL[name], x, y);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(x + 72, y + 3, 80, 8);
    ctx.fillStyle = CHIP[index];
    ctx.fillRect(x + 72, y + 3, 80 * game.mastery[index], 8);
  });
  const near = room.nearestPipe();
  if (near && game.mode === "play") {
    ctx.fillStyle = "#ff4d6d";
    roundRect(canvas.width / 2 - 140, canvas.height - 86, 280, 36, 10);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.font = "700 16px Segoe UI, sans-serif";
    ctx.fillText("Press E to turn this tile", canvas.width / 2, canvas.height - 76);
  }
  const line = game.intel
    ? `${game.intel.runtime || "Tutor"} ${game.intel.version || ""} · ${game.intel.device || ""} · ${game.intel.offline ? "offline" : "on the server"}`
    : "Tutor runs with the game server";
  ctx.fillStyle = "rgba(255,250,240,0.92)";
  roundRect(12, canvas.height - 36, 340, 24, 8);
  ctx.fill();
  ctx.fillStyle = "#0f2744";
  ctx.font = "700 13px Segoe UI, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText(line, 20, canvas.height - 30);
}

function drawWin() {
  const { width, height } = canvas;
  paintMenuSky();
  ctx.fillStyle = "#0f2744";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "700 60px Segoe UI, sans-serif";
  ctx.fillText("The ward holds", width / 2, height * 0.28);
  ctx.font = "22px Segoe UI, sans-serif";
  ctx.fillText("The tutor aimed each room at the city system that was behind.", width / 2, height * 0.36);
  ctx.fillText(`Saved in the ward book. Rooms saved: ${game.roomsSaved}.`, width / 2, height * 0.41);
  SKILL_ORDER.forEach((name, index) => {
    ctx.fillStyle = CHIP[index];
    ctx.font = "700 22px Segoe UI, sans-serif";
    ctx.fillText(`${SKILL_LABEL[name]}  ${Math.round(game.mastery[index] * 100)}%`, width / 2, height * 0.46 + index * 28);
  });
  button(width / 2 - 100, height * 0.78, 200, 52, "again", "Play again");
}

function frame(now) {
  const dt = Math.min(0.05, (now - game.last) / 1000 || 0);
  game.last = now;
  game.hits = [];
  if (game.mode === "play" && game.room) {
    game.room.step(dt);
    if (game.room.solved) {
      game.wait += dt;
      if (game.wait > 0.8) advance();
    }
  }
  if (game.mode === "title") drawTitle();
  else if (game.mode === "win") drawWin();
  else if (game.room) {
    game.room.draw(ctx, canvas.width, canvas.height);
    drawHud();
    if (game.room.solved) {
      ctx.fillStyle = "#4ade80";
      roundRect(canvas.width / 2 - 150, canvas.height / 2 - 28, 300, 56, 12);
      ctx.fill();
      ctx.fillStyle = "#0f2744";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 22px Segoe UI, sans-serif";
      ctx.fillText(game.level + 1 >= ROOM_COUNT ? "Last room clear" : "Room clear", canvas.width / 2, canvas.height / 2);
    }
  }
  requestAnimationFrame(frame);
}

function wrapHud(text, max) {
  ctx.font = "14px Segoe UI, sans-serif";
  const words = String(text).split(" ");
  const lines = [];
  let line = "";
  words.forEach((word) => {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > max && line) {
      lines.push(line);
      line = word;
    } else line = trial;
  });
  if (line) lines.push(line);
  return lines.slice(0, 2);
}

async function tutorChoice() {
  try {
    const response = await fetch("/api/next", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mastery: game.mastery,
        attempts: game.attempts.map((count) => Math.min(1, count / 3)),
        lastSkill: game.lastSkill,
        lastCorrect: game.lastCorrect,
        speed: 0.7,
      }),
    });
    const data = await response.json();
    if (data.intel) game.intel = data.intel;
    game.skill = SKILL_ORDER.includes(data.skill) ? data.skill : weakestSkill();
    game.difficulty = data.difficulty || 1;
    game.probs = data.probs || null;
  } catch (err) {
    game.skill = weakestSkill();
    game.difficulty = 1 + Math.min(4, game.level);
  }
}

function weakestSkill() {
  let index = 0;
  for (let i = 1; i < game.mastery.length; i += 1) {
    if (game.mastery[i] < game.mastery[index]) index = i;
  }
  return SKILL_ORDER[index];
}

async function refreshBoard() {
  try {
    const data = await fetch("/api/board").then((response) => response.json());
    game.roomsSaved = data.rooms || 0;
  } catch (err) {
    game.roomsSaved = game.roomsSaved || 0;
  }
}

async function begin() {
  if (game.busy) return;
  game.busy = true;
  game.level = 0;
  game.mastery = [0.35, 0.35, 0.35, 0.35, 0.35];
  game.attempts = [0, 0, 0, 0, 0];
  game.lastSkill = 0;
  game.lastCorrect = 1;
  game.runToken = "";
  try {
    const data = await fetch("/api/run", { method: "POST" }).then((response) => response.json());
    game.runToken = data.token || "";
  } catch (err) {
    game.runToken = "";
  }
  try {
    const response = await fetch("/api/health");
    game.intel = await response.json();
  } catch (err) {
    game.intel = null;
  }
  await loadRoom();
  game.mode = "play";
  game.busy = false;
}

async function loadRoom() {
  await tutorChoice();
  game.room = new Room(game.skill, game.difficulty, 100 + game.level * 13 + game.attempts.reduce((sum, n) => sum + n, 0));
  game.wait = 0;
}

function advance() {
  if (game.mode !== "play" || !game.room || !game.room.solved) return;
  const index = SKILL_ORDER.indexOf(game.skill);
  if (index >= 0) {
    game.mastery[index] = Math.min(0.95, game.mastery[index] * 0.45 + 0.55);
    game.attempts[index] += 1;
    game.lastSkill = index;
    game.lastCorrect = 1;
  }
  const savedSkill = game.skill;
  const savedLevel = game.difficulty;
  game.level += 1;
  const done = game.level >= ROOM_COUNT;
  if (game.runToken) {
    fetch("/api/room", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: game.runToken, skill: savedSkill, difficulty: savedLevel, cleared: 1 }),
    }).then(() => (done ? fetch("/api/finish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: game.runToken }),
    }) : null)).then(() => refreshBoard());
  }
  if (done) {
    game.mode = "win";
    game.room = null;
    return;
  }
  game.mode = "loading";
  loadRoom().then(() => {
    if (game.mode === "loading") game.mode = "play";
  });
}

function turnCell(cell) {
  if (!cell || game.mode !== "play" || !game.room || game.room.solved) return;
  const wasShort = game.room.shorted;
  game.room.turnAt(cell.x, cell.y);
  if (game.room.shorted && !wasShort) {
    const index = SKILL_ORDER.indexOf(game.skill);
    if (index >= 0) game.mastery[index] = Math.max(0.05, game.mastery[index] * 0.7);
    game.lastSkill = Math.max(0, index);
    game.lastCorrect = 0;
  }
}

function onClick(event) {
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) * (canvas.width / rect.width);
  const y = (event.clientY - rect.top) * (canvas.height / rect.height);
  const hit = game.hits.find((item) => x >= item.x && x <= item.x + item.w && y >= item.y && y <= item.y + item.h);
  if (hit && hit.id === "start") begin();
  else if (hit && hit.id === "again") {
    game.mode = "title";
    game.room = null;
  } else if (game.mode === "play" && game.room) {
    const cell = game.room.pick(x, y, canvas.width, canvas.height);
    if (cell) turnCell(cell);
  }
}

function onKey(event) {
  if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyE", "Space"].includes(event.code)) {
    event.preventDefault();
  }
  if (game.room) game.room.keys[event.code] = event.type === "keydown";
  if (event.type !== "keydown") return;
  if (event.code === "Enter" && game.mode === "title") begin();
  if (game.mode === "play" && game.room && (event.code === "KeyE" || event.code === "Space")) {
    turnCell(game.room.nearestPipe());
  }
}

window.addEventListener("keydown", onKey);
window.addEventListener("keyup", onKey);
canvas.addEventListener("click", onClick);
requestAnimationFrame(frame);
refreshBoard();
window.__mind = game;
