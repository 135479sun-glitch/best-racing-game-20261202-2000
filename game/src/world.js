// Apex Circuit — the race itself. Fixed 1/60 s steps, one seeded RNG per
// race, so a staged screenshot renders the same way every time.
// Cars live in track space: s = metres along the centreline, lat = metres
// from it. Positions, laps, lap times, nitro, oil slicks, spins and the
// championship table all live here.
import { CAR, CIRCUITS, DRIVERS, POINTS, FASTEST_LAP_POINT } from './config.js';
import { Track } from './track.js';
import { makeRng, seedFromString } from './random.js';

export const STEP = 1 / 60;
export const STATE_TITLE = 'title';
export const STATE_COUNTDOWN = 'countdown';
export const STATE_RACING = 'racing';
export const STATE_RESULTS = 'results';

function fmtTime(t) {
  if (t == null || !Number.isFinite(t)) return '—';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export class Race {
  constructor(circuitIndex, standings, seed) {
    this.circuitIndex = circuitIndex;
    this.circuit = CIRCUITS[circuitIndex];
    this.track = new Track(this.circuit);
    this.standings = standings; // {driverIndex: points} carried across races
    this.rng = makeRng(seed ?? seedFromString(`apex-${this.circuit.id}`));
    this.state = STATE_COUNTDOWN;
    this.countdown = 3.2; // lights: 3 red, then green
    this.time = 0; // race clock, runs from green light
    this.cars = [];
    this.messages = [];
    this.fastestLap = null; // {driver, time}
    this.finishedCount = 0;
    this.finishTimer = 0; // after the player finishes, grace for the field
    this.over = false;
    this.results = null;
    this.champion = null;
    this.buildGrid();
  }

  buildGrid() {
    // Grid order: championship order (race 1: qualifying order, seeded).
    // Qualifying: skill + a seeded shuffle of pace, so the grid is not
    // just the skill list.
    const order = DRIVERS.map((d, i) => ({ i, q: d.skill + (this.rng.next() - 0.5) * 0.06 }))
      .sort((a, b) => b.q - a.q).map((o) => o.i);
    this.gridOrder = order;
    this.pushMessage(`GRID SET — 8 CARS · ${this.circuit.name} · ${this.circuit.laps} LAPS`);
    order.forEach((di, pos) => {
      const row = Math.floor(pos / 2);
      const side = pos % 2 === 0 ? -3.4 : 3.4;
      this.cars.push({
        driver: DRIVERS[di],
        driverIndex: di,
        s: -10 - row * 9,
        lat: side,
        latVel: 0,
        speed: 0,
        lap: 1,
        lapStart: 0,
        lastLap: null,
        bestLap: null,
        lapTimes: [],
        nitro: CAR.nitroPerRace,
        nitroTime: 0,
        spin: 0,
        spinCooldown: 0,
        offTrack: false,
        finished: false,
        finishTime: null,
        finishRank: 0,
        totalDist: -10 - row * 9,
        gap: 0,
        position: pos + 1,
        prevPosition: pos + 1,
        overtakeNote: 0,
      });
    });
  }

  get player() {
    return this.cars.find((c) => c.driver.player);
  }

  get leader() {
    return [...this.cars].sort((a, b) => this.rankKey(b) - this.rankKey(a))[0];
  }

  rankKey(car) {
    if (car.finished) return 1e9 - car.finishRank;
    return car.totalDist;
  }

  positions() {
    return [...this.cars].sort((a, b) => this.rankKey(b) - this.rankKey(a));
  }

  pushMessage(text) {
    this.messages.push({ text, t: this.time });
    if (this.messages.length > 5) this.messages.shift();
  }

  startRace() {
    this.state = STATE_RACING;
    this.time = 0;
    for (const c of this.cars) { c.lapStart = 0; }
    this.pushMessage(`LIGHTS OUT — ${this.circuit.name}`);
  }

  // ---- Driving ------------------------------------------------------------
  // targetSpeed for a car from the corner ahead; skill scales it.
  cornerSpeed(car, aheadM) {
    const curv = this.track.curvAhead(car.s, aheadM);
    const grip = this.circuit.grip * (car.offTrack ? CAR.offTrackGrip : 1);
    const latMax = CAR.latAccel * grip * (0.86 + car.driver.skill * 0.16);
    const v = curv > 1e-5 ? Math.sqrt(latMax / curv) : CAR.maxSpeed;
    return Math.min(v, CAR.maxSpeed * (0.94 + car.driver.skill * 0.07));
  }

  racingLineLat(car) {
    const ahead = this.track.at(car.s + 35);
    return Math.max(-4.2, Math.min(4.2, ahead.curv * 260));
  }

  // Where this car wants to be laterally: racing line, plus an overtake
  // offset when a slower car is directly ahead.
  targetLat(car) {
    let lat = this.racingLineLat(car);
    for (const other of this.cars) {
      if (other === car) continue;
      const ds = other.totalDist - car.totalDist;
      if (ds > 0 && ds < 14 && Math.abs(other.lat - car.lat) < 3.5 && other.speed < car.speed + 1) {
        lat = other.lat > 0 ? -3.8 : 3.8;
        break;
      }
    }
    return Math.max(-5.6, Math.min(5.6, lat));
  }

  // One AI driver, or the autopilot that stages screenshots.
  autopilot(car, dt) {
    const ahead = this.cornerSpeed(car, 55);
    const throttle = car.speed < ahead ? 1 : 0;
    const brake = car.speed > ahead * 1.06 ? 1 : 0;
    let steer = 0;
    const want = this.targetLat(car);
    const err = want - car.lat;
    steer = Math.max(-1, Math.min(1, err * 0.55));
    // Nitro on a straight when chasing, or on the final lap.
    let nitro = false;
    if (car.nitro > 0 && car.nitroTime <= 0 && this.track.curvAhead(car.s, 90) < 0.0025
      && (car.position > 1 || car.lap === this.circuit.laps)) {
      nitro = this.rng.next() < 0.02 + car.driver.aggression * 0.02;
    }
    return { throttle, brake, steer, nitro };
  }

  stepCar(car, input, dt) {
    if (car.finished) return;
    if (car.spin > 0) {
      car.spin -= dt;
      car.speed *= (1 - (1 - CAR.spinSlow) * dt * 2);
      car.latVel *= 0.94;
    } else {
      // Steering moves the car across the track.
      const steer = input.steer;
      car.latVel += steer * CAR.steerRate * 6 * dt;
      car.latVel *= Math.max(0, 1 - 6 * dt);
      car.lat += car.latVel * dt;
      // Corners push a fast car wide.
      const curv = this.track.at(car.s).curv;
      car.lat -= curv * car.speed * car.speed * 0.028 * dt;
      car.lat = Math.max(-9.5, Math.min(9.5, car.lat));
    }
    // Longitudinal: throttle, brake, drag, nitro.
    const grip = this.circuit.grip * (car.offTrack ? CAR.offTrackGrip : 1);
    let maxV = this.cornerSpeed(car, 8);
    if (car.nitroTime > 0) {
      car.nitroTime -= dt;
      maxV *= CAR.nitroBoost;
    }
    if (input.nitro && car.nitro > 0 && car.nitroTime <= 0 && car.spin <= 0) {
      car.nitro -= 1;
      car.nitroTime = CAR.nitroTime;
      if (car.driver.player) this.pushMessage(`NITRO — ${car.nitro} charge${car.nitro === 1 ? '' : 's'} left`);
    }
    if (input.throttle) car.speed += CAR.accel * grip * dt;
    if (input.brake) car.speed -= CAR.brake * dt;
    car.speed -= CAR.drag * car.speed * car.speed * dt;
    if (car.speed > maxV) car.speed = Math.max(maxV, car.speed - 26 * dt);
    if (car.speed < 0) car.speed = 0;
    if (car.offTrack && car.speed > CAR.offTrackMax) car.speed = Math.max(CAR.offTrackMax, car.speed - 30 * dt);
    // Oil slicks.
    car.spinCooldown = Math.max(0, car.spinCooldown - dt);
    this.spinMsgCooldown = Math.max(0, (this.spinMsgCooldown ?? 0) - dt);
    if (car.spin <= 0 && car.spinCooldown <= 0) {
      for (const [os, olat] of this.circuit.oil) {
        let ds = car.s - os;
        if (ds > this.track.length / 2) ds -= this.track.length;
        if (ds < -this.track.length / 2) ds += this.track.length;
        if (Math.abs(ds) < 3.2 && Math.abs(car.lat - olat) < 1.8) {
          car.spin = CAR.spinTime;
          car.spinCooldown = 6;
          if (this.spinMsgCooldown <= 0) {
            this.pushMessage(`OIL SLICK — ${car.driver.short} spins!`);
            this.spinMsgCooldown = 8;
          }
          break;
        }
      }
    }
    // Advance along the track.
    const prevS = car.s;
    car.s += car.speed * dt;
    car.offTrack = Math.abs(car.lat) > CAR.trackHalfWidth + 0.6;
    if (car.s >= this.track.length) {
      car.s -= this.track.length;
      this.crossLine(car);
    } else if (prevS < 0 && car.s >= 0 && car.lap === 1 && car.lapStart === 0) {
      car.lapStart = this.time; // crossed the line to start lap 1 timing
    }
    car.totalDist = (car.lap - 1) * this.track.length + car.s;
  }

  crossLine(car) {
    const lapTime = this.time - car.lapStart;
    car.lapStart = this.time;
    if (car.lap <= this.circuit.laps) {
      car.lastLap = lapTime;
      car.lapTimes.push(lapTime);
      if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
      if (this.fastestLap === null || lapTime < this.fastestLap.time) {
        this.fastestLap = { driver: car.driver, time: lapTime };
        this.pushMessage(`FASTEST LAP — ${car.driver.short} ${fmtTime(lapTime)}`);
      }
    }
    car.lap += 1;
    if (car.lap <= this.circuit.laps) {
      car.nitro = Math.min(CAR.nitroPerRace, car.nitro + CAR.nitroPerLap);
      if (car.driver.player) this.pushMessage(`LAP ${car.lap}/${this.circuit.laps} — ${fmtTime(lapTime)} · +1 NITRO`);
    }
    if (car.lap > this.circuit.laps && !car.finished) {
      car.finished = true;
      car.finishTime = this.time;
      this.finishedCount += 1;
      car.finishRank = this.finishedCount;
      this.pushMessage(`${car.driver.short} FINISHES P${car.finishRank} — ${fmtTime(this.time)}`);
      if (car.driver.player) this.finishTimer = 25;
    }
  }

  // Gentle contact: cars in the same patch of track push apart.
  resolveContacts() {
    for (let i = 0; i < this.cars.length; i++) {
      for (let j = i + 1; j < this.cars.length; j++) {
        const a = this.cars[i];
        const b = this.cars[j];
        if (a.finished || b.finished) continue;
        const ds = a.totalDist - b.totalDist;
        const dl = a.lat - b.lat;
        if (Math.abs(ds) < 5.2 && Math.abs(dl) < 2.1) {
          const push = dl >= 0 ? 1 : -1;
          a.lat += push * 0.35;
          b.lat -= push * 0.35;
          const slow = a.speed < b.speed ? a : b;
          slow.speed *= 0.995;
        }
      }
    }
  }

  updatePositions() {
    const order = this.positions();
    order.forEach((c, i) => {
      c.prevPosition = c.position;
      c.position = i + 1;
    });
    const p = this.player;
    if (p && p.prevPosition !== p.position && this.state === STATE_RACING) {
      if (p.position < p.prevPosition) this.pushMessage(`OVERTAKE — REYES up to P${p.position}`);
      else if (p.position > p.prevPosition) this.pushMessage(`REYES drops to P${p.position}`);
    }
    // Gaps: seconds behind the car ahead (leader shows the interval).
    for (let i = 0; i < order.length; i++) {
      const c = order[i];
      if (i === 0) c.gap = 0;
      else {
        const ahead = order[i - 1];
        const dist = ahead.totalDist - c.totalDist;
        c.gap = dist / Math.max(12, ahead.speed);
      }
    }
  }

  update(dt, playerInput, autopilotPlayer) {
    if (this.state === STATE_COUNTDOWN) {
      this.countdown -= dt;
      if (this.countdown <= 0) this.startRace();
      return;
    }
    if (this.state !== STATE_RACING) return;
    this.time += dt;
    for (const car of this.cars) {
      const input = car.driver.player && !autopilotPlayer
        ? playerInput
        : this.autopilot(car, dt);
      this.stepCar(car, input, dt);
    }
    this.resolveContacts();
    this.updatePositions();
    if (this.player.finished) {
      this.finishTimer -= dt;
      if (this.finishTimer <= 0 || this.finishedCount === this.cars.length) {
        this.finishRace();
      }
    }
  }

  finishRace() {
    // Fast-forward the field so every car has a finish time.
    let guard = 0;
    while (this.finishedCount < this.cars.length && guard < 60 * 240) {
      this.time += STEP;
      for (const car of this.cars) {
        if (!car.finished) this.stepCar(car, this.autopilot(car, STEP), STEP);
      }
      this.resolveContacts();
      guard++;
    }
    this.updatePositions();
    const order = this.positions();
    order.forEach((c, i) => { c.position = i + 1; });
    // Points, fastest-lap bonus, standings.
    order.forEach((c, i) => {
      let pts = POINTS[i] ?? 0;
      if (this.fastestLap && this.fastestLap.driver === c.driver) pts += FASTEST_LAP_POINT;
      c.pointsEarned = pts;
      this.standings[c.driverIndex] = (this.standings[c.driverIndex] ?? 0) + pts;
    });
    const champOrder = DRIVERS.map((d, i) => ({ i, pts: this.standings[i] ?? 0 }))
      .sort((a, b) => b.pts - a.pts);
    this.champion = this.circuitIndex === CIRCUITS.length - 1 ? DRIVERS[champOrder[0].i] : null;
    this.results = { order, champOrder };
    this.state = STATE_RESULTS;
    this.pushMessage(`CHEQUERED FLAG — ${order[0].driver.short} wins ${this.circuit.name}`);
  }
}

export { fmtTime };
