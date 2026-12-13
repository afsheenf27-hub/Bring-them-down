/* First-person Ward 14. You walk the cross of lanes. The scanner is only a HUD. */

const WARD_N = 23;

class WardView {
  constructor(canvas, mini, hooks) {
    this.canvas = canvas;
    this.mini = mini;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.mctx = mini.getContext("2d");
    this.hooks = hooks;
    this.W = 480;
    this.H = 270;
    this.canvas.width = this.W;
    this.canvas.height = this.H;
    this.image = this.ctx.createImageData(this.W, this.H);
    this.px = this.image.data;
    this.z = new Float32Array(this.W);
    this.keys = {};
    this.posX = 11.5;
    this.posY = 11.5;
    this.dirX = 0;
    this.dirY = -1;
    this.planeX = 0.7;
    this.planeY = 0;
    this.bob = 0;
    this.walk = 0;
    this.running = false;
    this.lookHint = true;
    this._onKeyDown = (e) => this.onKey(e, true);
    this._onKeyUp = (e) => this.onKey(e, false);
    this._onMouse = (e) => this.onMouse(e);
    this._onClick = () => {
      if (this.canvas.requestPointerLock) this.canvas.requestPointerLock();
      this.lookHint = false;
    };
    this._loop = (now) => this.frame(now);
    this.last = 0;
  }

  start() {
    this.build();
    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("keyup", this._onKeyUp);
    document.addEventListener("mousemove", this._onMouse);
    this.canvas.addEventListener("click", this._onClick);
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this._loop);
  }

  stop() {
    this.running = false;
    window.removeEventListener("keydown", this._onKeyDown);
    window.removeEventListener("keyup", this._onKeyUp);
    document.removeEventListener("mousemove", this._onMouse);
    this.canvas.removeEventListener("click", this._onClick);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  build() {
    const n = WARD_N;
    this.wall = Array.from({ length: n }, () => Array(n).fill(1));
    this.floor = Array.from({ length: n }, () => Array(n).fill(0));
    const open = (x0, y0, x1, y1) => {
      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) this.wall[y][x] = 0;
      }
    };
    open(9, 9, 13, 13);
    open(10, 2, 12, 8);
    open(10, 14, 12, 20);
    open(2, 10, 8, 12);
    open(14, 10, 20, 12);
    this.streets = [
      { hazard: [11.5, 2.65], along: "y", far: -1, mouth: 8 },
      { hazard: [20.35, 11.5], along: "x", far: 1, mouth: 14 },
      { hazard: [11.5, 20.35], along: "y", far: 1, mouth: 14 },
      { hazard: [2.65, 11.5], along: "x", far: -1, mouth: 8 },
    ];
    const cases = this.hooks.cases();
    cases.forEach((item, index) => this.paintStreet(index, item.scene || "clear"));
    this.posX = 11.5;
    this.posY = 11.5;
    this.dirX = 0;
    this.dirY = -1;
    this.planeX = 0.7;
    this.planeY = 0;
  }

  paintStreet(index, scene) {
    const wet = scene === "wet_road";
    const ranges = [
      { x0: 10, x1: 12, y0: 2, y1: 8, waterFrom: 2, waterTo: 4 },
      { x0: 14, x1: 20, y0: 10, y1: 12, waterFrom: 17, waterTo: 20, horizontal: true },
      { x0: 10, x1: 12, y0: 14, y1: 20, waterFrom: 18, waterTo: 20 },
      { x0: 2, x1: 8, y0: 10, y1: 12, waterFrom: 2, waterTo: 5, horizontal: true },
    ][index];
    for (let y = ranges.y0; y <= ranges.y1; y += 1) {
      for (let x = ranges.x0; x <= ranges.x1; x += 1) {
        const edge = ranges.horizontal ? y !== 11 : x !== 11;
        const along = ranges.horizontal ? x : y;
        const flooded = scene === "standing_water" && along >= ranges.waterFrom && along <= ranges.waterTo;
        if (flooded) this.floor[y][x] = 2;
        else if (wet) this.floor[y][x] = edge ? 4 : 1;
        else this.floor[y][x] = edge ? 3 : 0;
      }
    }
  }

  onKey(event, down) {
    if (!this.running) return;
    if (event.target && event.target.closest && event.target.closest("dialog")) return;
    const move = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"];
    if (move.includes(event.code)) event.preventDefault();
    this.keys[event.code] = down;
    if (!down) return;
    if (event.code === "KeyF" || event.code === "Space") this.plant();
    if (event.code === "Enter" && this.inSquare()) this.hooks.onCommit();
    this.lookHint = false;
  }

  onMouse(event) {
    if (!this.running || document.pointerLockElement !== this.canvas) return;
    this.turn(-event.movementX * 0.0022);
  }

  turn(angle) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const odx = this.dirX;
    const opx = this.planeX;
    this.dirX = this.dirX * c - this.dirY * s;
    this.dirY = odx * s + this.dirY * c;
    this.planeX = this.planeX * c - this.planeY * s;
    this.planeY = opx * s + this.planeY * c;
  }

  solid(x, y) {
    const r = 0.2;
    if (x < r || y < r || x > WARD_N - r || y > WARD_N - r) return true;
    for (const dx of [-r, r]) {
      for (const dy of [-r, r]) {
        const cx = Math.floor(x + dx);
        const cy = Math.floor(y + dy);
        if (this.wall[cy][cx]) return true;
      }
    }
    return false;
  }

  streetAt(x, y) {
    if (y < 9 && x >= 10 && x < 13) return 0;
    if (x >= 14 && y >= 10 && y < 13) return 1;
    if (y >= 14 && x >= 10 && x < 13) return 2;
    if (x < 9 && y >= 10 && y < 13) return 3;
    return -1;
  }

  inSquare() {
    return this.posX >= 9 && this.posX < 14 && this.posY >= 9 && this.posY < 14;
  }

  lookingAt() {
    const here = this.streetAt(this.posX, this.posY);
    if (here >= 0) return here;
    let x = this.posX;
    let y = this.posY;
    for (let i = 0; i < 18; i += 1) {
      x += this.dirX * 0.45;
      y += this.dirY * 0.45;
      const cx = Math.floor(x);
      const cy = Math.floor(y);
      if (cx < 0 || cy < 0 || cx >= WARD_N || cy >= WARD_N || this.wall[cy][cx]) break;
      const street = this.streetAt(x, y);
      if (street >= 0) return street;
    }
    return -1;
  }

  nearStreet() {
    let best = -1;
    let bestDist = 1.7;
    this.streets.forEach((street, index) => {
      const dx = this.posX - street.hazard[0];
      const dy = this.posY - street.hazard[1];
      const dist = Math.hypot(dx, dy);
      if (dist < bestDist) {
        best = index;
        bestDist = dist;
      }
    });
    return best;
  }

  plant() {
    const index = this.nearStreet();
    if (index < 0) return;
    const item = this.hooks.cases()[index];
    if (!item) return;
    const crews = this.hooks.crews;
    if (crews.has(item.id)) crews.delete(item.id);
    else if (crews.size < 2) crews.add(item.id);
    this.hooks.onCrews();
  }

  frame(now) {
    if (!this.running) return;
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0);
    this.last = now;
    this.step(dt);
    this.draw();
    this.drawMap();
    this.hooks.onFrame(this);
    requestAnimationFrame(this._loop);
  }

  step(dt) {
    let turn = 0;
    if (this.keys.ArrowLeft) turn += 1.7 * dt;
    if (this.keys.ArrowRight) turn -= 1.7 * dt;
    if (turn) this.turn(turn);
    let forward = 0;
    let strafe = 0;
    if (this.keys.KeyW || this.keys.ArrowUp) forward += 1;
    if (this.keys.KeyS || this.keys.ArrowDown) forward -= 1;
    if (this.keys.KeyA) strafe -= 1;
    if (this.keys.KeyD) strafe += 1;
    const cell = this.floor[Math.floor(this.posY)][Math.floor(this.posX)];
    const speed = (cell === 2 ? 1.55 : 2.7) * dt;
    if (forward || strafe) this.walk += dt * 9;
    const mx = (this.dirX * forward + this.planeX * strafe) * speed;
    const my = (this.dirY * forward + this.planeY * strafe) * speed;
    if (!this.solid(this.posX + mx, this.posY)) this.posX += mx;
    if (!this.solid(this.posX, this.posY + my)) this.posY += my;
    const moving = Math.abs(mx) + Math.abs(my) > 0;
    this.bob = moving ? Math.sin(this.walk) * 5 : this.bob * 0.8;
  }

  bootLine() {
    const x = Math.floor(this.posX);
    const y = Math.floor(this.posY);
    if (y < 0 || x < 0 || y >= WARD_N || x >= WARD_N) return "";
    const kind = this.floor[y][x];
    if (kind === 2) return "It is over the kerb.";
    if (kind === 1 || kind === 4) return "Shine on the surface. The dashes are still here.";
    return "";
  }

  draw() {
    const { W, H, px } = this;
    const fog = [78, 90, 102];
    const bob = this.bob | 0;
    const rain = this.hooks.rain();
    const skyTop = [148 - rain * 28, 162 - rain * 22, 176 - rain * 16];
    for (let y = 0; y < H; y += 1) {
      const t = y / H;
      const r = skyTop[0] * (1 - t) + fog[0] * t;
      const g = skyTop[1] * (1 - t) + fog[1] * t;
      const b = skyTop[2] * (1 - t) + fog[2] * t;
      for (let x = 0; x < W; x += 1) {
        const i = (y * W + x) * 4;
        px[i] = r;
        px[i + 1] = g;
        px[i + 2] = b;
        px[i + 3] = 255;
      }
    }
    this.castFloor(bob, fog);
    const z = this.z;
    z.fill(1e9);
    for (let x = 0; x < W; x += 1) this.castWall(x, bob, fog);
    this.castSprites(bob, fog);
    this.castRain(rain);
    this.ctx.putImageData(this.image, 0, 0);
  }

  castFloor(bob, fog) {
    const { W, H, px } = this;
    const horizon = H / 2 + bob;
    const rayX0 = this.dirX - this.planeX;
    const rayY0 = this.dirY - this.planeY;
    const rayX1 = this.dirX + this.planeX;
    const rayY1 = this.dirY + this.planeY;
    for (let y = Math.max(horizon + 1, 0) | 0; y < H; y += 1) {
      const p = y - horizon;
      if (p < 1) continue;
      const row = (0.5 * H) / p;
      const stepX = (row * (rayX1 - rayX0)) / W;
      const stepY = (row * (rayY1 - rayY0)) / W;
      let fx = this.posX + row * rayX0;
      let fy = this.posY + row * rayY0;
      const shade = Math.min(0.45, row / 22);
      for (let x = 0; x < W; x += 1) {
        const cx = fx | 0;
        const cy = fy | 0;
        let color = fog;
        if (cx >= 0 && cy >= 0 && cx < WARD_N && cy < WARD_N && !this.wall[cy][cx]) {
          color = this.floorColor(cx, cy, fx, fy);
          color = mix(color, fog, shade);
        }
        const i = (y * W + x) * 4;
        px[i] = color[0];
        px[i + 1] = color[1];
        px[i + 2] = color[2];
        fx += stepX;
        fy += stepY;
      }
    }
  }

  floorColor(cx, cy, fx, fy) {
    const decal = this.decal(fx, fy);
    if (decal) return decal;
    const kind = this.floor[cy][cx];
    if (kind === 2) {
      const ripple = ((fx * 3 + fy * 5) | 0) % 7 === 0 ? 18 : 0;
      return [46 + ripple, 128, 148];
    }
    const kerb = kind === 3 || kind === 4;
    let color = kerb ? [186, 178, 164] : kind === 1 ? [96, 124, 136] : [158, 154, 146];
    if (kind !== 2 && this.isDash(cx, cy, fx, fy)) color = [236, 232, 214];
    return color;
  }

  decal(fx, fy) {
    const cases = this.hooks.cases();
    for (let i = 0; i < cases.length; i += 1) {
      const [hx, hy] = this.streets[i].hazard;
      const dx = fx - hx;
      const dy = fy - hy;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) continue;
      const scene = cases[i].scene;
      if (scene === "blocked_drain" && dx * dx * 1.4 + dy * dy * 1.4 < 0.5) {
        if (dx > 0.08 && dx < 0.32 && dy > -0.05 && dy < 0.22) return [36, 78, 150];
        if (dx > 0.2 && dy > 0.05 && dy < 0.28) return [170, 56, 46];
        return [92, 62, 40];
      }
      if (scene === "garbage" && dx > 0.28 && dx < 0.95 && Math.abs(dy) < 0.55) {
        const swatch = [[186, 64, 52], [46, 110, 168], [214, 176, 48], [64, 140, 78]];
        return swatch[(Math.floor((dy + 0.55) * 4) + i) & 3];
      }
      if (scene === "standing_water") return null;
      const vertical = i % 2 === 0;
      const along = vertical ? dy : dx;
      const across = vertical ? dx : dy;
      if (Math.abs(across) > 0.55 || Math.abs(along) > 0.75) continue;
      const near = (i === 0 || i === 3) ? along > 0.22 : along < -0.22;
      if (scene === "hidden_blockage" && near && Math.abs(across) < 0.48) {
        return ((across * 8) | 0) % 2 === 0 ? [28, 86, 34] : [130, 102, 42];
      }
      if ((((along + 1) * 9) | 0) % 2 === 0) return [26, 28, 32];
    }
    return null;
  }

  isDash(cx, cy, fx, fy) {
    if (this.floor[cy][cx] === 2) return false;
    if (cx >= 10 && cx <= 12 && Math.abs(fx - 11.5) < 0.12) {
      const f = fy - Math.floor(fy);
      return f > 0.12 && f < 0.38;
    }
    if (cy >= 10 && cy <= 12 && Math.abs(fy - 11.5) < 0.12) {
      const f = fx - Math.floor(fx);
      return f > 0.12 && f < 0.38;
    }
    return false;
  }

  castWall(x, bob, fog) {
    const { W, H } = this;
    const cameraX = (2 * x) / W - 1;
    const rayX = this.dirX + this.planeX * cameraX;
    const rayY = this.dirY + this.planeY * cameraX;
    let mapX = this.posX | 0;
    let mapY = this.posY | 0;
    const deltaX = rayX === 0 ? 1e30 : Math.abs(1 / rayX);
    const deltaY = rayY === 0 ? 1e30 : Math.abs(1 / rayY);
    let stepX;
    let stepY;
    let sideX;
    let sideY;
    if (rayX < 0) {
      stepX = -1;
      sideX = (this.posX - mapX) * deltaX;
    } else {
      stepX = 1;
      sideX = (mapX + 1 - this.posX) * deltaX;
    }
    if (rayY < 0) {
      stepY = -1;
      sideY = (this.posY - mapY) * deltaY;
    } else {
      stepY = 1;
      sideY = (mapY + 1 - this.posY) * deltaY;
    }
    let side = 0;
    for (let n = 0; n < 48; n += 1) {
      if (sideX < sideY) {
        sideX += deltaX;
        mapX += stepX;
        side = 0;
      } else {
        sideY += deltaY;
        mapY += stepY;
        side = 1;
      }
      if (mapX < 0 || mapY < 0 || mapX >= WARD_N || mapY >= WARD_N || this.wall[mapY][mapX]) break;
    }
    const perp = side === 0 ? sideX - deltaX : sideY - deltaY;
    this.z[x] = perp;
    const line = (H / perp) | 0;
    let start = ((-line / 2 + H / 2 + bob) | 0);
    let end = ((line / 2 + H / 2 + bob) | 0);
    if (start < 0) start = 0;
    if (end >= H) end = H - 1;
    let wallX = side === 0 ? this.posY + perp * rayY : this.posX + perp * rayX;
    wallX -= Math.floor(wallX);
    const endStreet = this.endStreet(mapX, mapY);
    const span = Math.max(1, end - start);
    for (let y = start; y <= end; y += 1) {
      const texY = (y - (H / 2 + bob - line / 2)) / line;
      const color = this.wallColor(mapX, mapY, side, wallX, texY, endStreet);
      const shaded = mix(color, fog, Math.min(0.42, perp / 18));
      const i = (y * W + x) * 4;
      this.px[i] = shaded[0];
      this.px[i + 1] = shaded[1];
      this.px[i + 2] = shaded[2];
    }
  }

  endStreet(mapX, mapY) {
    if (mapY === 1 && mapX >= 10 && mapX <= 12) return 0;
    if (mapX === 21 && mapY >= 10 && mapY <= 12) return 1;
    if (mapY === 21 && mapX >= 10 && mapX <= 12) return 2;
    if (mapX === 1 && mapY >= 10 && mapY <= 12) return 3;
    return -1;
  }

  wallColor(mapX, mapY, side, wallX, texY, endStreet) {
    const bases = [
      [92, 104, 118],
      [124, 112, 98],
      [88, 108, 100],
      [116, 112, 124],
    ];
    let color = bases[(mapX * 3 + mapY) & 3].slice();
    if (side === 1) color = color.map((c) => c * 0.78);
    const col = (wallX * 4) | 0;
    const row = (texY * 7) | 0;
    if (texY > 0.12 && texY < 0.78 && col % 2 === 0 && row % 2 === 0) {
      const lit = (mapX * 5 + mapY + col + row) % 4 === 0;
      color = lit ? [242, 196, 96] : [58, 72, 88];
    }
    if (endStreet >= 0 && texY > 0.28 && texY < 0.72 && wallX > 0.28 && wallX < 0.72) {
      const kind = (this.hooks.cases()[endStreet] || {}).kind;
      color = this.landmark(kind, wallX, texY) || color;
    }
    return color;
  }

  landmark(kind, u, v) {
    if (kind === "clinic") {
      if (Math.abs(u - 0.5) < 0.04 || Math.abs(v - 0.5) < 0.05) return [176, 48, 42];
      return [230, 230, 226];
    }
    if (kind === "market") {
      const stripe = (u * 8) | 0;
      return stripe % 2 ? [186, 64, 48] : [226, 196, 86];
    }
    if (kind === "school") return [214, 210, 196];
    if (kind === "drain") return v < 0.48 ? [196, 170, 64] : [54, 58, 62];
    return null;
  }

  sprites() {
    const list = [];
    const cases = this.hooks.cases();
    cases.forEach((item, index) => {
      if (!this.hooks.crews.has(item.id)) return;
      const [hx, hy] = this.streets[index].hazard;
      list.push({ x: hx + 0.55, y: hy + 0.15, kind: "flag", drop: 0.05, scale: 0.9 });
    });
    return list;
  }

  castSprites(bob, fog) {
    const list = this.sprites();
    list.forEach((sprite) => {
      sprite.dist = (this.posX - sprite.x) ** 2 + (this.posY - sprite.y) ** 2;
    });
    list.sort((a, b) => b.dist - a.dist);
    const { W, H } = this;
    const inv = 1 / (this.planeX * this.dirY - this.dirX * this.planeY);
    list.forEach((sprite) => {
      const sx = sprite.x - this.posX;
      const sy = sprite.y - this.posY;
      const tx = inv * (this.dirY * sx - this.dirX * sy);
      const ty = inv * (-this.planeY * sx + this.planeX * sy);
      if (ty < 0.25) return;
      const screenX = ((W / 2) * (1 + tx / ty)) | 0;
      const height = Math.abs((H / ty) * sprite.scale) | 0;
      const width = height;
      const vShift = ((sprite.drop * H) / ty) | 0;
      let startY = ((-height / 2 + H / 2 + bob + vShift) | 0);
      let endY = ((height / 2 + H / 2 + bob + vShift) | 0);
      let startX = ((-width / 2 + screenX) | 0);
      let endX = ((width / 2 + screenX) | 0);
      if (startY < 0) startY = 0;
      if (endY >= H) endY = H - 1;
      if (startX < 0) startX = 0;
      if (endX >= W) endX = W - 1;
      for (let x = startX; x < endX; x += 1) {
        if (ty >= this.z[x]) continue;
        const u = (x - (-width / 2 + screenX)) / width;
        for (let y = startY; y < endY; y += 1) {
          const v = (y - (-height / 2 + H / 2 + bob + vShift)) / height;
          const color = this.spritePixel(sprite, u, v);
          if (!color) continue;
          const shaded = mix(color, fog, Math.min(0.75, ty / 11));
          const i = (y * W + x) * 4;
          this.px[i] = shaded[0];
          this.px[i + 1] = shaded[1];
          this.px[i + 2] = shaded[2];
        }
      }
    });
  }

  spritePixel(sprite, u, v) {
    if (sprite.kind === "mound") {
      const dx = u - 0.5;
      const dy = v - 0.58;
      if (dx * dx * 2.4 + dy * dy * 3.4 > 0.22) return null;
      if (u > 0.42 && u < 0.68 && v > 0.4 && v < 0.62) return [36, 78, 150];
      if (u > 0.55 && u < 0.75 && v > 0.48 && v < 0.66) return [170, 56, 46];
      return [92, 62, 40];
    }
    if (sprite.kind === "bag") {
      if (u < 0.18 || u > 0.86 || v < 0.22 || v > 0.9) return null;
      return sprite.color;
    }
    if (sprite.kind === "grate") {
      if (v < 0.35 || v > 0.96 || u < 0.12 || u > 0.88) return null;
      if (((v * 18) | 0) % 2 === 0) return [28, 30, 34];
      return null;
    }
    if (sprite.kind === "leaves") {
      if (v < 0.62) return null;
      const n = (u * 7) | 0;
      const cx = (n + 0.5) / 7;
      const dx = u - cx;
      const dy = v - 0.82;
      if (dx * dx * 50 + dy * dy * 18 < 1) return n === 3 ? [120, 96, 40] : [28, 78, 32];
      return null;
    }
    if (sprite.kind === "floater") {
      const dx = u - 0.5;
      const dy = (v - 0.55) * 2.2;
      if (dx * dx + dy * dy > 0.18) return null;
      return [24, 40, 48];
    }
    if (sprite.kind === "flag") {
      if (Math.abs(u - 0.38) < 0.035 && v > 0.15 && v < 0.95) return [48, 36, 24];
      if (u > 0.38 && u < 0.82 && v > 0.18 && v < 0.48) return [226, 162, 58];
      return null;
    }
    return null;
  }

  castRain(rain) {
    const count = (30 + rain * 90) | 0;
    const t = performance.now() / 16;
    for (let n = 0; n < count; n += 1) {
      const x = ((n * 47 + t * (1.2 + rain)) | 0) % this.W;
      const y = ((n * 83 + t * 4) | 0) % this.H;
      for (let k = 0; k < 7; k += 1) {
        const xx = x - (k * 0.4) | 0;
        const yy = y + k;
        if (xx < 0 || yy >= this.H) continue;
        const i = (yy * this.W + xx) * 4;
        this.px[i] = 210;
        this.px[i + 1] = 216;
        this.px[i + 2] = 222;
      }
    }
  }

  drawMap() {
    const ctx = this.mctx;
    const s = 6;
    ctx.fillStyle = "#141a20";
    ctx.fillRect(0, 0, this.mini.width, this.mini.height);
    for (let y = 0; y < WARD_N; y += 1) {
      for (let x = 0; x < WARD_N; x += 1) {
        if (this.wall[y][x]) continue;
        const kind = this.floor[y][x];
        ctx.fillStyle = kind === 2 ? "#2a6e80" : kind === 1 || kind === 4 ? "#5d7380" : "#8a877e";
        ctx.fillRect(x * s, y * s, s, s);
      }
    }
    const cases = this.hooks.cases();
    this.streets.forEach((street, index) => {
      if (!this.hooks.crews.has(cases[index].id)) return;
      ctx.fillStyle = "#e2a23a";
      ctx.fillRect(street.hazard[0] * s - 2, street.hazard[1] * s - 2, 5, 5);
    });
    ctx.save();
    ctx.translate(this.posX * s, this.posY * s);
    ctx.rotate(Math.atan2(this.dirY, this.dirX));
    ctx.fillStyle = "#f2efe6";
    ctx.beginPath();
    ctx.moveTo(5, 0);
    ctx.lineTo(-3, 3);
    ctx.lineTo(-3, -3);
    ctx.fill();
    ctx.restore();
  }
}

function mix(color, fog, t) {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  return [
    color[0] + (fog[0] - color[0]) * k,
    color[1] + (fog[1] - color[1]) * k,
    color[2] + (fog[2] - color[2]) * k,
  ];
}
