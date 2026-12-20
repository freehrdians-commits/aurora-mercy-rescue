// Aurora Mercy — mission table, named places and flight constants.
// A ski-plane rescue outfit flies polar-night sorties from an ice strip on a
// frozen fjord: thread the beacon rings, drop supply crates to stranded camps
// by flare light, then bring the aeroplane home onto the ice.

export const GAME_TITLE = 'AURORA MERCY';
export const GAME_SUBTITLE = 'Polar-night rescue flying';

export const WORLD = {
  bound: 5600,          // metres from origin before the fjord walls close in
  runway: { x: 0, z: 3200, heading: 0, length: 920, width: 64 },
  start: { x: 0, z: 3580, heading: 0 },
  hangar: { x: -210, z: 3420 },
  village: { x: 460, z: 3340 },
  lighthouse: { x: -720, z: 1420 },
};

export const PLANE = {
  stallSpeed: 24,       // m/s, clean; flaps lower it
  rotateSpeed: 31,
  maxSpeed: 86,
  gearHeight: 2.2,
  crateCount: 6,
};

// Camps sit on the sea ice or a shore flat; rings hang over the fjord and
// face the natural line of flight so a clean pass threads them.
export const CAMPS = {
  skerry: { id: 'skerry', name: 'Camp Skerry', x: 520, z: 880 },
  kettle: { id: 'kettle', name: 'Kettle Cove', x: -880, z: -720 },
  anvil: { id: 'anvil', name: 'Anvil Shore', x: 1120, z: -2140 },
  lastlight: { id: 'lastlight', name: 'Last Light', x: -520, z: -3320 },
};

export const RINGS = {
  gate1: { id: 'gate1', name: 'Harbour Gate', x: 140, z: 1760, alt: 250, heading: 0, radius: 85 },
  gate2: { id: 'gate2', name: 'Narrows Gate', x: -330, z: 180, alt: 330, heading: 0.25, radius: 78 },
  gate3: { id: 'gate3', name: 'Anvil Gate', x: 620, z: -1320, alt: 400, heading: -0.2, radius: 78 },
  gate4: { id: 'gate4', name: 'Aurora Gate', x: -240, z: -2620, alt: 310, heading: 0.15, radius: 72 },
};

// Objective kinds: ring (fly through), drop (crate lands near camp), land
// (touch down gently on the home strip and roll out).
export const MISSIONS = [
  {
    id: 'first-light',
    name: '1 · First Light Mercy',
    difficulty: 'Calm',
    brief: 'Two camps are short of food and stove fuel. Drop a crate to each, thread the Harbour Gate on the way out, and land back on the ice.',
    objectives: [
      { kind: 'ring', ref: 'gate1' },
      { kind: 'drop', ref: 'skerry' },
      { kind: 'drop', ref: 'kettle' },
      { kind: 'land' },
    ],
    wind: { speed: 2.5, dir: 0.7, gust: 1.2 },
    fuel: 100, timeLimit: 720, snow: 0.15, icingBand: null, aurora: 0.75,
  },
  {
    id: 'beacon-chain',
    name: '2 · Beacon Chain',
    difficulty: 'Crosswind',
    brief: 'The fjord beacons are lit for a missing fishing crew. Thread all four gates in order, drop one crate at Anvil Shore, then come home across the wind.',
    objectives: [
      { kind: 'ring', ref: 'gate1' },
      { kind: 'ring', ref: 'gate2' },
      { kind: 'drop', ref: 'anvil' },
      { kind: 'ring', ref: 'gate3' },
      { kind: 'ring', ref: 'gate4' },
      { kind: 'land' },
    ],
    wind: { speed: 6.5, dir: 1.9, gust: 3.5 },
    fuel: 88, timeLimit: 780, snow: 0.35, icingBand: null, aurora: 1,
  },
  {
    id: 'storm-mercy',
    name: '3 · Storm Mercy',
    difficulty: 'Storm',
    brief: 'A polar storm is closing the fjord. Three camps, gusting wind, icing cloud above 420 m and fuel that will not forgive a scenic route.',
    objectives: [
      { kind: 'drop', ref: 'skerry' },
      { kind: 'drop', ref: 'anvil' },
      { kind: 'drop', ref: 'lastlight' },
      { kind: 'land' },
    ],
    wind: { speed: 10, dir: 2.6, gust: 7 },
    fuel: 72, timeLimit: 660, snow: 1, icingBand: { low: 420, high: 900 }, aurora: 0.45,
  },
  {
    id: 'free-flight',
    name: 'Free Flight',
    difficulty: 'No clock',
    brief: 'No orders, full tanks and the whole aurora. Practise landings, chase the gates, or just watch the fjord go by. Press Esc to end the sortie.',
    objectives: [],
    wind: { speed: 3.5, dir: 1.1, gust: 2 },
    fuel: 100, timeLimit: 0, snow: 0.25, icingBand: null, aurora: 1,
  },
];

export const CONTROLS_TEXT = [
  'W / S or mouse wheel — throttle        Shift / Ctrl — fine throttle',
  'Arrow keys / A D — pitch and roll      Mouse — steer (hold right button)',
  'Q / E — rudder      F — flaps      B — ski brake      Space — drop crate',
  'C — cockpit / chase camera      P — pause      M — mute      R — restart',
];
