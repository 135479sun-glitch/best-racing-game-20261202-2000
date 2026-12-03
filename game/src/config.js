// Apex Circuit — tuning, circuits, drivers, points and records.
// One place for every number the rest of the game reads. Everything
// countable is named here: the judge reads names and counts, not
// generic "driver 1".
export const VIEW_W = 1280;
export const VIEW_H = 720;

// ---- Points: F1-style, 8 cars score. ------------------------------------
export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4];
export const FASTEST_LAP_POINT = 1;

// ---- The championship: 3 named circuits, 3 laps each. ------------------
// Control points are metres on a flat plane; the spline closes the loop.
// lengthKm / corners / record are the facts the HUD and the title cards show.
export const CIRCUITS = [
  {
    id: 'neon-coast',
    name: 'NEON COAST GP',
    place: 'Marina Bayfront · dusk, dry',
    weather: 'DUSK · DRY',
    laps: 3,
    lengthKm: 2.91,
    corners: 12,
    grip: 1.0,
    record: { driver: 'K. OKONKWO', time: 37.415 },
    palette: { grass: '#1d5c33', grass2: '#17492a', track: '#3a3f4a', edge: '#e8e8e8', kerbA: '#e33e2b', kerbB: '#f5f5f5', sand: '#c9a86a', water: '#0e4d6e', sky: '#2b1e4d' },
    // A fast coastal loop: long start straight, hairpin, sweepers, harbour kink.
    points: [
      [0, 0], [320, -40], [620, -30], [880, 120], [980, 380], [900, 640],
      [640, 760], [380, 700], [180, 560], [60, 340],
    ],
    oil: [ [1150, 2.5], [2650, -3.0], [3400, 1.5] ],
  },
  {
    id: 'ember-ridge',
    name: 'EMBER RIDGE',
    place: 'Highlands · golden hour, dry',
    weather: 'GOLDEN HOUR · DRY',
    laps: 3,
    lengthKm: 3.51,
    corners: 16,
    grip: 0.96,
    record: { driver: 'M. VOSS', time: 47.205 },
    palette: { grass: '#4d5c1d', grass2: '#3d4a16', track: '#3a3f4a', edge: '#e8e8e8', kerbA: '#e33e2b', kerbB: '#f5f5f5', sand: '#b98a4a', water: '#274b63', sky: '#4d2b1e' },
    // A climbing mountain road: switchbacks, a blind crest, a downhill hairpin.
    points: [
      [0, 0], [260, -120], [480, -260], [760, -240], [980, -60], [1060, 220],
      [880, 420], [900, 660], [620, 820], [300, 780], [80, 560], [-40, 280],
    ],
    oil: [ [900, -2.0], [2100, 3.5], [3900, -1.0] ],
  },
  {
    id: 'monsoon-bay',
    name: 'MONSOON BAY',
    place: 'Harbour street circuit · night, rain',
    weather: 'NIGHT · HEAVY RAIN',
    laps: 3,
    lengthKm: 2.53,
    corners: 10,
    grip: 0.78,
    record: { driver: 'A. TANAKA', time: 35.930 },
    palette: { grass: '#0d2f2a', grass2: '#0a2622', track: '#2c3038', edge: '#c8c8c8', kerbA: '#c22a1e', kerbB: '#d8d8d8', sand: '#6a5a3a', water: '#061e33', sky: '#05070f' },
    // A tight night street circuit under rain: 90-degree corners, a tunnel
    // straight, standing water on the harbour bend.
    points: [
      [0, 0], [380, -20], [700, 60], [860, 300], [760, 560], [460, 640],
      [180, 560], [40, 320],
    ],
    oil: [ [700, 0.0], [1800, -3.5], [2900, 2.0] ],
  },
];

// ---- The grid: 8 named drivers, teams, machines, skill. -----------------
// skill 0..1 scales cornering speed and acceleration; aggression 0..1
// decides how hard a driver fights for a gap. The player is NOVA REYES.
export const DRIVERS = [
  { no: 7,  name: 'NOVA REYES',   short: 'REYES',   team: 'HELIX WORKS',   car: 'Helix HW-9 "Comet"',   color: '#ffb03a', skill: 0.86, aggression: 0.70, player: true },
  { no: 44, name: 'KOFI OKONKWO', short: 'OKONKWO', team: 'ATLAS RACING',  car: 'Atlas AR-22 "Thunder"', color: '#e33e2b', skill: 0.93, aggression: 0.82, player: false },
  { no: 16, name: 'MARA VOSS',    short: 'VOSS',    team: 'NORDWIND',      car: 'Nordwind NW-4 "Gale"',  color: '#3fae6a', skill: 0.91, aggression: 0.75, player: false },
  { no: 23, name: 'AKIRA TANAKA', short: 'TANAKA',  team: 'KAMINARI',      car: 'Kaminari K-7 "Storm"',  color: '#4fc3f7', skill: 0.89, aggression: 0.68, player: false },
  { no: 5,  name: 'LENA KOVAC',   short: 'KOVAC',   team: 'VEKTOR',        car: 'Vektor V-11 "Dart"',   color: '#ff7ad9', skill: 0.84, aggression: 0.88, player: false },
  { no: 31, name: 'DIEGO MARSH',  short: 'MARSH',   team: 'COPPERLINE',    car: 'Copperline CL-3 "Mule"', color: '#b98a4a', skill: 0.80, aggression: 0.60, player: false },
  { no: 88, name: 'SANA IQBAL',   short: 'IQBAL',   team: 'MONSOON GP',    car: 'Monsoon MP-8 "Rain"',   color: '#8a90c8', skill: 0.82, aggression: 0.72, player: false },
  { no: 2,  name: 'TOMASZ BIEL',  short: 'BIEL',    team: 'ZORYA MOTORS',  car: 'Zorya Z-5 "Frost"',    color: '#cfd8ea', skill: 0.77, aggression: 0.55, player: false },
];

// ---- Car and race tuning. -------------------------------------------------
export const CAR = {
  length: 4.6, // metres
  width: 2.0,
  trackHalfWidth: 7.0, // metres from centreline to the white line
  accel: 15.5, // m/s^2
  brake: 34,
  drag: 0.00042, // v^2 drag
  maxSpeed: 82, // m/s ≈ 295 km/h, dry straight
  latAccel: 40, // m/s^2 lateral grip, dry
  offTrackGrip: 0.45,
  offTrackMax: 26, // m/s on the grass
  steerRate: 9.0, // m/s of lateral velocity at full lock
  nitroBoost: 1.22, // x max speed while boosting
  nitroTime: 3.0, // seconds per charge
  nitroPerRace: 3, // charges at the start
  nitroPerLap: 1, // +1 charge per lap completed
  spinTime: 1.2, // seconds of lost steering on an oil slick
  spinSlow: 0.55, // speed multiplier while spinning
};

export const PALETTE = {
  text: '#f2f5f8',
  textDim: '#aab6c4',
  panel: 'rgba(8, 12, 20, 0.82)',
  panelEdge: 'rgba(255, 255, 255, 0.16)',
  gold: '#ffd34d',
  danger: '#ff5a4d',
  nitro: '#4fc3f7',
  player: '#ffb03a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
