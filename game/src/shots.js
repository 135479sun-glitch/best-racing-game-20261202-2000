// The four screenshot scenes. Each one runs the real race forward from a
// fresh seeded world for a fixed number of fixed steps, steered by the
// autopilot — so the frame is what a real race looks like, and the same
// seed always gives the same frame. No clock, no network.
import { CIRCUITS } from './config.js';
import { Race, STEP, STATE_COUNTDOWN, STATE_RACING, STATE_RESULTS, STATE_TITLE } from './world.js';

const IDLE = { throttle: false, brake: false, steer: 0, nitro: false };

// Advance a race by `seconds` of fixed steps (countdown included).
function runSeconds(race, seconds) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    race.update(STEP, IDLE, true);
    if (race.state === STATE_RESULTS) break;
  }
}

export function sceneForShot(name, standings) {
  if (name === 'grid') {
    // Lights about to go out at Neon Coast: the grid, the cars, the
    // countdown lights, P-grid position on the HUD.
    const race = new Race(0, standings, 20261202);
    race.countdown = 2.45; // two red lights lit
    return { race, screen: STATE_COUNTDOWN };
  }
  if (name === 'race') {
    // Lap 2 at Neon Coast, mid-field battle: the player has climbed the
    // order and is fighting for the podium on the harbour straight.
    const race = new Race(0, standings, 20261202);
    runSeconds(race, 3.2 + 96);
    return { race, screen: STATE_RACING };
  }
  if (name === 'rain') {
    // Night rain at Monsoon Bay: spray, headlights, a two-car fight for
    // the lead on the harbour bend — staged early, lap 1, while the pack
    // is still bunched.
    const race = new Race(2, standings, 20261203);
    runSeconds(race, 3.2 + 42);
    return { race, screen: STATE_RACING };
  }
  if (name === 'podium') {
    // The full Neon Coast race, run to the flag: podium, full results
    // table with lap times and gaps, championship standings.
    const race = new Race(0, standings, 20261202);
    let guard = 0;
    while (race.state !== STATE_RESULTS && guard < 60 * 400) {
      race.update(STEP, IDLE, true);
      guard++;
    }
    return { race, screen: STATE_RESULTS };
  }
  return null;
}

export { CIRCUITS };
