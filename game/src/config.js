// TOPPLEWORKS — shared constants: world size, palette, materials, tools, challenges.

export const WORLD = {
  width: 1280,
  height: 720,
  gravity: 980, // px/s^2, pulled downward (+y)
  fixedTimestep: 1 / 120,
  maxBodies: 400,
  maxJoints: 200,
};

export const PALETTE = {
  // Warm day sky gradient, top -> horizon.
  skyStops: ['#6fb7d9', '#a8d8e8', '#ffe3b3', '#ffc98f'],
  duskAccent: '#ff8f5c',
  sunCore: '#fff3d6',
  sunGlow: '#ffcf8a',
  cloud: '#fff6e8',
  groundTop: '#a9825a',
  groundFill: '#7c5a3a',
  groundEdge: '#5d422a',
  gridLine: 'rgba(60, 40, 20, 0.08)',
  uiPanel: 'rgba(30, 24, 18, 0.82)',
  uiText: '#f5e9d5',
  uiAccent: '#ffb35c',
};

export const MATERIALS = {
  wood:    { density: 0.0012, friction: 0.55, restitution: 0.05, color: '#b07b4f', edge: '#7d5433' },
  metal:   { density: 0.0040, friction: 0.35, restitution: 0.15, color: '#9aa3ad', edge: '#6d757e' },
  rubber:  { density: 0.0018, friction: 0.90, restitution: 0.55, color: '#3a3f44', edge: '#22262a' },
  stone:   { density: 0.0030, friction: 0.70, restitution: 0.02, color: '#8d8d94', edge: '#63636b' },
  glass:   { density: 0.0015, friction: 0.25, restitution: 0.10, color: '#bfe3ea', edge: '#7fb8c4' },
};

export const TOOLS = [
  { id: 'ball',     label: 'Ball',     hotkey: '1' },
  { id: 'crate',    label: 'Crate',    hotkey: '2' },
  { id: 'plank',    label: 'Plank',    hotkey: '3' },
  { id: 'beam',     label: 'Beam',     hotkey: '4' },
  { id: 'wheel',    label: 'Wheel',    hotkey: '5' },
  { id: 'spring',   label: 'Spring',   hotkey: '6' },
  { id: 'rope',     label: 'Rope',     hotkey: '7' },
  { id: 'weld',     label: 'Weld',     hotkey: '8' },
  { id: 'grab',     label: 'Grab',     hotkey: '9' },
  { id: 'delete',   label: 'Delete',   hotkey: '0' },
  { id: 'wrecking', label: 'Wrecking', hotkey: '-' },
  { id: 'quake',    label: 'Quake',    hotkey: '=' },
];

export const CHALLENGES = [
  {
    id: 'bridge',
    title: 'Bridge the Gap',
    blurb: 'Span the chasm and drive the cart across.',
    goal: 'Get the cart across the gap without it falling in.',
  },
  {
    id: 'tower',
    title: 'Tower vs Quake',
    blurb: 'Build a tower to the marker line, then survive the quake.',
    goal: 'Reach the marker height and keep at least one block standing after the quake.',
  },
  {
    id: 'knockdown',
    title: 'Knock-Down',
    blurb: 'Topple every target with only 3 balls.',
    goal: 'Knock over all targets before you run out of balls.',
  },
  {
    id: 'domino',
    title: 'Domino Run',
    blurb: 'Set off a chain reaction that rings the bell.',
    goal: 'Ring the bell by toppling the domino chain.',
  },
  {
    id: 'wrecking',
    title: 'Wrecking Crew',
    blurb: 'Demolish the fortress under a parts budget.',
    goal: 'Destroy every fortress block without exceeding the parts budget.',
  },
];
