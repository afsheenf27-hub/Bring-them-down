/* Isometric puzzle rooms. Beams run across the floor. Turn a tile to bend them. */

const TILE_W = 118;
const TILE_H = 59;

const LOOK = {
  flood: { sky: ["#38bdf8", "#fef08a", "#bbf7d0"], a: "#4ade80", b: "#22c55e", edge: "#0ea5e9", wall: "#0284c7", post: "#0369a1", lawn: "#86efac" },
  traffic: { sky: ["#fb923c", "#fde68a", "#fed7aa"], a: "#fbbf24", b: "#f59e0b", edge: "#ea580c", wall: "#c2410c", post: "#9a3412", lawn: "#fdba74" },
  water: { sky: ["#22d3ee", "#a5b4fc", "#99f6e4"], a: "#2dd4bf", b: "#14b8a6", edge: "#0891b2", wall: "#0e7490", post: "#155e75", lawn: "#5eead4" },
  drain: { sky: ["#4ade80", "#fef08a", "#d9f99d"], a: "#84cc16", b: "#65a30d", edge: "#16a34a", wall: "#166534", post: "#14532d", lawn: "#bef264" },
  waste: { sky: ["#f472b6", "#fde047", "#fecdd3"], a: "#fb7185", b: "#f97316", edge: "#e11d48", wall: "#be123c", post: "#9f1239", lawn: "#fda4af" },
};
const DIRS = [
  { bit: 1, x: 0, y: -1 },
  { bit: 2, x: 1, y: 0 },
  { bit: 4, x: 0, y: 1 },
  { bit: 8, x: -1, y: 0 },
];

const ROOMS = {
  flood: [
    { title: "Open the storm drain", rule: "Flood: send the storm water straight to the outlet before the street fills.", blue: [[1, 2], [2, 2], [3, 2], [4, 2], [5, 2]], red: null, decoys: [], noCross: false },
    { title: "The drain turns a corner", rule: "Flood: the storm line runs straight, turns once, then straight to the outlet.", blue: [[1, 1], [2, 1], [3, 1], [3, 2], [4, 2], [5, 2]], red: null, decoys: [[5, 1]], noCross: false },
    { title: "Around the flooded block", rule: "Flood: take the water around the block. A side tile is not the drain.", blue: [[1, 1], [2, 1], [3, 1], [3, 2], [3, 3], [4, 3], [5, 3]], red: null, decoys: [[1, 3]], noCross: false },
    { title: "Two streets, two outlets", rule: "Flood: both streets are filling. Each color needs its own outlet.", blue: [[1, 1], [2, 1], [3, 1], [4, 1], [5, 1]], red: [[1, 4], [2, 4], [3, 4], [4, 4], [5, 4]], decoys: [], noCross: false },
    { title: "The long storm line", rule: "Flood: follow the bends to the outlet. Spare tiles are not part of the drain.", blue: [[1, 1], [2, 1], [2, 2], [2, 3], [3, 3], [4, 3], [4, 4], [5, 4]], red: null, decoys: [[4, 1], [5, 2]], noCross: false },
  ],
  traffic: [
    { title: "One clear lane", rule: "Traffic: turn the tiles until this lane reaches the far junction.", blue: [[1, 2], [2, 2], [3, 2], [4, 2], [5, 2]], red: null, decoys: [], noCross: false },
    { title: "The lane bends", rule: "Traffic: this lane is not straight. Find the two corners.", blue: [[1, 1], [2, 1], [3, 1], [3, 2], [3, 3], [4, 3], [5, 3]], red: null, decoys: [[5, 1]], noCross: false },
    { title: "Two directions", rule: "Traffic: blue and red are opposite flows. Both have to get through.", blue: [[1, 1], [2, 1], [3, 1], [4, 1], [5, 1]], red: [[1, 4], [2, 4], [3, 4], [4, 4], [5, 4]], decoys: [], noCross: false },
    { title: "Do not gridlock", rule: "Traffic: if the two flows share a tile, the junction locks. Keep them apart.", blue: [[1, 1], [2, 1], [2, 2], [2, 3], [3, 3], [4, 3]], red: [[5, 1], [5, 2], [5, 3], [5, 4], [4, 4], [3, 4]], decoys: [[4, 2]], noCross: true },
    { title: "The crowded junction", rule: "Traffic: ignore the spare lanes. Only the true routes may meet the lights, and they must not cross.", blue: [[1, 1], [2, 1], [3, 1], [4, 1], [4, 2], [4, 3], [5, 3], [5, 4]], red: [[1, 3], [1, 4], [1, 5], [2, 5], [3, 5], [3, 4], [3, 3], [2, 3], [2, 2]], decoys: [[5, 1], [5, 5]], noCross: true },
  ],
  water: [
    { title: "Send the supply", rule: "Water: the tank is low. Send the supply line to the standpost.", blue: [[1, 2], [2, 2], [3, 2], [4, 2], [5, 2]], red: null, decoys: [], noCross: false },
    { title: "Red is a leak", rule: "Water: only the blue line fills the tank. If the red gem lights, that water is wasted.", blue: [[1, 2], [2, 2], [3, 2], [4, 2], [5, 2]], red: [[1, 4], [2, 4], [3, 4], [4, 4], [5, 4]], redTrap: true, decoys: [], noCross: false },
    { title: "Tank and standpost", rule: "Water: one outlet is not enough. Both the tank and the standpost have to receive water.", blue: [[1, 1], [2, 1], [3, 1], [4, 1], [5, 1]], red: [[1, 4], [2, 4], [3, 4], [4, 4], [5, 4]], decoys: [], noCross: false },
    { title: "A leak ruins the supply", rule: "Water: if the leak meets the supply, both fail. Keep them apart.", blue: [[1, 1], [2, 1], [2, 2], [2, 3], [3, 3], [4, 3]], red: [[5, 1], [5, 2], [5, 3], [5, 4], [4, 4], [3, 4]], decoys: [[4, 2]], noCross: true },
    { title: "The full supply", rule: "Water: both outlets are required, a meeting wastes both, and spare tiles are not pipes.", blue: [[1, 2], [2, 2], [3, 2], [4, 2], [4, 3], [4, 4], [5, 4]], red: [[1, 5], [2, 5], [3, 5], [3, 4], [3, 3], [2, 3], [2, 4]], decoys: [[5, 2], [1, 3]], noCross: true },
  ],
  drain: [
    { title: "Clear the drain", rule: "Drainage: the drain is one straight run. Leave the blocked tile out of it.", blue: [[1, 2], [2, 2], [3, 2], [4, 2], [5, 2]], red: null, decoys: [[3, 4]], noCross: false },
    { title: "Leave the blockage out", rule: "Drainage: corner tiles are silt. Do not route the drain through them.", blue: [[1, 2], [2, 2], [3, 2], [4, 2], [5, 2]], red: null, decoys: [[3, 1], [4, 3]], noCross: false },
    { title: "Two drains, one blockage", rule: "Drainage: both drains must run. The spare tile is the blockage. Leave it out.", blue: [[1, 1], [2, 1], [3, 1], [4, 1], [5, 1]], red: [[1, 4], [2, 4], [3, 4], [4, 4], [5, 4]], decoys: [[3, 2]], noCross: false },
    { title: "A blockage can join them", rule: "Drainage: keep the silt tile out, and do not let the two drains meet.", blue: [[1, 1], [2, 1], [2, 2], [2, 3], [3, 3], [4, 3]], red: [[5, 1], [5, 2], [5, 3], [5, 4], [4, 4], [3, 4]], decoys: [[4, 2]], noCross: true },
    { title: "Several blockages", rule: "Drainage: three spare tiles are silt. Leave them out of both drains.", blue: [[1, 2], [2, 2], [3, 2], [4, 2], [4, 3], [4, 4], [5, 4]], red: [[1, 5], [2, 5], [3, 5], [3, 4], [3, 3], [2, 3]], decoys: [[5, 2], [1, 3], [5, 5]], noCross: true },
  ],
  waste: [
    { title: "One line to the bin", rule: "Waste: send this collection line to the bin.", blue: [[1, 2], [2, 2], [3, 2], [4, 2], [5, 2]], red: null, decoys: [], noCross: false },
    { title: "The collection route bends", rule: "Waste: the cart does not go straight. Follow the two corners to the bin.", blue: [[1, 1], [2, 1], [3, 1], [3, 2], [3, 3], [4, 3], [5, 3]], red: null, decoys: [[5, 1]], noCross: false },
    { title: "Wet and dry", rule: "Waste: blue is dry waste, red is wet waste. Each needs its own bin.", blue: [[1, 1], [2, 1], [3, 1], [4, 1], [5, 1]], red: [[1, 4], [2, 4], [3, 4], [4, 4], [5, 4]], decoys: [], noCross: false },
    { title: "Do not mix the streams", rule: "Waste: if wet and dry share a tile, the load is contaminated. Keep them apart.", blue: [[1, 1], [2, 1], [2, 2], [2, 3], [3, 3], [4, 3]], red: [[5, 1], [5, 2], [5, 3], [5, 4], [4, 4], [3, 4]], decoys: [[4, 2]], noCross: true },
    { title: "The mixed lane", rule: "Waste: spare tiles are not bins. Both streams must arrive, and they must not mix.", blue: [[1, 1], [2, 1], [3, 1], [4, 1], [4, 2], [4, 3], [5, 3], [5, 4]], red: [[1, 3], [1, 4], [1, 5], [2, 5], [3, 5], [3, 4], [3, 3], [2, 3], [2, 2]], decoys: [[5, 1], [5, 5]], noCross: true },
  ],
};

const ROOM_COUNT = 6;

function linkBit(from, to) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  if (dx === 0 && dy === -1) return 1;
  if (dx === 1 && dy === 0) return 2;
  if (dx === 0 && dy === 1) return 4;
  if (dx === -1 && dy === 0) return 8;
  return 0;
}

function rotateMask(mask) {
  return ((mask << 1) | (mask >> 3)) & 15;
}

function turned(mask, rot) {
  let value = mask;
  for (let i = 0; i < ((rot % 4) + 4) % 4; i += 1) value = rotateMask(value);
  return value;
}

function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function pathCells(points, color, trap) {
  return points.map((point, index) => {
    let mask = 0;
    if (index > 0) mask |= linkBit(point, points[index - 1]);
    if (index < points.length - 1) mask |= linkBit(point, points[index + 1]);
    let kind = "pipe";
    if (index === 0) kind = "source";
    if (index === points.length - 1) kind = "sink";
    return { x: point[0], y: point[1], mask, rot: 0, kind, color, trap: Boolean(trap && index === points.length - 1) };
  });
}

class Room {
  constructor(skill, difficulty, seed) {
    const bank = ROOMS[skill] || ROOMS.flood;
    const plan = bank[Math.max(0, Math.min(bank.length - 1, difficulty - 1))];
    this.plan = plan;
    this.skill = skill;
    this.levelIndex = difficulty - 1;
    this.w = 7;
    this.h = 7;
    this.px = 3.2;
    this.py = 4.4;
    this.keys = {};
    this.cells = [];
    const used = new Set();
    const addPath = (points, color, trap) => {
      if (!points) return;
      pathCells(points, color, trap).forEach((cell) => {
        used.add(`${cell.x},${cell.y}`);
        this.cells.push(cell);
      });
    };
    addPath(plan.blue, "blue", false);
    addPath(plan.red, "red", plan.redTrap);
    const rng = makeRng(seed + difficulty * 19);
    const decoyCount = Math.min(plan.decoys.length, Math.max(0, difficulty - 1));
    plan.decoys.slice(0, decoyCount).forEach(([x, y]) => {
      if (used.has(`${x},${y}`)) return;
      const masks = [3, 6, 12, 9, 5, 10];
      this.cells.push({
        x, y,
        mask: masks[Math.floor(rng() * masks.length)],
        rot: Math.floor(rng() * 4),
        kind: "pipe",
        color: "blue",
      });
    });
    this.cells.forEach((cell) => {
      if (cell.kind === "pipe") cell.rot = rng() < 0.5 ? 1 : 3;
    });
    this.noCross = plan.noCross;
    this.lit = new Map();
    this.edges = [];
    this.shorted = false;
    this.solved = false;
    this.flow();
  }

  cellAt(x, y) {
    return this.cells.find((cell) => cell.x === x && cell.y === y) || null;
  }

  maskAt(cell) {
    if (!cell) return 0;
    if (cell.kind === "sink") return 15;
    return turned(cell.mask, cell.rot);
  }

  flow() {
    this.lit = new Map();
    this.edges = [];
    this.shorted = false;
    const seen = new Set();
    const visit = (x, y, enterBit, color, depth) => {
      if (depth > 48 || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
      const cell = this.cellAt(x, y);
      if (!cell) return;
      const mask = this.maskAt(cell);
      if (enterBit && (mask & enterBit) === 0) return;
      const key = `${x},${y},${color},${enterBit}`;
      if (seen.has(key)) return;
      seen.add(key);
      const spot = `${x},${y}`;
      if (!this.lit.has(spot)) this.lit.set(spot, new Set());
      const colors = this.lit.get(spot);
      colors.add(color);
      if (this.noCross && colors.has("blue") && colors.has("red")) {
        this.shorted = true;
        return;
      }
      if (cell.kind === "sink") return;
      DIRS.forEach((dir) => {
        if ((mask & dir.bit) === 0) return;
        if (dir.bit === enterBit) return;
        const nx = x + dir.x;
        const ny = y + dir.y;
        const back = dir.bit === 1 ? 4 : dir.bit === 4 ? 1 : dir.bit === 2 ? 8 : 2;
        this.edges.push({ x, y, nx, ny, color });
        visit(nx, ny, back, color, depth + 1);
      });
    };
    this.cells.filter((cell) => cell.kind === "source").forEach((cell) => {
      visit(cell.x, cell.y, 0, cell.color, 0);
    });
    const sinks = this.cells.filter((cell) => cell.kind === "sink");
    this.solved = !this.shorted && sinks.every((sink) => {
      const colors = this.lit.get(`${sink.x},${sink.y}`);
      const on = Boolean(colors && colors.has(sink.color));
      return sink.trap ? !on : on;
    });
  }

  turnAt(x, y) {
    const cell = this.cellAt(x, y);
    if (!cell || cell.kind !== "pipe") return false;
    cell.rot = (cell.rot + 1) % 4;
    this.flow();
    return true;
  }

  nearestPipe() {
    let best = null;
    let bestDist = 0.75;
    this.cells.forEach((cell) => {
      if (cell.kind !== "pipe") return;
      const dist = Math.hypot(cell.x + 0.5 - this.px, cell.y + 0.5 - this.py);
      if (dist < bestDist) {
        best = cell;
        bestDist = dist;
      }
    });
    return best;
  }

  blocked(x, y) {
    const r = 0.22;
    const points = [[x - r, y - r], [x + r, y - r], [x - r, y + r], [x + r, y + r]];
    return points.some(([px, py]) => px < 0.4 || py < 0.4 || px > this.w - 0.4 || py > this.h - 0.4);
  }

  step(dt) {
    let mx = 0;
    let my = 0;
    if (this.keys.KeyW || this.keys.ArrowUp) my -= 1;
    if (this.keys.KeyS || this.keys.ArrowDown) my += 1;
    if (this.keys.KeyA || this.keys.ArrowLeft) mx -= 1;
    if (this.keys.KeyD || this.keys.ArrowRight) mx += 1;
    if (!mx && !my) return;
    const length = Math.hypot(mx, my) || 1;
    const speed = 3.2 * dt;
    const nx = this.px + (mx / length) * speed;
    const ny = this.py + (my / length) * speed;
    if (!this.blocked(nx, this.py)) this.px = nx;
    if (!this.blocked(this.px, ny)) this.py = ny;
  }

  project(x, y, width, height) {
    const ox = width * 0.5;
    const oy = height * 0.22;
    return {
      x: ox + (x - y) * (TILE_W / 2),
      y: oy + (x + y) * (TILE_H / 2),
    };
  }

  draw(ctx, width, height) {
    const look = LOOK[this.skill] || LOOK.flood;
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, look.sky[0]);
    sky.addColorStop(0.42, look.sky[1]);
    sky.addColorStop(1, look.sky[2]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#fff4a8";
    ctx.beginPath();
    ctx.arc(width * 0.84, height * 0.13, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    [[0.16, 0.14, 64], [0.26, 0.18, 42], [0.58, 0.11, 50]].forEach(([x, y, r]) => {
      ctx.beginPath();
      ctx.ellipse(width * x, height * y, r, r * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
    });
    const roofs = ["#fb7185", "#38bdf8", "#facc15", "#a78bfa", "#34d399", "#fb923c"];
    for (let i = 0; i < 9; i += 1) {
      const hx = width * 0.08 + i * (width * 0.1);
      const hy = height * 0.62;
      ctx.fillStyle = roofs[i % roofs.length];
      ctx.fillRect(hx, hy, 46, 36);
      ctx.fillStyle = "#fff7ed";
      ctx.beginPath();
      ctx.moveTo(hx - 6, hy);
      ctx.lineTo(hx + 23, hy - 22);
      ctx.lineTo(hx + 52, hy);
      ctx.fill();
      ctx.fillStyle = "#fef08a";
      ctx.fillRect(hx + 16, hy + 12, 12, 12);
    }
    ctx.fillStyle = look.lawn;
    ctx.beginPath();
    ctx.ellipse(width * 0.5, height * 0.78, width * 0.46, height * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
    const tiles = [];
    for (let y = 0; y < this.h; y += 1) {
      for (let x = 0; x < this.w; x += 1) tiles.push({ x, y });
    }
    tiles.sort((a, b) => a.x + a.y - (b.x + b.y));
    tiles.forEach((tile) => this.drawTile(ctx, width, height, tile.x, tile.y));
    this.drawBeams(ctx, width, height);
    this.cells.forEach((cell) => this.drawMachine(ctx, width, height, cell));
    this.drawPlayer(ctx, width, height);
  }

  drawTile(ctx, width, height, x, y) {
    const top = this.project(x, y, width, height);
    const look = LOOK[this.skill] || LOOK.flood;
    const edge = x === 0 || y === 0 || x === this.w - 1 || y === this.h - 1;
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(top.x + TILE_W / 2, top.y + TILE_H / 2);
    ctx.lineTo(top.x, top.y + TILE_H);
    ctx.lineTo(top.x - TILE_W / 2, top.y + TILE_H / 2);
    ctx.closePath();
    ctx.fillStyle = edge ? look.edge : (x + y) % 2 ? look.a : look.b;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.stroke();
    if (edge) {
      ctx.fillStyle = look.wall;
      ctx.beginPath();
      ctx.moveTo(top.x - TILE_W / 2, top.y + TILE_H / 2);
      ctx.lineTo(top.x, top.y + TILE_H);
      ctx.lineTo(top.x, top.y + TILE_H + 28);
      ctx.lineTo(top.x - TILE_W / 2, top.y + TILE_H / 2 + 28);
      ctx.fill();
      ctx.fillStyle = look.post;
      ctx.fillRect(top.x - 5, top.y - 20, 10, 24);
      ctx.fillStyle = "#fde047";
      ctx.beginPath();
      ctx.arc(top.x, top.y - 22, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawBeams(ctx, width, height) {
    this.edges.forEach((edge) => {
      const a = this.project(edge.x + 0.5, edge.y + 0.5, width, height);
      const b = this.project(edge.nx + 0.5, edge.ny + 0.5, width, height);
      ctx.strokeStyle = edge.color === "red" ? "#ff2d6a" : "#00e5ff";
      ctx.lineWidth = 8;
      ctx.lineCap = "round";
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y + TILE_H / 2);
      ctx.lineTo(b.x, b.y + TILE_H / 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
    });
  }

  drawArms(ctx, width, height, cell, color, widthPx) {
    const mask = this.maskAt(cell);
    const here = this.project(cell.x + 0.5, cell.y + 0.5, width, height);
    ctx.strokeStyle = color;
    ctx.lineWidth = widthPx;
    ctx.lineCap = "round";
    DIRS.forEach((dir) => {
      if ((mask & dir.bit) === 0) return;
      const next = this.project(cell.x + 0.5 + dir.x * 0.48, cell.y + 0.5 + dir.y * 0.48, width, height);
      ctx.beginPath();
      ctx.moveTo(here.x, here.y + TILE_H / 2);
      ctx.lineTo(next.x, next.y + TILE_H / 2);
      ctx.stroke();
    });
  }

  drawMachine(ctx, width, height, cell) {
    const p = this.project(cell.x + 0.5, cell.y + 0.5, width, height);
    const cx = p.x;
    const cy = p.y + TILE_H / 2;
    if (cell.kind === "pipe") {
      this.drawArms(ctx, width, height, cell, "#fff7ed", 7);
      ctx.fillStyle = "#f97316";
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    if (cell.kind === "source") this.drawArms(ctx, width, height, cell, cell.color === "red" ? "#ff8fab" : "#7df9ff", 7);
    const color = cell.color === "red" ? "#ff2d6a" : "#00d4ff";
    ctx.fillStyle = "rgba(180, 230, 255, 0.18)";
    ctx.beginPath();
    ctx.arc(cx, cy - 16, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 34);
    ctx.lineTo(cx + 12, cy - 14);
    ctx.lineTo(cx, cy - 4);
    ctx.lineTo(cx - 12, cy - 14);
    ctx.closePath();
    ctx.fill();
    if (cell.kind === "sink") {
      const colors = this.lit.get(`${cell.x},${cell.y}`);
      const on = colors && colors.has(cell.color) && !this.shorted;
      ctx.fillStyle = on ? "#ffe29a" : "#f3d2b4";
      ctx.beginPath();
      ctx.arc(cx, cy - 36, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = cell.trap ? "#fb7185" : (on ? "#4ade80" : "#facc15");
      ctx.fillRect(cx - 6, cy - 30, 12, 14);
      if (cell.trap) {
        ctx.strokeStyle = "#ff5b5b";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx - 8, cy - 32);
        ctx.lineTo(cx + 8, cy - 16);
        ctx.moveTo(cx + 8, cy - 32);
        ctx.lineTo(cx - 8, cy - 16);
        ctx.stroke();
        ctx.lineWidth = 1;
      }
    }
  }

  drawPlayer(ctx, width, height) {
    const p = this.project(this.px, this.py, width, height);
    const cx = p.x;
    const cy = p.y + TILE_H / 2;
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, 14, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#7c3aed";
    ctx.fillRect(cx - 7, cy - 8, 5, 12);
    ctx.fillRect(cx + 2, cy - 8, 5, 12);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(cx - 8, cy - 6, 6, 4);
    ctx.fillRect(cx + 2, cy - 6, 6, 4);
    ctx.fillStyle = "#2563eb";
    ctx.fillRect(cx - 10, cy - 24, 20, 16);
    ctx.fillStyle = "#ff4d6d";
    ctx.fillRect(cx - 10, cy - 24, 20, 5);
    ctx.fillStyle = "#ffd0a8";
    ctx.beginPath();
    ctx.arc(cx, cy - 32, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(cx - 6, cy - 34, 4, 3);
    ctx.fillRect(cx + 2, cy - 34, 4, 3);
  }

  pick(mx, my, width, height) {
    let best = null;
    let bestDist = 36;
    this.cells.forEach((cell) => {
      if (cell.kind !== "pipe") return;
      const p = this.project(cell.x + 0.5, cell.y + 0.5, width, height);
      const dist = Math.hypot(mx - p.x, my - (p.y + TILE_H / 2));
      if (dist < bestDist) {
        best = cell;
        bestDist = dist;
      }
    });
    return best;
  }
}

window.Room = Room;
window.ROOMS = ROOMS;
window.LOOK = LOOK;
window.ROOM_COUNT = ROOM_COUNT;
