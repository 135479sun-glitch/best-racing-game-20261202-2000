// Apex Circuit boot: canvas, the state machine (title / countdown /
// racing / results, across a 3-race championship), the frame loop, and
// the screenshot hook (?shot=grid|race|rain|podium).
// The race itself lives in world.js, the drawing in render.js.
import { VIEW_W, VIEW_H, CIRCUITS } from './config.js';
import { Race, STATE_COUNTDOWN, STATE_RACING, STATE_RESULTS, STATE_TITLE } from './world.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { sceneForShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;

const renderer = new Renderer(canvas);
const input = new Input(canvas);
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot') || '';

// Championship points, carried across the three rounds.
const standings = {};
let circuitIndex = 0;
let race = new Race(0, standings, 20261202);
renderer.buildScenery(race.circuit, race.track);
let screen = STATE_TITLE;

function startRace(index) {
  circuitIndex = index;
  race = new Race(index, standings, 20261202 + index);
  renderer.buildScenery(race.circuit, race.track);
  screen = STATE_COUNTDOWN;
}

function readInput() {
  return {
    throttle: input.up,
    brake: input.down,
    steer: (input.left ? -1 : 0) + (input.right ? 1 : 0),
    nitro: input.dash,
  };
}

// A screenshot scene (?shot=grid|race|rain|podium) stages a frozen state
// of the real race and the loop draws it; a debug handle (?debug=1) lets
// a play-test drive the same world. Neither changes how the game plays.
const shotScene = sceneForShot(shotName, standings);
if (shotScene) {
  race = shotScene.race;
  screen = shotScene.screen;
  renderer.buildScenery(race.circuit, race.track);
}
if (params.has('debug')) {
  window.APEX = { get race() { return race; }, input, get screen() { return screen; } };
}

let last = performance.now();

function handleStateKeys() {
  if (screen === STATE_TITLE) {
    if (input.wasPressed('Enter', 'Space') || input.mouseClicked) {
      startRace(0);
      input.endFrame(0);
    }
  } else if (screen === STATE_RESULTS) {
    if (input.wasPressed('Enter', 'Space') || input.mouseClicked) {
      if (race.champion || circuitIndex >= CIRCUITS.length - 1) {
        // Championship over (or replay): back to the title, points kept.
        screen = STATE_TITLE;
        race = new Race(0, standings, 20261202);
        renderer.buildScenery(race.circuit, race.track);
      } else {
        startRace(circuitIndex + 1);
      }
      input.endFrame(0);
    }
    if (input.wasPressed('KeyR')) {
      startRace(circuitIndex);
      input.endFrame(0);
    }
  }
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  handleStateKeys();
  if (screen === STATE_COUNTDOWN || screen === STATE_RACING) {
    race.update(dt, readInput(), false);
    if (race.state === STATE_RESULTS) screen = STATE_RESULTS;
  }
  renderer.render(race, screen, standings);
  if (shotScene) {
    // Staged scene: paint twice, then signal the screenshot is ready.
    if (!window.__shotReady) {
      if (!window.__shotPaints) window.__shotPaints = 0;
      window.__shotPaints += 1;
      if (window.__shotPaints >= 2) window.__shotReady = true;
    }
  }
  input.endFrame(dt);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
