const app = document.getElementById("app");
const notesDialog = document.getElementById("notes");

let screen = "title";
let game = null;
let selected = new Set();
let busy = false;
let error = "";
let report = null;
let ending = null;
let pending = null;
let renderedDay = null;
let audio = null;
let view = null;

function shortChip(raw) {
  if (!raw) return "";
  return raw.replace(/\(R\)|\(TM\)/g, "").replace(/ CPU.*$/, "").replace(/\s+/g, " ").trim();
}

function shortGpu(raw) {
  if (!raw) return "";
  return raw.replace(/\(R\)|\(TM\)/g, "").replace(" (iGPU)", "").replace(/\s+/g, " ").trim();
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[ch]));
}

async function post(path, body) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  const data = await response.json().catch(() => ({ error: "Bad response" }));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

function rainLevel() {
  const fromReport = screen === "report" && report && typeof report.rain === "number";
  const rain = fromReport ? report.rain : game && typeof game.rain === "number" ? game.rain : 0.2;
  document.body.dataset.rain = String(Math.round(rain * 10));
  document.body.classList.toggle("playing", screen === "play");
  if (audio && audio.gain) {
    audio.gain.gain.value = screen === "play" ? 0.03 + rain * 0.06 : 0.04;
  }
}

function meterClass(flood) {
  if (!game) return "";
  if (flood >= game.bruise_under) return "bad";
  if (flood >= game.hold_under) return "amber";
  return "";
}

function meterHtml(flood) {
  const width = Math.max(0, Math.min(100, flood));
  const hold = game ? game.hold_under : 64;
  const bruise = game ? game.bruise_under : 82;
  return `
    <div class="meter-wrap">
      <div class="meter-label"><span>Nullah</span><span>${Math.round(flood)}</span></div>
      <div class="meter ${meterClass(flood)}" aria-label="Nullah level ${Math.round(flood)}">
        <span style="width:${width}%"></span>
        <i style="left:${hold}%"></i>
        <i style="left:${bruise}%"></i>
      </div>
    </div>`;
}

function titleHtml() {
  return `
    <section class="screen">
      <p class="kicker">Ward 14 · seven mornings</p>
      <h1>Before<br>the rain</h1>
      <p class="lede">You are on foot in the ward. Four lanes, two crews, and a scanner in your ear that was trained in April. Walk up to the grates. It is wrong in ways that flood houses.</p>
      <div class="row" style="margin-top:22px">
        <button class="btn primary" id="start" ${busy ? "disabled" : ""}>${busy ? "Scanning the ward…" : "Take the ward"}</button>
        <button class="btn ghost" id="open-notes" type="button">Field notes</button>
      </div>
      <p class="fine" style="margin-top:28px">Intel OpenVINO · on-device · the lanes stay on this machine</p>
    </section>`;
}

function briefHtml() {
  const intel = game.intel || {};
  return `
    <section class="screen brief">
      <p class="kicker">Drill ${esc(game.seed)} · scanner ready</p>
      <h2 style="font-size:40px;margin:8px 0">Walk the ward</h2>
      <ol>
        <li><b>WASD</b> walks. Click the lane, then the mouse looks. Arrow keys turn as well.</li>
        <li>The scanner names the lane you are facing. Your eyes are the check. Dashes under your boots means shine, not a flood. Leaves on the lip of a grate means it is packed.</li>
        <li>Stand at a grate and press <b>F</b> to plant a crew. You have two. Press F again to pick it up.</li>
        <li>Walk back to the square and press <b>Enter</b> to send them. The white marks on the nullah are the hold line and the flood line.</li>
      </ol>
      <p class="fine">Running as ${esc(intel.runtime || "OpenVINO")} ${esc(intel.version || "")} on ${esc(intel.device || "this PC")}. Offline.</p>
      ${error ? `<p class="error">${esc(error)}</p>` : ""}
      <div class="row" style="margin-top:18px">
        <button class="btn primary" id="begin">Step into the square</button>
        <button class="btn ghost" id="open-notes" type="button">Field notes</button>
      </div>
    </section>`;
}

function playHtml() {
  const intel = game.intel || {};
  const chip = [shortChip(intel.hardware && intel.hardware.CPU), shortGpu(intel.hardware && intel.hardware.GPU)].filter(Boolean).join(" · ");
  return `
    <div class="walk">
      <canvas id="view" width="480" height="270"></canvas>
      <div class="vignette"></div>
      <canvas id="mini" width="138" height="138" aria-label="Ward map"></canvas>
      <div class="hud">
        <div class="hud-top">
          <div>
            <p class="kicker">Day ${game.day} of ${game.days} · drill ${esc(game.seed)}</p>
            <p class="note">${esc(game.note)}</p>
          </div>
          ${meterHtml(game.flood)}
        </div>
        <div class="cross"></div>
        <p class="look-hint" id="look-hint">Click the middle of the screen, then hold W to walk</p>
        <div class="read">
          <div class="place" id="place-name">Ward square</div>
          <div class="call" id="scan-line"></div>
          <div class="conf"><span id="scan-bar"></span></div>
          <p class="boots" id="boot-line"></p>
          <p class="act" id="act-line"></p>
        </div>
        <div class="hud-bottom">
          <span class="tokens">Crews <b id="crew-count">2</b> left</span>
          <span class="keys">WASD walk · mouse look · F crew · Enter in the square</span>
          <span class="row">
            <button class="btn ghost" id="open-notes" type="button">Field notes</button>
            <button class="btn primary" id="commit" type="button">Send the crews</button>
          </span>
        </div>
        <p class="intel-float">${esc(intel.runtime || "OpenVINO")} ${esc(intel.version || "")} · ${esc(intel.device || "CPU")} · ${esc(chip)} · <span id="mean-ms">${Number(intel.mean_ms || 0).toFixed(1)}</span> ms · offline</p>
        ${error ? `<p class="error hud-error">${esc(error)}</p>` : ""}
      </div>
    </div>`;
}

function reportHtml() {
  const lines = report.lines.map((line) => {
    const kind = line.missed ? "missed" : line.wasted ? "wasted" : line.fixed ? "fixed" : "";
    return `<li class="${kind}">${esc(line.text)}${line.points ? ` Nullah +${line.points}.` : ""}</li>`;
  }).join("");
  return `
    <section class="screen report">
      <p class="kicker">Night ${report.day}</p>
      <h2 style="font-size:40px;margin:8px 0">Back at the square</h2>
      ${meterHtml(report.after)}
      <p class="note">Nullah ${Math.round(report.before)} → ${Math.round(report.after)}.${report.gained ? ` This morning added ${report.gained}.` : " This morning added nothing."}</p>
      <ul class="lines">${lines}</ul>
      <div class="row">
        <button class="btn primary" id="next">${report.over ? "See the week" : "Next morning"}</button>
      </div>
    </section>`;
}

function endingHtml() {
  const stats = ending.stats || {};
  const intel = ending.intel || {};
  return `
    <section class="screen ending">
      <p class="kicker">${esc(ending.tier)} · drill ${esc(ending.seed)}</p>
      <h1 style="font-size:64px">${esc(ending.title)}</h1>
      <p class="lede">${esc(ending.body)}</p>
      ${meterHtml(ending.flood)}
      <div class="stats">
        <div class="stat"><span>Homes flooded</span><b>${ending.homes_flooded}</b></div>
        <div class="stat"><span>Hazards cleared</span><b>${stats.hazards_cleared}</b></div>
        <div class="stat"><span>Crews wasted</span><b>${stats.crews_wasted}</b></div>
        <div class="stat"><span>Mean infer</span><b>${Number(stats.mean_ms).toFixed(1)} ms</b></div>
      </div>
      <p>${esc(ending.lesson || "")}</p>
      <p class="fine">${esc(intel.runtime || "OpenVINO")} ${esc(intel.version || "")} on ${esc(intel.device || "this PC")}. ${stats.frames} frames, none uploaded. Scanner hits ${stats.model_hits}, misses ${stats.model_misses}, false alarms ${stats.model_false_alarms}.</p>
      <p class="fine">A ward drill. The scanner is a small model trained on this game's survey frames. It is not a city forecast.</p>
      <div class="row" style="margin-top:18px">
        <button class="btn primary" id="again">Run another week</button>
      </div>
    </section>`;
}

function stopView() {
  if (view) {
    view.stop();
    view = null;
  }
}

function startView() {
  const canvas = document.getElementById("view");
  const mini = document.getElementById("mini");
  view = new WardView(canvas, mini, {
    cases: () => game.cases,
    crews: selected,
    rain: () => game.rain || 0,
    onCommit: () => onCommit(),
    onCrews: () => syncCrews(),
    onFrame: (world) => syncHud(world),
  });
  view.start();
  window.__ward = view;
}

function render() {
  rainLevel();
  if (screen !== "play") stopView();
  if (screen === "play") {
    if (renderedDay !== `${game.id}-${game.day}`) {
      stopView();
      app.innerHTML = playHtml();
      renderedDay = `${game.id}-${game.day}`;
      bindPlay();
      startView();
    }
    syncCrews();
    return;
  }
  renderedDay = null;
  if (screen === "title") app.innerHTML = titleHtml();
  else if (screen === "brief") app.innerHTML = briefHtml();
  else if (screen === "report") app.innerHTML = reportHtml();
  else if (screen === "ending") app.innerHTML = endingHtml();
  bindStatic();
}

function bindStatic() {
  const start = document.getElementById("start");
  if (start) start.onclick = onStart;
  const begin = document.getElementById("begin");
  if (begin) begin.onclick = () => {
    startAudio();
    screen = "play";
    error = "";
    render();
  };
  const next = document.getElementById("next");
  if (next) next.onclick = onNext;
  const again = document.getElementById("again");
  if (again) again.onclick = () => {
    screen = "title";
    game = null;
    error = "";
    render();
  };
  document.querySelectorAll("#open-notes").forEach((button) => {
    button.onclick = () => notesDialog.showModal();
  });
}

function bindPlay() {
  bindStatic();
  const commit = document.getElementById("commit");
  if (commit) commit.onclick = () => onCommit();
}

function syncCrews() {
  const crewCount = document.getElementById("crew-count");
  if (crewCount) crewCount.textContent = String(2 - selected.size);
  const commit = document.getElementById("commit");
  if (commit) {
    commit.disabled = busy;
    commit.textContent = selected.size ? `Send ${selected.size} crew${selected.size > 1 ? "s" : ""}` : "Send no one";
  }
}

function syncHud(world) {
  const hint = document.getElementById("look-hint");
  if (hint) hint.hidden = !world.lookHint;
  const index = world.lookingAt();
  const place = document.getElementById("place-name");
  const scan = document.getElementById("scan-line");
  const bar = document.getElementById("scan-bar");
  const boots = document.getElementById("boot-line");
  const act = document.getElementById("act-line");
  if (index < 0 || !game.cases[index]) {
    if (place) place.textContent = "Ward square";
    if (scan) scan.textContent = "Four lanes leave this square. Walk one.";
    if (bar) bar.style.width = "0%";
    if (boots) boots.textContent = "";
    if (act) act.textContent = world.inSquare() ? "Enter sends the crews out." : "";
    return;
  }
  const item = game.cases[index];
  if (place) place.textContent = item.place;
  if (scan) scan.textContent = `Scanner · ${item.pred_label} · ${Math.round(item.confidence * 100)}% · ${item.ms.toFixed(1)} ms`;
  if (bar) bar.style.width = `${Math.round(item.confidence * 100)}%`;
  if (boots) boots.textContent = world.bootLine();
  const near = world.nearStreet();
  if (act) {
    if (near === index) {
      act.textContent = selected.has(item.id) ? "F picks the crew back up." : "F plants a crew on this grate.";
    } else if (world.streetAt(world.posX, world.posY) === index) {
      act.textContent = "Keep walking. The grate is at the end.";
    } else {
      act.textContent = "The scanner is guessing from the square. Walk in.";
    }
  }
}

async function onStart() {
  if (busy) return;
  startAudio();
  error = "";
  busy = true;
  render();
  try {
    game = await post("/api/new", {});
    selected = new Set();
    screen = "brief";
  } catch (err) {
    error = err.message;
  } finally {
    busy = false;
    render();
  }
}

async function onCommit() {
  if (busy || screen !== "play") return;
  startAudio();
  busy = true;
  error = "";
  syncCrews();
  try {
    const result = await post("/api/commit", { id: game.id, crews: [...selected] });
    report = result;
    pending = result.next || null;
    ending = result.ending || null;
    selected = new Set();
    screen = "report";
    if (pending) game = pending;
    else if (ending) game = { ...game, flood: ending.flood };
  } catch (err) {
    error = err.message;
    renderedDay = null;
  } finally {
    busy = false;
    render();
  }
}

function onNext() {
  if (report && report.over) {
    screen = "ending";
    render();
    return;
  }
  screen = "play";
  error = "";
  render();
}

function startAudio() {
  if (audio) return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  const ctx = new AudioCtx();
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i += 1) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.015 * white) / 1.015;
    data[i] = last * 3.2;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 700;
  const gain = ctx.createGain();
  gain.gain.value = 0.04;
  source.connect(filter).connect(gain).connect(ctx.destination);
  source.start();
  audio = { ctx, gain };
}

render();
