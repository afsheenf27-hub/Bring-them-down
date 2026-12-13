/* Three floors of a clinic. Yellow stairs go up and down. Green door is the street. */

const CLINIC_N = 16;

class Clinic {
  constructor(canvas, mini) {
    this.canvas = canvas;
    this.mini = mini;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.mctx = mini.getContext("2d");
    this.W = 420;
    this.H = 240;
    this.canvas.width = this.W;
    this.canvas.height = this.H;
    this.image = this.ctx.createImageData(this.W, this.H);
    this.px = this.image.data;
    this.z = new Float32Array(this.W);
    this.keys = {};
    this.posX = 8.5;
    this.posY = 7.2;
    this.dirX = 0;
    this.dirY = -1;
    this.planeX = 0.66;
    this.planeY = 0;
    this.pitch = 0;
    this.floor = 2;
    this.flood = 0;
    this.bob = 0;
    this.walk = 0;
    this.running = false;
    this.people = [];
    this._down = (e) => this.onKey(e, true);
    this._up = (e) => this.onKey(e, false);
    this._mouse = (e) => this.onMouse(e);
    this._click = () => this.canvas.requestPointerLock && this.canvas.requestPointerLock();
    this._loop = (now) => this.frame(now);
    this.last = 0;
    this.onAction = () => {};
    this.buildWalls();
  }

  buildWalls() {
    const n = CLINIC_N;
    this.wall = Array.from({ length: n }, () => Array(n).fill(1));
    const open = (x0, y0, x1, y1) => {
      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) this.wall[y][x] = 0;
      }
    };
    open(1, 6, 14, 8);
    open(1, 2, 4, 4);
    open(2, 5, 2, 5);
    open(6, 2, 9, 4);
    open(7, 5, 7, 5);
    open(11, 2, 14, 4);
    open(12, 5, 12, 5);
  }

  start() {
    window.addEventListener("keydown", this._down);
    window.addEventListener("keyup", this._up);
    document.addEventListener("mousemove", this._mouse);
    this.canvas.addEventListener("click", this._click);
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame(this._loop);
  }

  stop() {
    this.running = false;
    window.removeEventListener("keydown", this._down);
    window.removeEventListener("keyup", this._up);
    document.removeEventListener("mousemove", this._mouse);
    this.canvas.removeEventListener("click", this._click);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  onKey(event, down) {
    if (!this.running) return;
    const codes = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "KeyE", "KeyQ"];
    if (codes.includes(event.code)) event.preventDefault();
    this.keys[event.code] = down;
    if (down && (event.code === "KeyE" || event.code === "KeyQ" || event.code === "Space")) {
      this.onAction(event.code);
    }
  }

  onMouse(event) {
    if (!this.running || document.pointerLockElement !== this.canvas) return;
    this.turn(-event.movementX * 0.0022);
    this.pitch = clamp(this.pitch + event.movementY * 0.004, -1, 1);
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
    const r = 0.22;
    if (x < r || y < r || x > CLINIC_N - r || y > CLINIC_N - r) return true;
    for (const dx of [-r, r]) {
      for (const dy of [-r, r]) {
        if (this.wall[Math.floor(y + dy)][Math.floor(x + dx)]) return true;
      }
    }
    return false;
  }

  onStairs() {
    return Math.floor(this.posX) === 1 && this.posY >= 6 && this.posY < 9;
  }

  onExit() {
    return this.floor === 0 && this.posX >= 12.4 && this.posY >= 6 && this.posY < 9;
  }

  frame(now) {
    if (!this.running) return;
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0);
    this.last = now;
    this.step(dt);
    this.draw();
    this.drawMap();
    requestAnimationFrame(this._loop);
  }

  step(dt) {
    if (this.keys.ArrowLeft) this.turn(1.6 * dt);
    if (this.keys.ArrowRight) this.turn(-1.6 * dt);
    if (this.keys.ArrowUp) this.pitch = clamp(this.pitch - 0.9 * dt, -1, 1);
    if (this.keys.ArrowDown) this.pitch = clamp(this.pitch + 0.9 * dt, -1, 1);
    let forward = 0;
    let strafe = 0;
    if (this.keys.KeyW) forward += 1;
    if (this.keys.KeyS) forward -= 1;
    if (this.keys.KeyA) strafe -= 1;
    if (this.keys.KeyD) strafe += 1;
    const speed = 2.5 * dt;
    const mx = (this.dirX * forward + this.planeX * strafe) * speed;
    const my = (this.dirY * forward + this.planeY * strafe) * speed;
    if (forward || strafe) this.walk += dt * 8;
    if (!this.solid(this.posX + mx, this.posY)) this.posX += mx;
    if (!this.solid(this.posX, this.posY + my)) this.posY += my;
    this.bob = forward || strafe ? Math.sin(this.walk) * 4 : this.bob * 0.85;
  }

  floorKind(x, y) {
    if (x === 1 && y >= 6 && y <= 8) return "stair";
    if (this.floor === 0 && x >= 13 && y >= 6 && y <= 8) return "exit";
    if (y >= 2 && y <= 4) return "room";
    return "hall";
  }

  draw() {
    const { W, H, px } = this;
    const fog = [150, 164, 176];
    const bob = this.bob | 0;
    const horizonShift = bob - this.pitch * H * 0.42;
    for (let y = 0; y < H; y += 1) {
      const t = y / H;
      const r = 186 * (1 - t) + 120 * t;
      const g = 198 * (1 - t) + 138 * t;
      const b = 210 * (1 - t) + 150 * t;
      for (let x = 0; x < W; x += 1) {
        const i = (y * W + x) * 4;
        px[i] = r;
        px[i + 1] = g;
        px[i + 2] = b;
        px[i + 3] = 255;
      }
    }
    this.castFloor(horizonShift, fog);
    this.z.fill(1e9);
    for (let x = 0; x < W; x += 1) this.castWall(x, horizonShift, fog);
    this.castPeople(horizonShift, fog);
    this.ctx.putImageData(this.image, 0, 0);
    this.ctx.textAlign = "center";
    this.labels.forEach((label) => this.drawFigure(label));
    this.drawWater();
    const look = this.pitch < -0.25 ? "looking up" : this.pitch > 0.25 ? "looking down" : "looking level";
    this.ctx.textAlign = "right";
    this.ctx.fillStyle = "#1c2430";
    this.ctx.font = "12px Segoe UI, sans-serif";
    this.ctx.fillText(look, W - 10, H - 52);
  }

  castFloor(shift, fog) {
    const { W, H } = this;
    const horizon = H / 2 + shift;
    const rayX0 = this.dirX - this.planeX;
    const rayY0 = this.dirY - this.planeY;
    const rayX1 = this.dirX + this.planeX;
    const rayY1 = this.dirY + this.planeY;
    for (let y = Math.max(0, horizon + 1) | 0; y < H; y += 1) {
      const p = y - horizon;
      if (p < 1) continue;
      const row = (0.5 * H) / p;
      const stepX = (row * (rayX1 - rayX0)) / W;
      const stepY = (row * (rayY1 - rayY0)) / W;
      let fx = this.posX + row * rayX0;
      let fy = this.posY + row * rayY0;
      const shade = Math.min(0.35, row / 24);
      for (let x = 0; x < W; x += 1) {
        const cx = fx | 0;
        const cy = fy | 0;
        let color = fog;
        if (cx > 0 && cy > 0 && cx < CLINIC_N && cy < CLINIC_N && !this.wall[cy][cx]) {
          color = this.tileColor(cx, cy);
          color = mix(color, fog, shade);
        }
        const i = (y * W + x) * 4;
        this.px[i] = color[0];
        this.px[i + 1] = color[1];
        this.px[i + 2] = color[2];
        fx += stepX;
        fy += stepY;
      }
    }
  }

  tileColor(x, y) {
    const kind = this.floorKind(x, y);
    let color;
    if (kind === "stair") color = ((x + y) % 2) ? [232, 176, 48] : [250, 206, 90];
    else if (kind === "exit") color = [64, 168, 96];
    else if (kind === "room") color = [214, 206, 190];
    else color = [168, 164, 154];
    const depth = Math.max(0, Math.min(1, this.flood - this.floor));
    if (depth > 0.02) return mix(color, [32, 108, 176], Math.min(0.82, 0.28 + depth * 0.6));
    if (kind === "stair" && this.flood > 0.05) return mix(color, [42, 116, 176], Math.min(0.75, this.flood / 2.4));
    return color;
  }

  drawWater() {
    const depth = Math.max(0, Math.min(1, this.flood - this.floor));
    if (depth < 0.04) return;
    const y = this.H * (1 - depth * 0.8);
    const ctx = this.ctx;
    const wash = ctx.createLinearGradient(0, y, 0, this.H);
    wash.addColorStop(0, "rgba(186, 224, 245, 0.2)");
    wash.addColorStop(0.25, "rgba(46, 132, 196, 0.45)");
    wash.addColorStop(1, "rgba(14, 68, 120, 0.72)");
    ctx.fillStyle = wash;
    ctx.fillRect(0, y, this.W, this.H - y);
    ctx.fillStyle = "rgba(236, 248, 255, 0.95)";
    ctx.fillRect(0, y, this.W, 3);
  }

  castWall(x, shift, fog) {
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
    for (let n = 0; n < 32; n += 1) {
      if (sideX < sideY) {
        sideX += deltaX;
        mapX += stepX;
        side = 0;
      } else {
        sideY += deltaY;
        mapY += stepY;
        side = 1;
      }
      if (mapX < 0 || mapY < 0 || mapX >= CLINIC_N || mapY >= CLINIC_N || this.wall[mapY][mapX]) break;
    }
    const perp = Math.max(0.05, side === 0 ? sideX - deltaX : sideY - deltaY);
    this.z[x] = perp;
    const line = (H / perp) | 0;
    const mid = H / 2 + shift;
    let start = ((-line / 2 + mid) | 0);
    let end = ((line / 2 + mid) | 0);
    if (start < 0) start = 0;
    if (end >= H) end = H - 1;
    let wallX = side === 0 ? this.posY + perp * rayY : this.posX + perp * rayX;
    wallX -= Math.floor(wallX);
    for (let y = start; y <= end; y += 1) {
      const texY = (y - (mid - line / 2)) / line;
      let color = side ? [176, 184, 194] : [154, 164, 176];
      if (texY > 0.28 && texY < 0.62 && wallX > 0.28 && wallX < 0.72) color = [198, 214, 222];
      const shaded = mix(color, fog, Math.min(0.28, perp / 20));
      const i = (y * W + x) * 4;
      this.px[i] = shaded[0];
      this.px[i + 1] = shaded[1];
      this.px[i + 2] = shaded[2];
    }
  }

  castPeople(shift, fog) {
    this.labels = [];
    const list = this.people.map((person) => ({
      ...person,
      dist: (person.x - this.posX) ** 2 + (person.y - this.posY) ** 2,
    }));
    list.sort((a, b) => b.dist - a.dist);
    const { W, H } = this;
    const inv = 1 / (this.planeX * this.dirY - this.dirX * this.planeY);
    const mid = H / 2 + shift;
    list.forEach((person) => {
      const sx = person.x - this.posX;
      const sy = person.y - this.posY;
      const tx = inv * (this.dirY * sx - this.dirX * sy);
      const ty = inv * (-this.planeY * sx + this.planeX * sy);
      if (ty < 0.25) return;
      const screenX = (W / 2) * (1 + tx / ty);
      const height = Math.abs(H / ty) * 0.9;
      const col = screenX | 0;
      if (col < 0 || col >= W || ty >= this.z[col] || ty > 9) return;
      const feet = mid + height * 0.15;
      this.labels.push({
        x: screenX,
        y: Math.max(28, Math.min(H - 30, feet - height * 0.55)),
        h: Math.max(56, Math.min(height, 150)),
        text: person.name,
        shirt: person.shirt,
      });
    });
  }

  drawFigure(label) {
    const ctx = this.ctx;
    const h = label.h * 0.55;
    const x = label.x;
    const y = label.y;
    ctx.fillStyle = "#2a2018";
    ctx.beginPath();
    ctx.arc(x, y + h * 0.12, h * 0.13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f3d2b4";
    ctx.beginPath();
    ctx.arc(x, y + h * 0.14, h * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgb(${label.shirt[0]},${label.shirt[1]},${label.shirt[2]})`;
    ctx.fillRect(x - h * 0.16, y + h * 0.26, h * 0.32, h * 0.34);
    ctx.fillStyle = "#2c3340";
    ctx.fillRect(x - h * 0.1, y + h * 0.6, h * 0.07, h * 0.22);
    ctx.fillRect(x + h * 0.03, y + h * 0.6, h * 0.07, h * 0.22);
    ctx.font = "bold 14px Segoe UI, sans-serif";
    const width = ctx.measureText(label.text).width + 12;
    ctx.fillStyle = "rgba(16, 22, 30, 0.88)";
    ctx.fillRect(x - width / 2, y - 22, width, 18);
    ctx.fillStyle = "#fff8e8";
    ctx.fillText(label.text, x, y - 8);
  }

  drawMap() {
    const ctx = this.mctx;
    const s = 8;
    ctx.fillStyle = "#d5dde6";
    ctx.fillRect(0, 0, this.mini.width, this.mini.height);
    for (let y = 0; y < CLINIC_N; y += 1) {
      for (let x = 0; x < CLINIC_N; x += 1) {
        if (this.wall[y][x]) {
          ctx.fillStyle = "#8ea0b0";
          ctx.fillRect(x * s, y * s, s, s);
          continue;
        }
        const kind = this.floorKind(x, y);
        ctx.fillStyle = kind === "stair" ? "#e2a23a" : kind === "exit" ? "#3aaa68" : "#f4f0e6";
        ctx.fillRect(x * s, y * s, s, s);
        const depth = Math.max(0, Math.min(1, this.flood - this.floor));
        const wet = kind === "stair" ? Math.min(0.75, this.flood / 2.4) : depth;
        if (wet > 0.04) {
          ctx.fillStyle = `rgba(24, 104, 176, ${0.25 + wet * 0.6})`;
          ctx.fillRect(x * s, y * s, s, s);
        }
      }
    }
    this.people.forEach((person) => {
      ctx.fillStyle = `rgb(${person.shirt[0]},${person.shirt[1]},${person.shirt[2]})`;
      ctx.beginPath();
      ctx.arc(person.x * s, person.y * s, 3.5, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.save();
    ctx.translate(this.posX * s, this.posY * s);
    ctx.rotate(Math.atan2(this.dirY, this.dirX));
    ctx.fillStyle = "#14202c";
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, 3.5);
    ctx.lineTo(-4, -3.5);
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

function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}
