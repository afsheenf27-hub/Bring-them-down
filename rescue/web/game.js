const RISE = 36;

const PEOPLE = [
  { id: "devi", name: "Devi", floor: 2, x: 8.5, y: 6.15, shirt: [214, 120, 48], line: "I am the nurse. The lift is dead. Take me down." },
  { id: "asha", name: "Asha", floor: 2, x: 4.4, y: 7.2, shirt: [196, 72, 64], line: "I was told this room was empty. Please get me out." },
  { id: "imran", name: "Imran", floor: 2, x: 12.2, y: 7.2, shirt: [46, 110, 170], line: "The speaker is wrong. I am right here." },
  { id: "meera", name: "Meera", floor: 1, x: 6.2, y: 6.55, shirt: [140, 70, 160], line: "My knees are bad. Walk me down slowly." },
  { id: "raju", name: "Raju", floor: 1, x: 10.4, y: 7.85, shirt: [40, 140, 90], line: "Is the green door on the ground floor still open?" },
];

const app = document.getElementById("app");
let screen = "title";
let people = [];
let following = null;
let water = 0;
let startedAt = 0;
let timer = null;
let view = null;
let scans = [];
let intel = {};
let busy = false;
let ended = false;

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function resetPeople() {
  people = PEOPLE.map((person) => ({ ...person, state: "waiting" }));
  following = null;
  water = 0;
  ended = false;
}

function savedCount() {
  return people.filter((person) => person.state === "safe").length;
}

function titleHtml() {
  return `
    <div class="stage">
      <div class="skyline" aria-hidden="true">
        <div class="block tall"></div>
        <div class="block"></div>
        <div class="block mid"></div>
        <div class="tide"></div>
      </div>
      <div class="splash">
        <p class="mark">Floor 2 · clinic flood</p>
        <h1>Bring them down</h1>
        <p class="mission">Get all 5 people to the green street door.</p>
        <div class="keyrow">
          <span><kbd>W A S D</kbd> move</span>
          <span><kbd>↑ ↓</kbd> look</span>
          <span><kbd>E</kbd> take hand · down</span>
          <span><kbd>Q</kbd> up stairs</span>
        </div>
        <p class="hint">Yellow floor is the stairs. Green floor is the door. Blue water climbs. One person at a time.</p>
        <button class="start" id="start" type="button">${busy ? "Starting…" : "Start"}</button>
      </div>
    </div>`;
}

function playHtml() {
  const chip = intel.hardware && intel.hardware.CPU ? intel.hardware.CPU.replace(/\(R\)|\(TM\)/g, "").replace(/ CPU.*$/, "") : "";
  return `
    <div class="play">
      <canvas id="view"></canvas>
      <div class="hud">
        <header class="topbar">
          <div class="stack">
            <div class="plate">
              <div class="mark">Mission</div>
              <strong>Get all 5 to the green door</strong>
              <div class="saved" id="score">Safe 0 / 5</div>
            </div>
            <div class="plate flood">
              <div id="water-label" class="flood-line">Water rising on the street: ankle deep</div>
              <div class="bar"><span id="water-bar"></span></div>
              <div id="water-time"></div>
            </div>
          </div>
          <canvas id="mini" width="128" height="128"></canvas>
        </header>
        <div class="dialogue" id="coach"></div>
        <div class="banner" id="prompt" hidden></div>
        <footer class="dock">
          <div class="keyrow">
            <span><kbd>WASD</kbd> move</span>
            <span><kbd>↑↓</kbd> look</span>
            <span><kbd>E</kbd> hand / down</span>
            <span><kbd>Q</kbd> up</span>
          </div>
          <div class="status">
            <div id="scan"></div>
            <div id="intel">${esc(intel.runtime || "OpenVINO")} ${esc(intel.version || "")} · ${esc(intel.device || "")} · ${esc(chip)} · offline</div>
          </div>
          <button class="menu" id="help" type="button">Menu</button>
        </footer>
      </div>
    </div>`;
}

function endHtml() {
  const safe = people.filter((person) => person.state === "safe");
  const won = safe.length === 5;
  return `
    <div class="stage">
      <div class="skyline" aria-hidden="true"><div class="tide"></div></div>
      <div class="splash">
        <p class="mark">${won ? "Everyone is out" : "The water got there first"}</p>
        <h1>${won ? "You brought them down" : `${safe.length} of 5 made it`}</h1>
        <ul class="roster">
          ${people.map((person) => `<li class="${person.state === "safe" ? "ok" : "bad"}">${esc(person.name)} · ${person.state === "safe" ? "safe" : "trapped"}</li>`).join("")}
        </ul>
        <button class="start" id="again" type="button">Play again</button>
      </div>
    </div>`;
}

function render() {
  if (screen !== "play" && view) {
    view.stop();
    view = null;
  }
  if (screen === "title") app.innerHTML = titleHtml();
  else if (screen === "play") app.innerHTML = playHtml();
  else app.innerHTML = endHtml();
  const start = document.getElementById("start");
  if (start) start.onclick = onStart;
  const again = document.getElementById("again");
  if (again) again.onclick = () => { screen = "title"; render(); };
  const help = document.getElementById("help");
  if (help) help.onclick = () => { screen = "title"; stopPlay(); render(); };
  if (screen === "play") beginWorld();
}

async function onStart() {
  if (busy) return;
  busy = true;
  render();
  try {
    const response = await fetch("/api/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    const data = await response.json();
    scans = data.rooms || [];
    intel = data.intel || {};
  } catch (err) {
    scans = [];
    intel = {};
  }
  resetPeople();
  screen = "play";
  busy = false;
  render();
  timer = setInterval(tick, 1000);
}

function stopPlay() {
  if (timer) clearInterval(timer);
  timer = null;
  if (view) {
    view.stop();
    view = null;
  }
}

function beginWorld() {
  const canvas = document.getElementById("view");
  const mini = document.getElementById("mini");
  view = new Clinic(canvas, mini);
  startedAt = performance.now();
  view.floor = 2;
  view.flood = floodNow();
  view.onAction = onAction;
  view.people = visiblePeople();
  view.start();
  window.__clinic = view;
  syncHud();
}

function visiblePeople() {
  const list = [];
  people.forEach((person) => {
    if (person.state === "trapped") return;
    if (person.state === "safe") {
      list.push({ ...person, floor: 0, x: 11.2 + list.length * 0.45, y: 7.4 });
      return;
    }
    if (person.state === "follow") {
      list.push({
        ...person,
        floor: view ? view.floor : person.floor,
        x: view.posX + view.dirX * 1.05 + view.planeX * 0.42,
        y: view.posY + view.dirY * 1.05 + view.planeY * 0.42,
      });
      return;
    }
    if (view && person.floor === view.floor) list.push(person);
  });
  return view ? list.filter((person) => person.floor === view.floor || person.state === "follow") : list;
}

function roomName() {
  if (!view) return "";
  const x = view.posX;
  const y = view.posY;
  if (y < 5.2 && x < 5) return "A";
  if (y < 5.2 && x >= 5 && x < 10) return "B";
  if (y < 5.2 && x >= 10) return "C";
  return "";
}

function nearestWaiting() {
  if (!view) return null;
  let best = null;
  let bestDist = 1.45;
  people.forEach((person) => {
    if (person.state !== "waiting" || person.floor !== view.floor) return;
    const dist = Math.hypot(person.x - view.posX, person.y - view.posY);
    if (dist < bestDist) {
      best = person;
      bestDist = dist;
    }
  });
  return best;
}

function onAction(code) {
  if (!view || ended) return;
  const near = nearestWaiting();
  if (code === "KeyE" || code === "Space") {
    if (near && !following) {
      near.state = "follow";
      following = near;
      syncHud();
      return;
    }
    if (view.onStairs() && view.floor > 0) changeFloor(-1);
    return;
  }
  if (code === "KeyQ" && view.onStairs() && view.floor < 2) changeFloor(1);
}

function changeFloor(delta) {
  const next = view.floor + delta;
  if (next < 0 || next > 2) return;
  view.floor = next;
  if (following) following.floor = next;
  view.posX = 3.2;
  view.posY = 7.2;
  view.dirX = 1;
  view.dirY = 0;
  view.planeX = 0;
  view.planeY = 0.66;
  syncHud();
}

function floodNow() {
  if (!startedAt) return 0;
  const elapsed = (performance.now() - startedAt) / 1000;
  return Math.min(3, 0.22 + elapsed / RISE);
}

function tick() {
  if (screen !== "play" || ended) return;
  water = floodNow();
  drown();
  checkExit();
  if (view) {
    view.flood = water;
    view.people = visiblePeople();
  }
  syncHud();
  if (people.every((person) => person.state === "safe" || person.state === "trapped")) finish();
}

function drown() {
  people.forEach((person) => {
    if (person.state !== "waiting" || person.floor <= 0) return;
    if (water >= person.floor + 0.92) person.state = "trapped";
  });
  if (following && view && water >= view.floor + 0.92) {
    following.state = "trapped";
    following = null;
  }
}

function checkExit() {
  if (!view || !following || !view.onExit()) return;
  following.state = "safe";
  following = null;
}

function depthWord(frac) {
  if (frac < 0.28) return "ankle deep";
  if (frac < 0.5) return "knee deep";
  if (frac < 0.75) return "waist deep";
  return "chest deep";
}

function waterText() {
  if (water >= 3) return "The clinic is under water";
  const floor = Math.min(2, Math.floor(water));
  const place = ["the street", "floor 1", "floor 2"][floor];
  return `Water rising on ${place}: ${depthWord(water - floor)}`;
}

function coachLine() {
  if (!view) return "";
  const depth = water - view.floor;
  const wet = depth >= 0.12 ? `Water is ${depthWord(Math.min(1, depth))} here. ` : "";
  if (following) return `${wet}${following.name} is with you. Yellow stairs: Q up, E down. Green door is on the ground floor, east end.`;
  const near = nearestWaiting();
  if (near) return `${wet}${near.name}: “${near.line}” Press E.`;
  const left = people.filter((person) => person.state === "waiting");
  if (!left.length) return `${wet}Walk anyone who is with you onto the green door.`;
  const here = left.filter((person) => person.floor === view.floor);
  if (here.length) return `${wet}${here.map((person) => person.name).join(" and ")} ${here.length > 1 ? "are" : "is"} on this floor. Walk up to them.`;
  const upstairs = left.some((person) => person.floor > view.floor);
  return wet + (upstairs ? "Someone is still above you. Yellow stairs, then Q to go up." : "Someone is still below you. Yellow stairs, then E to go down.");
}

function stairLine() {
  if (!view || !view.onStairs()) return "";
  if (nearestWaiting() && !following) return "";
  const bits = [];
  if (view.floor < 2) bits.push("Q go up");
  if (view.floor > 0) bits.push("E go down");
  return `Stairs. ${bits.join(" · ")}`;
}

function scannerLine() {
  const room = roomName();
  if (!room) return "Scanner runs on this PC. It can call a room empty while someone is standing in it.";
  const found = scans.find((item) => item.room === room);
  if (!found) return `You are in room ${room}. Look with your eyes.`;
  return `Scanner · room ${room} · ${found.pred_label} · ${Math.round(found.confidence * 100)}% · ${found.ms} ms. If a person is here, the scanner is wrong.`;
}

function syncHud() {
  const score = document.getElementById("score");
  if (score) score.textContent = `Safe ${savedCount()} / 5`;
  const coach = document.getElementById("coach");
  if (coach) coach.textContent = coachLine();
  const scan = document.getElementById("scan");
  if (scan) scan.textContent = scannerLine();
  const prompt = document.getElementById("prompt");
  if (prompt) {
    const line = stairLine();
    prompt.hidden = !line;
    prompt.textContent = line;
  }
  const label = document.getElementById("water-label");
  if (label) label.textContent = waterText();
  const bar = document.getElementById("water-bar");
  if (bar) bar.style.width = `${Math.min(100, (water / 3) * 100)}%`;
  const time = document.getElementById("water-time");
  if (time) {
    const into = water - Math.floor(water);
    const left = water >= 3 ? 0 : Math.max(0, Math.ceil((1 - into) * RISE));
    time.textContent = water >= 3 ? "No dry floor left" : `Next floor in ${left}s`;
  }
  const floorTag = document.getElementById("intel");
  if (floorTag && view) {
    const base = floorTag.dataset.base || floorTag.textContent;
    floorTag.dataset.base = base;
    floorTag.textContent = `Floor ${view.floor} · ${base}`;
  }
}

function finish() {
  if (ended) return;
  ended = true;
  stopPlay();
  screen = "end";
  render();
}

setInterval(() => {
  if (screen !== "play" || !view || ended) return;
  water = floodNow();
  view.flood = water;
  drown();
  view.people = visiblePeople();
  checkExit();
  syncHud();
}, 100);

render();
