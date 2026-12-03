// Apex Circuit — canvas renderer. A camera follows the player car with
// the car pointing up; the world is a painted top-down circuit (grass,
// grandstands, trees, water, tyre stacks, kerbs) and the HUD carries
// every countable thing: position, lap, times, nitro, gaps, points.
import { CAR, CIRCUITS, DRIVERS, POINTS, FONT, PALETTE } from './config.js';
import { makeRng, seedFromString } from './random.js';
import { fmtTime, STATE_COUNTDOWN, STATE_RACING, STATE_RESULTS, STATE_TITLE } from './world.js';

const SCALE = 5.0; // px per metre

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.scenery = null;
  }

  // Painted scenery for one circuit, placed once from a seed: trees,
  // grandstands, tyre stacks, sponsor boards, water / hills / city blocks.
  buildScenery(circuit, track) {
    const rng = makeRng(seedFromString(`scenery-${circuit.id}`));
    const pal = circuit.palette;
    const items = [];
    const nearTrack = (x, y, minD) => {
      for (let i = 0; i < track.samples.length; i += 8) {
        const s = track.samples[i];
        if (Math.hypot(s.x - x, s.y - y) < minD) return true;
      }
      return false;
    };
    // Trees: 90 scattered, plus a band of trees hugging the track so no
    // stretch of grass is ever bare.
    for (let i = 0; i < 90; i++) {
      const x = rng.range(-160, 1240);
      const y = rng.range(-360, 940);
      if (!nearTrack(x, y, 14)) items.push({ kind: 'tree', x, y, r: rng.range(5, 10) });
    }
    for (let i = 0; i < track.samples.length; i += 12) {
      if (rng.next() < 0.55) {
        const s = track.samples[i];
        const side = rng.next() < 0.5 ? 1 : -1;
        const off = rng.range(13, 26);
        const nx = -Math.sin(s.heading);
        const ny = Math.cos(s.heading);
        items.push({ kind: 'tree', x: s.x + nx * side * off, y: s.y + ny * side * off, r: rng.range(4, 8) });
      }
      // Gravel traps on the outside of corners: runoff the cars can see.
      const s = track.samples[i];
      if (Math.abs(s.curv) > 0.01) {
        const side = s.curv > 0 ? -1 : 1;
        const nx = -Math.sin(s.heading);
        const ny = Math.cos(s.heading);
        items.push({ kind: 'gravel', x: s.x + nx * side * 13, y: s.y + ny * side * 13, r: rng.range(7, 12) });
      }
    }
    // Grandstands along the start straight.
    for (let k = 0; k < 4; k++) {
      const p = track.at(40 + k * 60);
      const nx = -Math.sin(p.heading);
      const ny = Math.cos(p.heading);
      items.push({ kind: 'stand', x: p.x + nx * 26, y: p.y + ny * 26, w: 46, h: 12, rot: p.heading });
      items.push({ kind: 'stand', x: p.x - nx * 26, y: p.y - ny * 26, w: 46, h: 12, rot: p.heading });
    }
    // Tyre stacks at corner exits.
    for (let i = 0; i < track.samples.length; i += 1) {
      const s = track.samples[i];
      if (Math.abs(s.curv) > 0.012 && rng.next() < 0.06) {
        const nx = -Math.sin(s.heading);
        const ny = Math.cos(s.heading);
        const side = rng.next() < 0.5 ? 1 : -1;
        items.push({ kind: 'tyres', x: s.x + nx * side * 11, y: s.y + ny * side * 11 });
      }
    }
    // Sponsor boards along straights.
    for (let i = 0; i < track.samples.length; i += 26) {
      const s = track.samples[i];
      if (Math.abs(s.curv) < 0.004) {
        const nx = -Math.sin(s.heading);
        const ny = Math.cos(s.heading);
        items.push({ kind: 'board', x: s.x + nx * 12, y: s.y + ny * 12, rot: s.heading, text: ['HELIX', 'ATLAS', 'NORDWIND', 'KAMINARI', 'APEX'][i % 5] });
      }
    }
    // Water / hills / city: big shapes on the empty side of the map.
    if (circuit.id === 'neon-coast') {
      items.push({ kind: 'water', x: 1050, y: 300, w: 420, h: 560 });
      items.push({ kind: 'water', x: -140, y: 700, w: 300, h: 260 });
    }
    if (circuit.id === 'ember-ridge') {
      for (let i = 0; i < 7; i++) items.push({ kind: 'hill', x: rng.range(-120, 1180), y: rng.range(-320, 900), r: rng.range(40, 90) });
    }
    if (circuit.id === 'monsoon-bay') {
      for (let i = 0; i < 10; i++) {
        const x = rng.range(-120, 1080);
        const y = rng.range(-300, 860);
        if (!nearTrack(x, y, 20)) items.push({ kind: 'city', x, y, w: rng.range(30, 70), h: rng.range(30, 70) });
      }
    }
    this.scenery = { items, pal, circuit };
  }

  drawTrack(ctx, track, circuit) {
    const pal = circuit.palette;
    const S = track.samples;
    // Asphalt ribbon.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = pal.track;
    ctx.lineWidth = CAR.trackHalfWidth * 2 + 1.6;
    ctx.beginPath();
    S.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
    ctx.closePath();
    ctx.stroke();
    // White edge lines.
    ctx.strokeStyle = pal.edge;
    ctx.lineWidth = 0.5;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      S.forEach((p, i) => {
        const nx = -Math.sin(p.heading);
        const ny = Math.cos(p.heading);
        const x = p.x + nx * side * CAR.trackHalfWidth;
        const y = p.y + ny * side * CAR.trackHalfWidth;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.stroke();
    }
    // Dashed centre line on the straights.
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 0.45;
    ctx.setLineDash([5, 7]);
    ctx.beginPath();
    let penDown = false;
    S.forEach((p, i) => {
      if (Math.abs(p.curv) < 0.004) {
        if (!penDown) { ctx.moveTo(p.x, p.y); penDown = true; }
        else ctx.lineTo(p.x, p.y);
      } else {
        penDown = false;
      }
    });
    ctx.stroke();
    ctx.setLineDash([]);
    // Kerbs on the corners: red/white dashes on the inside edge.
    for (let i = 0; i < S.length; i += 6) {
      const p = S[i];
      if (Math.abs(p.curv) > 0.008) {
        const side = p.curv > 0 ? 1 : -1;
        const nx = -Math.sin(p.heading);
        const ny = Math.cos(p.heading);
        ctx.fillStyle = (Math.floor(i / 6) % 2 === 0) ? pal.kerbA : pal.kerbB;
        ctx.beginPath();
        ctx.arc(p.x + nx * side * (CAR.trackHalfWidth + 0.8), p.y + ny * side * (CAR.trackHalfWidth + 0.8), 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Start/finish: chequered strip across the track at s = 0.
    const p0 = track.at(0);
    const nx = -Math.sin(p0.heading);
    const ny = Math.cos(p0.heading);
    for (let r = -2; r < 2; r++) {
      for (let c = 0; c < 7; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#f5f5f5';
        const lx = p0.x + nx * (c * 2 - 7) + Math.cos(p0.heading) * r * 2;
        const ly = p0.y + ny * (c * 2 - 7) + Math.sin(p0.heading) * r * 2;
        ctx.fillRect(lx - 1, ly - 1, 2, 2);
      }
    }
    // Oil slicks: dark glossy patches.
    for (const [os, olat] of circuit.oil) {
      const p = track.place(os, olat);
      ctx.fillStyle = 'rgba(10, 10, 14, 0.85)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 4.5, 2.2, p.heading, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(120, 80, 200, 0.5)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 2.2, 1.0, p.heading, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawScenery(ctx, track, circuit) {
    const { items, pal } = this.scenery;
    for (const it of items) {
      if (it.kind === 'tree') {
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath(); ctx.arc(it.x + 1.5, it.y + 2, it.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = pal.grass2;
        ctx.beginPath(); ctx.arc(it.x, it.y, it.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.beginPath(); ctx.arc(it.x - it.r * 0.3, it.y - it.r * 0.3, it.r * 0.45, 0, Math.PI * 2); ctx.fill();
      } else if (it.kind === 'gravel') {
        ctx.fillStyle = pal.sand;
        ctx.beginPath(); ctx.ellipse(it.x, it.y, it.r, it.r * 0.6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,0.15)';
        ctx.beginPath(); ctx.ellipse(it.x + 2, it.y + 1, it.r * 0.6, it.r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
      } else if (it.kind === 'stand') {
        ctx.save();
        ctx.translate(it.x, it.y);
        ctx.rotate(it.rot);
        ctx.fillStyle = '#5a6274';
        ctx.fillRect(-it.w / 2, -it.h / 2, it.w, it.h);
        ctx.fillStyle = '#7c86a0';
        for (let r = 0; r < 3; r++) ctx.fillRect(-it.w / 2 + 2, -it.h / 2 + 2 + r * 4, it.w - 4, 2);
        ctx.restore();
      } else if (it.kind === 'tyres') {
        ctx.fillStyle = '#14161c';
        ctx.beginPath(); ctx.arc(it.x, it.y, 2.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#2c2f38';
        ctx.beginPath(); ctx.arc(it.x, it.y, 1.4, 0, Math.PI * 2); ctx.fill();
      } else if (it.kind === 'board') {
        ctx.save();
        ctx.translate(it.x, it.y);
        ctx.rotate(it.rot);
        ctx.fillStyle = '#e8ecf2';
        ctx.fillRect(-9, -2.4, 18, 4.8);
        ctx.fillStyle = '#c22a1e';
        ctx.font = 'bold 3.4px ' + FONT;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(it.text, 0, 0.3);
        ctx.restore();
      } else if (it.kind === 'water') {
        ctx.fillStyle = pal.water;
        ctx.fillRect(it.x, it.y, it.w, it.h);
        ctx.strokeStyle = 'rgba(255,255,255,0.25)';
        ctx.lineWidth = 1;
        for (let k = 0; k < 5; k++) {
          ctx.beginPath();
          ctx.moveTo(it.x + 20, it.y + 40 + k * 90);
          ctx.lineTo(it.x + it.w - 20, it.y + 40 + k * 90);
          ctx.stroke();
        }
      } else if (it.kind === 'hill') {
        ctx.fillStyle = 'rgba(60, 40, 20, 0.55)';
        ctx.beginPath(); ctx.arc(it.x, it.y, it.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(120, 80, 40, 0.4)';
        ctx.beginPath(); ctx.arc(it.x - it.r * 0.25, it.y - it.r * 0.25, it.r * 0.5, 0, Math.PI * 2); ctx.fill();
      } else if (it.kind === 'city') {
        ctx.fillStyle = '#232833';
        ctx.fillRect(it.x, it.y, it.w, it.h);
        ctx.fillStyle = 'rgba(255, 210, 90, 0.5)';
        for (let wx = it.x + 4; wx < it.x + it.w - 4; wx += 8) {
          for (let wy = it.y + 4; wy < it.y + it.h - 4; wy += 8) {
            if ((wx + wy) % 16 === 0) ctx.fillRect(wx, wy, 3, 3);
          }
        }
      }
    }
  }

  drawCar(ctx, car, track, isPlayer, time) {
    const p = track.place(car.s, car.lat);
    const spin = car.spin > 0 ? Math.sin(time * 14) * 0.9 : 0;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.heading + spin);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    rr(ctx, -CAR.length / 2 + 0.4, -CAR.width / 2 + 0.6, CAR.length, CAR.width, 0.8);
    ctx.fill();
    // Nitro flame.
    if (car.nitroTime > 0) {
      ctx.fillStyle = '#ffb03a';
      ctx.beginPath();
      ctx.moveTo(-CAR.length / 2, -0.9);
      ctx.lineTo(-CAR.length / 2 - 3.4, 0);
      ctx.lineTo(-CAR.length / 2, 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#4fc3f7';
      ctx.beginPath();
      ctx.moveTo(-CAR.length / 2, -0.5);
      ctx.lineTo(-CAR.length / 2 - 2.2, 0);
      ctx.lineTo(-CAR.length / 2, 0.5);
      ctx.closePath();
      ctx.fill();
    }
    // Body.
    ctx.fillStyle = car.driver.color;
    rr(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 0.7);
    ctx.fill();
    if (isPlayer) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 0.35;
      rr(ctx, -CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 0.7);
      ctx.stroke();
    }
    // Cockpit + nose stripe.
    ctx.fillStyle = 'rgba(10, 14, 20, 0.85)';
    rr(ctx, -0.7, -0.7, 1.5, 1.4, 0.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(0.9, -0.5, 1.1, 1.0);
    // Number.
    ctx.fillStyle = '#0c0e12';
    ctx.font = 'bold 1.7px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.driver.no), -1.5, 0);
    ctx.restore();
    // Name tag above nearby cars and the player.
    if (isPlayer || car.position <= 3) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.heading);
      ctx.font = 'bold 2.6px ' + FONT;
      ctx.textAlign = 'center';
      ctx.fillStyle = isPlayer ? '#ffb03a' : '#fff';
      ctx.fillText(`P${car.position} ${car.driver.short}`, 0, -4.6);
      ctx.restore();
    }
  }

  drawWorld(ctx, race) {
    const track = race.track;
    const circuit = race.circuit;
    const pal = circuit.palette;
    const player = race.player;
    const pp = track.place(player.s, player.lat);
    const pHeading = track.at(player.s).heading;
    // Sky/grass background: fill the whole canvas in world space.
    ctx.save();
    ctx.fillStyle = pal.grass;
    ctx.fillRect(0, 0, 1280, 720);
    ctx.translate(640, 400);
    ctx.scale(SCALE, SCALE);
    ctx.rotate(-Math.PI / 2 - pHeading);
    ctx.translate(-pp.x, -pp.y);
    // Grass mottle: deterministic speckles.
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    const rng = makeRng(7);
    for (let i = 0; i < 260; i++) {
      const x = pp.x + (rng.next() - 0.5) * 500;
      const y = pp.y + (rng.next() - 0.5) * 300;
      ctx.fillRect(x, y, 6, 3);
    }
    this.drawScenery(ctx, track, circuit);
    this.drawTrack(ctx, track, circuit);
    // Cars, backmarkers first so the leaders paint on top.
    const order = [...race.cars].sort((a, b) => a.totalDist - b.totalDist);
    for (const car of order) this.drawCar(ctx, car, track, car.driver.player, race.time);
    ctx.restore();
    // Night: darken, then a pool of light around the player.
    if (circuit.id === 'monsoon-bay') {
      ctx.save();
      const g = ctx.createRadialGradient(640, 400, 60, 640, 400, 520);
      g.addColorStop(0, 'rgba(4, 8, 18, 0.05)');
      g.addColorStop(1, 'rgba(4, 8, 18, 0.62)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 1280, 720);
      ctx.restore();
      // Rain streaks (deterministic from the clock).
      ctx.save();
      ctx.strokeStyle = 'rgba(190, 215, 255, 0.45)';
      ctx.lineWidth = 1.2;
      const rainRng = makeRng(Math.floor(race.time * 12) + 99);
      for (let i = 0; i < 180; i++) {
        const x = rainRng.next() * 1280;
        const y = rainRng.next() * 720;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 9, y + 16);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // ---- HUD ----------------------------------------------------------------
  panel(ctx, x, y, w, h) {
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    rr(ctx, x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
  }

  text(ctx, s, x, y, size, color, weight, align) {
    ctx.font = `${weight || 600} ${size}px ${FONT}`;
    ctx.fillStyle = color || PALETTE.text;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(s, x, y);
  }

  drawMinimap(ctx, race, x, y, w, h) {
    const S = race.track.samples;
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const p of S) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const sc = Math.min((w - 16) / (maxX - minX), (h - 16) / (maxY - minY));
    const ox = x + 8 + (w - 16 - (maxX - minX) * sc) / 2 - minX * sc;
    const oy = y + 8 + (h - 16 - (maxY - minY) * sc) / 2 - minY * sc;
    ctx.strokeStyle = '#8b93a3';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    S.forEach((p, i) => { const px = ox + p.x * sc, py = oy + p.y * sc; if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); });
    ctx.closePath();
    ctx.stroke();
    for (const car of race.cars) {
      const p = race.track.place(car.s, car.lat);
      ctx.fillStyle = car.driver.player ? '#ffb03a' : car.driver.color;
      ctx.beginPath();
      ctx.arc(ox + p.x * sc, oy + p.y * sc, car.driver.player ? 4.5 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawHUD(ctx, race) {
    const player = race.player;
    const circuit = race.circuit;
    // Top-left: circuit + weather + lap.
    this.panel(ctx, 16, 14, 330, 92);
    this.text(ctx, circuit.name, 30, 44, 22, PALETTE.text, 800);
    this.text(ctx, `${circuit.place} · ${circuit.laps} LAPS · ${circuit.lengthKm.toFixed(2)} KM · ${circuit.corners} CORNERS`, 30, 66, 11.5, PALETTE.textDim, 600);
    this.text(ctx, `LAP ${Math.min(player.lap, circuit.laps)}/${circuit.laps}   ·   RACE ${fmtTime(race.time)}   ·   REC ${circuit.record.time.toFixed(3)}`, 30, 88, 11.5, PALETTE.gold, 700);
    // Top-centre: position.
    this.panel(ctx, 500, 14, 280, 92);
    this.text(ctx, `P${player.position}`, 640, 76, 52, player.position <= 3 ? PALETTE.gold : PALETTE.text, 800, 'center');
    this.text(ctx, 'OF 8  ·  REYES #7  ·  HELIX HW-9', 640, 96, 11, PALETTE.textDim, 600, 'center');
    // Top-right: speed + nitro.
    this.panel(ctx, 934, 14, 330, 92);
    const kmh = Math.round(player.speed * 3.6);
    this.text(ctx, `${kmh}`, 1099, 76, 52, PALETTE.text, 800, 'center');
    this.text(ctx, 'KM/H', 1168, 76, 13, PALETTE.textDim, 700);
    let nx = 950;
    for (let i = 0; i < CAR.nitroPerRace; i++) {
      ctx.fillStyle = i < player.nitro ? PALETTE.nitro : 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.moveTo(nx + 7, 88); ctx.lineTo(nx + 2, 100); ctx.lineTo(nx + 6, 100); ctx.lineTo(nx + 3, 110); ctx.lineTo(nx + 12, 97); ctx.lineTo(nx + 8, 97); ctx.lineTo(nx + 11, 88);
      ctx.closePath(); ctx.fill();
      nx += 18;
    }
    this.text(ctx, `NITRO ×${player.nitro}  ·  SPACE TO BOOST`, 1010, 104, 11, PALETTE.nitro, 700);
    // Left: live standings.
    this.panel(ctx, 16, 122, 250, 252);
    this.text(ctx, 'LIVE STANDINGS', 30, 146, 13, PALETTE.gold, 800);
    const order = race.positions();
    order.forEach((c, i) => {
      const y = 168 + i * 24;
      const isP = c.driver.player;
      ctx.fillStyle = isP ? 'rgba(255, 176, 58, 0.18)' : 'transparent';
      if (isP) ctx.fillRect(22, y - 15, 238, 22);
      this.text(ctx, `P${i + 1}`, 30, y, 13, isP ? PALETTE.player : PALETTE.textDim, 800);
      ctx.fillStyle = c.driver.color;
      ctx.fillRect(62, y - 11, 10, 10);
      this.text(ctx, c.driver.short, 80, y, 13, isP ? PALETTE.player : PALETTE.text, isP ? 800 : 600);
      const gap = i === 0 ? 'LEADER' : `+${c.gap.toFixed(1)}s`;
      this.text(ctx, gap, 252, y, 12, PALETTE.textDim, 600, 'right');
    });
    // Right: lap times.
    this.panel(ctx, 1014, 122, 250, 252);
    this.text(ctx, 'REYES — LAP TIMES', 1028, 146, 13, PALETTE.gold, 800);
    player.lapTimes.forEach((t, i) => {
      const y = 168 + i * 24;
      this.text(ctx, `LAP ${i + 1}`, 1028, y, 13, PALETTE.textDim, 600);
      const best = player.bestLap === t;
      this.text(ctx, fmtTime(t) + (best ? '  ★ BEST' : ''), 1250, y, 13, best ? PALETTE.gold : PALETTE.text, best ? 800 : 600, 'right');
    });
    this.text(ctx, `BEST ${fmtTime(player.bestLap)}`, 1028, 168 + 3 * 24 + 6, 13, PALETTE.text, 700);
    this.text(ctx, `LAST ${fmtTime(player.lastLap)}`, 1028, 168 + 3 * 24 + 28, 13, PALETTE.textDim, 600);
    this.text(ctx, `FASTEST LAP: ${race.fastestLap ? `${race.fastestLap.driver.short} ${fmtTime(race.fastestLap.time)}` : '—'}`, 1028, 168 + 3 * 24 + 50, 12, PALETTE.gold, 700);
    // Bottom-left: messages ticker.
    this.panel(ctx, 16, 640, 560, 64);
    race.messages.slice(-3).forEach((m, i) => {
      this.text(ctx, m.text, 30, 662 + i * 18, 12.5, i === race.messages.slice(-3).length - 1 ? PALETTE.text : PALETTE.textDim, 600);
    });
    // Bottom-right: minimap.
    this.panel(ctx, 1014, 560, 250, 144);
    this.text(ctx, `${circuit.name} — MAP`, 1028, 580, 11, PALETTE.textDim, 700);
    this.drawMinimap(ctx, race, 1014, 584, 250, 116);
    // Countdown lights.
    if (race.state === STATE_COUNTDOWN) {
      const lit = race.countdown > 2.2 ? 1 : race.countdown > 1.2 ? 2 : 3;
      ctx.fillStyle = 'rgba(5, 8, 14, 0.32)';
      ctx.fillRect(0, 0, 1280, 720);
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i < lit ? '#ff2e1f' : '#3a2020';
        ctx.beginPath();
        ctx.arc(560 + i * 80, 300, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.4)';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      this.text(ctx, 'LIGHTS OUT IN ' + Math.ceil(race.countdown), 640, 400, 26, PALETTE.text, 800, 'center');
      this.text(ctx, `${race.circuit.name} · GRID P${player.position} · 8 CARS · 3 LAPS`, 640, 436, 15, PALETTE.textDim, 600, 'center');
    }
  }

  // ---- Title ---------------------------------------------------------------
  drawTitle(ctx, race, champPoints) {
    // Painted backdrop: the circuit from above, fitted to the screen.
    const track = race.track;
    const circuit = race.circuit;
    const pal = circuit.palette;
    ctx.fillStyle = pal.grass;
    ctx.fillRect(0, 0, 1280, 720);
    const S = track.samples;
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (const p of S) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
    const sc = Math.min(760 / (maxX - minX), 560 / (maxY - minY));
    ctx.save();
    ctx.translate(260 + (760 - (maxX - minX) * sc) / 2 - minX * sc, 130 + (560 - (maxY - minY) * sc) / 2 - minY * sc);
    ctx.scale(sc, sc);
    this.drawTrack(ctx, track, circuit);
    for (const car of race.cars) this.drawCar(ctx, car, track, car.driver.player, 0);
    ctx.restore();
    ctx.fillStyle = 'rgba(5, 8, 14, 0.45)';
    ctx.fillRect(0, 0, 1280, 720);
    // Headline.
    this.text(ctx, 'APEX CIRCUIT', 640, 92, 64, PALETTE.text, 800, 'center');
    this.text(ctx, 'GRAND PRIX OF THE NEON COAST  ·  8 DRIVERS  ·  3 CIRCUITS  ·  3 LAPS EACH', 640, 126, 16, PALETTE.gold, 700, 'center');
    // Circuit cards.
    CIRCUITS.forEach((c, i) => {
      const x = 60 + i * 400;
      const active = i === race.circuitIndex;
      ctx.fillStyle = active ? 'rgba(255, 176, 58, 0.16)' : PALETTE.panel;
      ctx.strokeStyle = active ? PALETTE.player : PALETTE.panelEdge;
      ctx.lineWidth = active ? 2 : 1;
      rr(ctx, x, 160, 380, 150, 10);
      ctx.fill();
      ctx.stroke();
      this.text(ctx, `ROUND ${i + 1}  ${active ? '· NEXT' : ''}`, x + 20, 188, 12, active ? PALETTE.player : PALETTE.textDim, 800);
      this.text(ctx, c.name, x + 20, 220, 24, PALETTE.text, 800);
      this.text(ctx, c.place, x + 20, 244, 13, PALETTE.textDim, 600);
      this.text(ctx, `${c.lengthKm.toFixed(2)} KM · ${c.corners} CORNERS · ${c.laps} LAPS`, x + 20, 268, 13, PALETTE.text, 600);
      this.text(ctx, `RECORD ${c.record.driver} ${c.record.time.toFixed(3)}`, x + 20, 292, 13, PALETTE.gold, 700);
    });
    // Grid + standings.
    this.panel(ctx, 60, 330, 600, 250);
    this.text(ctx, 'THE GRID — ROUND 1', 80, 358, 14, PALETTE.gold, 800);
    DRIVERS.forEach((d, i) => {
      const y = 382 + i * 24;
      ctx.fillStyle = d.color;
      ctx.fillRect(80, y - 11, 10, 10);
      this.text(ctx, `#${d.no}`, 100, y, 13, PALETTE.textDim, 700);
      this.text(ctx, d.name, 150, y, 13, d.player ? PALETTE.player : PALETTE.text, d.player ? 800 : 600);
      this.text(ctx, d.team, 330, y, 12, PALETTE.textDim, 600);
      this.text(ctx, d.car, 640, y, 12, PALETTE.textDim, 600, 'right');
    });
    this.panel(ctx, 680, 330, 540, 250);
    this.text(ctx, 'CHAMPIONSHIP — POINTS 25 · 18 · 15 · 12 · 10 · 8 · 6 · 4  (+1 FASTEST LAP)', 700, 358, 12, PALETTE.gold, 800);
    const order = DRIVERS.map((d, i) => ({ d, pts: champPoints[i] ?? 0 })).sort((a, b) => b.pts - a.pts);
    order.forEach((o, i) => {
      const y = 382 + i * 24;
      this.text(ctx, `P${i + 1}`, 700, y, 13, PALETTE.textDim, 800);
      this.text(ctx, o.d.short, 740, y, 13, o.d.player ? PALETTE.player : PALETTE.text, o.d.player ? 800 : 600);
      this.text(ctx, `${o.pts} PTS`, 1190, y, 13, PALETTE.text, 800, 'right');
    });
    this.text(ctx, 'ENTER — START RACE   ·   ↑ THROTTLE   ↓ BRAKE   ← → STEER   ·   SPACE — NITRO (3 CHARGES, +1 PER LAP)', 640, 622, 14, PALETTE.text, 700, 'center');
    this.text(ctx, 'OIL SLICKS SPIN YOU · GRASS IS SLOW · THE RACING LINE IS FAST', 640, 648, 13, PALETTE.textDim, 600, 'center');
  }

  // ---- Results / podium ------------------------------------------------------
  drawResults(ctx, race) {
    const { order, champOrder } = race.results;
    ctx.fillStyle = '#0a0e16';
    ctx.fillRect(0, 0, 1280, 720);
    // Confetti-ish deterministic sparks.
    const rng = makeRng(42);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = ['#ffd34d', '#4fc3f7', '#ff7ad9', '#e8ecf2'][i % 4];
      ctx.fillRect(rng.next() * 1280, rng.next() * 300, 4, 4);
    }
    this.text(ctx, `CHEQUERED FLAG — ${race.circuit.name}`, 640, 66, 34, PALETTE.text, 800, 'center');
    this.text(ctx, `${order[0].driver.name} WINS · ${fmtTime(order[0].finishTime)} · FASTEST LAP ${race.fastestLap.driver.short} ${fmtTime(race.fastestLap.time)}`, 640, 98, 15, PALETTE.gold, 700, 'center');
    // Podium: three blocks, one baseline for every finish time.
    const podium = [order[1], order[0], order[2]];
    const heights = [130, 180, 110];
    podium.forEach((c, i) => {
      const x = 150 + i * 260;
      const y = 330 - heights[i];
      ctx.fillStyle = c.driver.color;
      rr(ctx, x, y, 220, heights[i], 6);
      ctx.fill();
      this.text(ctx, `${['2ND', '1ST', '3RD'][i]}`, x + 110, y + 32, 20, '#0c0e12', 800, 'center');
      this.text(ctx, c.driver.name, x + 110, y + 58, 17, '#0c0e12', 800, 'center');
      this.text(ctx, `#${c.driver.no} · ${c.driver.team}`, x + 110, y + 80, 12, 'rgba(12,14,18,0.75)', 700, 'center');
      this.text(ctx, fmtTime(c.finishTime), x + 110, 318, 13, '#0c0e12', 700, 'center');
    });
    // Full results table.
    this.panel(ctx, 60, 360, 760, 330);
    this.text(ctx, 'FULL RESULTS — ALL 8 CARS', 80, 388, 14, PALETTE.gold, 800);
    this.text(ctx, 'POS', 80, 412, 11, PALETTE.textDim, 700);
    this.text(ctx, 'DRIVER', 140, 412, 11, PALETTE.textDim, 700);
    this.text(ctx, 'BEST LAP', 480, 412, 11, PALETTE.textDim, 700);
    this.text(ctx, 'TOTAL', 580, 412, 11, PALETTE.textDim, 700);
    this.text(ctx, 'GAP', 680, 412, 11, PALETTE.textDim, 700);
    this.text(ctx, 'PTS', 770, 412, 11, PALETTE.textDim, 700, 'right');
    order.forEach((c, i) => {
      const y = 436 + i * 28;
      const isP = c.driver.player;
      if (isP) { ctx.fillStyle = 'rgba(255, 176, 58, 0.16)'; ctx.fillRect(66, y - 16, 748, 26); }
      this.text(ctx, `P${i + 1}`, 80, y, 14, isP ? PALETTE.player : PALETTE.text, 800);
      ctx.fillStyle = c.driver.color;
      ctx.fillRect(118, y - 11, 10, 10);
      this.text(ctx, `${c.driver.name}  #${c.driver.no}`, 140, y, 14, isP ? PALETTE.player : PALETTE.text, isP ? 800 : 600);
      this.text(ctx, fmtTime(c.bestLap), 480, y, 14, PALETTE.text, 600);
      this.text(ctx, fmtTime(c.finishTime), 580, y, 14, PALETTE.text, 600);
      this.text(ctx, i === 0 ? 'WINNER' : `+${(c.finishTime - order[0].finishTime).toFixed(3)}`, 680, y, 13, PALETTE.textDim, 600);
      this.text(ctx, `+${c.pointsEarned}`, 770, y, 14, PALETTE.gold, 800, 'right');
    });
    // Championship standings.
    this.panel(ctx, 840, 360, 380, 330);
    this.text(ctx, 'CHAMPIONSHIP STANDINGS', 860, 388, 14, PALETTE.gold, 800);
    champOrder.forEach((o, i) => {
      const y = 416 + i * 28;
      const d = DRIVERS[o.i];
      this.text(ctx, `P${i + 1}`, 860, y, 14, PALETTE.textDim, 800);
      ctx.fillStyle = d.color;
      ctx.fillRect(898, y - 11, 10, 10);
      this.text(ctx, d.short, 916, y, 14, d.player ? PALETTE.player : PALETTE.text, d.player ? 800 : 600);
      this.text(ctx, `${o.pts} PTS`, 1190, y, 14, PALETTE.text, 800, 'right');
    });
    const next = race.champion
      ? `CHAMPION: ${race.champion.name} — ${race.champion.team}`
      : `NEXT: ${CIRCUITS[race.circuitIndex + 1].name} — PRESS ENTER`;
    this.text(ctx, next, 640, 706, 14, PALETTE.gold, 800, 'center');
    this.text(ctx, 'R — RACE AGAIN', 640, 706, 0, PALETTE.text, 600, 'center');
  }

  render(race, screen, champPoints) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, 1280, 720);
    if (screen === STATE_TITLE) {
      this.drawTitle(ctx, race, champPoints);
    } else if (screen === STATE_RESULTS) {
      this.drawResults(ctx, race);
    } else {
      this.drawWorld(ctx, race);
      this.drawHUD(ctx, race);
    }
  }
}
