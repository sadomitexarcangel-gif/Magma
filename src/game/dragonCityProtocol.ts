import crypto from 'node:crypto';
import {
  buildFlashVars,
  type EngineKind,
  type FlashVarsConfig,
  type PlayerDragon,
  type PlayerItem,
  type PlayerState,
  type SwfVersionMeta,
} from './types.ts';

export {
  buildFlashVars,
  type EngineKind,
  type FlashVarsConfig,
  type PlayerDragon,
  type PlayerItem,
  type PlayerState,
  type SwfVersionMeta,
};

export const DRAGON_CITY_SERVER_SECRET = 'RGhXbiy4xEeDnSNX1oBG';
export const DRAGON_CITY_CLIENT_SECRET = 'A8jTJHfoObvbiVM3ibAU';
export const MAX_PLAYER_LEVEL = 999;
export const PLAYER_LEVEL_XP_STEP = 250;

export function buildPlayerLevels(): Array<Record<string, unknown>> {
  return Array.from({ length: MAX_PLAYER_LEVEL }, (_, idx) => ({
    level: idx + 1,
    xp: idx * PLAYER_LEVEL_XP_STEP,
    xp_required: idx * PLAYER_LEVEL_XP_STEP,
    xp_needed: (idx + 1) * PLAYER_LEVEL_XP_STEP,
    name: `Level ${idx + 1}`,
    reward: { g: (idx + 1) * 500, c: idx % 5 === 0 ? 5 : 1 },
    offer_item: { id: 1011, cost: { c: 5 } },
    reward_gold: (idx + 1) * 500,
    reward_cash: idx % 5 === 0 ? 5 : 1,
  }));
}

export interface PacketCommand {
  number?: number;
  cmd?: string;
  command?: string;
  id?: number;
  item_id?: number;
  x?: number;
  y?: number;
  amount?: number;
  args?: unknown[];
}

export interface PacketCommandResponse {
  number: number;
  cmd: string;
  result: unknown;
}

export function parseSwfVersionMeta(filename: string, sizeBytes: number): SwfVersionMeta | null {
  const match = /^Base_sec_(\d+)\.(\d+)\.(\d+)\.swf$/.exec(filename);
  if (!match) {
    return null;
  }
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  const version = `${major}.${minor}.${patch}`;
  return {
    version,
    filename,
    sizeBytes,
    engine: major >= 3 ? 'Stage3D (Starling)' : 'DisplayList (2D)',
    isLatest: version === '5.1.1',
    major,
    minor,
    patch,
  };
}

export function compareVersionsDesc(a: SwfVersionMeta, b: SwfVersionMeta): number {
  if (a.major !== b.major) return b.major - a.major;
  if (a.minor !== b.minor) return b.minor - a.minor;
  return b.patch - a.patch;
}

export function signDragonCityResponse(
  payload: unknown,
  secret: string = DRAGON_CITY_SERVER_SECRET,
): string {
  const json = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const hmac = crypto.createHmac('sha256', secret).update(json, 'utf8').digest('hex');
  return `${hmac};${json}`;
}

export function verifyDragonCitySignature(
  signedPayload: string,
  secret: string = DRAGON_CITY_SERVER_SECRET,
): { valid: boolean; hash: string; json: string } {
  const sepIdx = signedPayload.indexOf(';');
  if (sepIdx <= 0) {
    return { valid: false, hash: '', json: signedPayload };
  }
  const hash = signedPayload.slice(0, sepIdx);
  const json = signedPayload.slice(sepIdx + 1);
  const expected = crypto.createHmac('sha256', secret).update(json, 'utf8').digest('hex');
  return {
    valid: hash === expected,
    hash,
    json,
  };
}

// 9-tier classic Dragon City food farm tables (index 0..8)
export const FOOD_COLLECT_VALUES = [50, 150, 300, 1500, 7500, 15000, 30000, 75000, 150000];
export const FOOD_COLLECT_XP = [25, 100, 250, 1000, 5000, 12500, 25000, 60000, 150000];
export const FOOD_COLLECT_MINUTES = [0.5, 5, 30, 60, 180, 360, 540, 720, 1440];
export const FOOD_COLLECT_PRICES = [50, 250, 500, 1000, 5000, 20000, 50000, 100000, 250000];

// Progressive square-by-square expansion costs (all entries non-zero; neighbors=0 for offline purchase)
export const EXPANSION_PRICES: Array<{ coins: number; cash: number; neighbors: number }> = [
  { coins: 1000, cash: 5, neighbors: 0 },
  { coins: 1500, cash: 6, neighbors: 0 },
  { coins: 2000, cash: 8, neighbors: 0 },
  { coins: 2500, cash: 10, neighbors: 0 },
  { coins: 3500, cash: 12, neighbors: 0 },
  { coins: 4500, cash: 14, neighbors: 0 },
  { coins: 6000, cash: 16, neighbors: 0 },
  { coins: 7500, cash: 18, neighbors: 0 },
  { coins: 10000, cash: 20, neighbors: 0 },
  { coins: 12500, cash: 22, neighbors: 0 },
  { coins: 15000, cash: 25, neighbors: 0 },
  { coins: 20000, cash: 28, neighbors: 0 },
  { coins: 25000, cash: 30, neighbors: 0 },
  { coins: 30000, cash: 35, neighbors: 0 },
  { coins: 40000, cash: 40, neighbors: 0 },
  { coins: 50000, cash: 45, neighbors: 0 },
  ...Array.from({ length: 16 }, (_, idx) => ({
    coins: 60000 + idx * 15000,
    cash: 50 + idx * 5,
    neighbors: 0,
  })),
];

// Authentic progressive food cost per dragon level (levels 1..40)
export const DRAGON_FEED_COSTS: Array<{ level: number; food: number }> = [
  5, 10, 20, 40, 80, 140, 220, 320, 450, 620,
  850, 1150, 1500, 1950, 2500, 3200, 4000, 5000, 6200, 7600,
  9200, 11000, 13000, 15500, 18500, 22000, 26000, 30500, 35500, 41000,
  47500, 55000, 63500, 73000, 84000, 96000, 110000, 126000, 144000, 165000,
].map((food, idx) => ({ level: idx + 1, food }));

// 10x10 expansion block layout (Base_sec_5.1.1.swf uses 8p.6$a = 10 tiles per expansion block).
// Starter Island terrain (`tiled_islands_a_01`) spans ~26x28 isometric tiles, centered cleanly
// over a 3x3 grid gx in [3..5], gy in [3..5] (world tiles 30..59 x 30..59) with position_canvas [22, -18].
// Owned starter 2x2 safe zone: expansions [1, 2, 4, 5] => world tiles 30..49 x 30..49;
// locked plots [3, 6, 7, 8, 9] sit cleanly inside the island grass perimeter.
export const EXPANSION_BLOCKS: Array<{ id: number; x: number; y: number; islandID: number }> = [
  // Island 1 (Starter Island: 3x3 grid of 10x10 blocks inside terrain bounds)
  { id: 1, x: 3, y: 3, islandID: 0 },
  { id: 2, x: 4, y: 3, islandID: 0 },
  { id: 3, x: 5, y: 3, islandID: 0 },
  { id: 4, x: 3, y: 4, islandID: 0 },
  { id: 5, x: 4, y: 4, islandID: 0 },
  { id: 6, x: 5, y: 4, islandID: 0 },
  { id: 7, x: 3, y: 5, islandID: 0 },
  { id: 8, x: 4, y: 5, islandID: 0 },
  { id: 9, x: 5, y: 5, islandID: 0 },
  // Island 2 (Lava Island: 4x4 grid)
  { id: 10, x: 7, y: 2, islandID: 1 },
  { id: 11, x: 8, y: 2, islandID: 1 },
  { id: 12, x: 9, y: 2, islandID: 1 },
  { id: 13, x: 10, y: 2, islandID: 1 },
  { id: 14, x: 7, y: 3, islandID: 1 },
  { id: 15, x: 8, y: 3, islandID: 1 },
  { id: 16, x: 9, y: 3, islandID: 1 },
  { id: 17, x: 10, y: 3, islandID: 1 },
  { id: 18, x: 7, y: 4, islandID: 1 },
  { id: 19, x: 8, y: 4, islandID: 1 },
  { id: 20, x: 9, y: 4, islandID: 1 },
  { id: 21, x: 10, y: 4, islandID: 1 },
  { id: 22, x: 7, y: 5, islandID: 1 },
  { id: 23, x: 8, y: 5, islandID: 1 },
  { id: 24, x: 9, y: 5, islandID: 1 },
  { id: 25, x: 10, y: 5, islandID: 1 },
];

export const ALL_EXPANSION_IDS: number[] = EXPANSION_BLOCKS.map((b) => b.id);

// Starter island items: placed strictly inside owned 2x2 safe zone [30..49] x [30..49]
// with zero bounding-box collisions and clear of (gx*10+9, gy*10+9) expansion markers.
export const STARTER_ITEMS: PlayerItem[] = [
  // Hatchery / Incubator (4x4): anchor (46, 35) -> [43..46] x [32..35]
  { id: 1, item_id: 1, x: 46, y: 35, orientation: 0, level: 1, collected_at: 0, units: [], attrs: {} },
  // Breeding Mountain (4x4): anchor (41, 35) -> [38..41] x [32..35]
  { id: 2, item_id: 19, x: 41, y: 35, orientation: 0, level: 1, collected_at: 0 },
  // Food Farm L1 (3x3): anchor (47, 41) -> [45..47] x [39..41], idle (cp=0) so Grow Food is active
  { id: 3, item_id: 16, x: 47, y: 41, orientation: 0, level: 1, collected_at: 0, attrs: { cp: 0, al: 0 } },
  // Big Food Farm L2 (3x3): anchor (47, 45) -> [45..47] x [43..45], cp=2 ready to harvest
  { id: 4, item_id: 17, x: 47, y: 45, orientation: 0, level: 2, collected_at: 0, attrs: { cp: 2, al: 0 } },
  // Terra Habitat L1 (4x4): anchor (37, 41) -> [34..37] x [38..41] - holds Terra Dragon
  { id: 5, item_id: 26, x: 37, y: 41, orientation: 0, level: 1, collected_at: 0, units: [1011], attrs: { d: [1011] } },
  // Flame Habitat L1 (4x4): anchor (43, 41) -> [40..43] x [38..41] - holds Flame Dragon
  { id: 6, item_id: 28, x: 43, y: 41, orientation: 0, level: 1, collected_at: 0, units: [1020], attrs: { d: [1020] } },
  // Sea Habitat L1 (4x4): anchor (37, 46) -> [34..37] x [43..46] - holds Sea Dragon
  { id: 7, item_id: 30, x: 37, y: 46, orientation: 0, level: 1, collected_at: 0, units: [1033], attrs: { d: [1033] } },
  // Electric Habitat L1 (4x4): anchor (43, 46) -> [40..43] x [43..46] - holds Electric Dragon
  { id: 8, item_id: 34, x: 43, y: 46, orientation: 0, level: 1, collected_at: 0, units: [1031], attrs: { d: [1031] } },
  // Deus Statue (3x3): anchor (36, 35) -> [34..36] x [33..35]
  { id: 9, item_id: 21, x: 36, y: 35, orientation: 0, level: 1, collected_at: 0 },
  // Dragonarium (3x3): anchor (47, 48) -> [45..47] x [46..48]
  { id: 10, item_id: 130, x: 47, y: 48, orientation: 0, level: 1, collected_at: 0 },
  // Royal Fountain deco (2x2): anchor (38, 37) -> [37..38] x [36..37]
  { id: 11, item_id: 805, x: 38, y: 37, orientation: 0, level: 1, collected_at: 0 },
  // Clearable trees, bushes & boulders inside [30..48] x [30..48]
  { id: 12, item_id: 736, x: 32, y: 32, orientation: 0, level: 1, collected_at: 0 },
  { id: 13, item_id: 734, x: 38, y: 42, orientation: 0, level: 1, collected_at: 0 },
  { id: 14, item_id: 735, x: 38, y: 44, orientation: 0, level: 1, collected_at: 0 },
  { id: 15, item_id: 729, x: 48, y: 31, orientation: 0, level: 1, collected_at: 0 },
  { id: 16, item_id: 737, x: 32, y: 36, orientation: 0, level: 1, collected_at: 0 },
  { id: 17, item_id: 789, x: 32, y: 41, orientation: 0, level: 1, collected_at: 0 },
  { id: 18, item_id: 730, x: 32, y: 46, orientation: 0, level: 1, collected_at: 0 },
  { id: 19, item_id: 731, x: 36, y: 48, orientation: 0, level: 1, collected_at: 0 },
  { id: 20, item_id: 734, x: 40, y: 37, orientation: 0, level: 1, collected_at: 0 },
  { id: 21, item_id: 735, x: 44, y: 37, orientation: 0, level: 1, collected_at: 0 },
  { id: 22, item_id: 736, x: 48, y: 37, orientation: 0, level: 1, collected_at: 0 },
  { id: 23, item_id: 790, x: 41, y: 48, orientation: 0, level: 1, collected_at: 0 },
  { id: 24, item_id: 737, x: 43, y: 48, orientation: 0, level: 1, collected_at: 0 },
  { id: 25, item_id: 736, x: 36, y: 31, orientation: 0, level: 1, collected_at: 0 },
  { id: 26, item_id: 729, x: 40, y: 31, orientation: 0, level: 1, collected_at: 0 },
  { id: 27, item_id: 791, x: 44, y: 31, orientation: 0, level: 1, collected_at: 0 },
  { id: 28, item_id: 735, x: 48, y: 42, orientation: 0, level: 1, collected_at: 0 },
  { id: 29, item_id: 730, x: 31, y: 48, orientation: 0, level: 1, collected_at: 0 },
  { id: 30, item_id: 737, x: 33, y: 48, orientation: 0, level: 1, collected_at: 0 },
];

export const STARTER_DRAGONS: PlayerDragon[] = [
  // SWF Base_sec_5.1.1.swf stores xp as total feed count (4 feeds per level):
  // level = 1 + floor(xp / 4). xp=12 => level 4 (Young stage; evolves to Adult at level 7 / xp=24).
  { id: 1, item_id: 1011, level: 4, xp: 12, in_habitat: 5 },
  { id: 2, item_id: 1020, level: 4, xp: 12, in_habitat: 6 },
  { id: 3, item_id: 1033, level: 4, xp: 12, in_habitat: 7 },
  { id: 4, item_id: 1031, level: 4, xp: 12, in_habitat: 8 },
];

export function createInitialPlayerState(pid = '100000000000001'): PlayerState {
  const now = Math.floor(Date.now() / 1000);
  return {
    pid,
    name: 'Dragon Master',
    level: 5,
    xp: 450,
    gold: 25000,
    cash: 150,
    food: 5000,
    pvpLevel: 1,
    // All expansion blocks unlocked by default so islands have no dark TileCover overlays or FOR SALE signs.
    expansions: [...ALL_EXPANSION_IDS],
    items: STARTER_ITEMS.map((item) => ({
      ...item,
      collected_at: now - 300,
      units: item.units ? [...item.units] : undefined,
      attrs: item.attrs ? { ...item.attrs } : undefined,
    })),
    dragons: STARTER_DRAGONS.map((d) => ({ ...d })),
    work: {},
    completedGoals: [],
    gifts: [],
    updatedAt: now,
  };
}

const DRAGON_PRIMARY_ELEMENTS: Record<number, string[]> = {
  1000: ['p'],
  1003: ['p', 'el'],
  1010: ['e', 'el'],
  1011: ['e'],
  1012: ['e', 'f'],
  1013: ['e', 'm'],
  1014: ['f', 'w'],
  1015: ['el', 'f'],
  1016: ['e', 'w'],
  1017: ['w', 'p'],
  1020: ['f'],
  1021: ['el', 'd'],
  1023: ['f', 'i'],
  1024: ['f', 'm'],
  1025: ['w', 'i'],
  1026: ['i'],
  1029: ['el', 'i'],
  1031: ['el'],
  1032: ['el', 'm'],
  1033: ['w'],
  1039: ['m'],
  1040: ['d'],
  1045: ['e', 'f'],
  1046: ['w', 'f'],
  1049: ['f', 'i'],
  1059: ['w', 'el'],
};

const BREEDING_PAIR_OUTCOMES: Record<string, number> = {
  'e+f': 1012, // Flaming Rock
  'f+w': 1014, // Cloud
  'el+f': 1015, // Laser
  'e+w': 1016, // Mud
  'e+el': 1010, // Star
  'el+w': 1059, // Storm
  'e+m': 1013, // Armadillo
  'f+i': 1023, // Cool Fire
  'f+m': 1024, // Medieval
  'd+el': 1021, // Neon
  'el+i': 1029, // Fluorescent
  'el+m': 1032, // Battery
  'p+w': 1017, // Nenufar
  'el+p': 1003, // Gummy
  'i+w': 1025, // Penguin
  'e+e': 1011,
  'f+f': 1020,
  'w+w': 1033,
  'el+el': 1031,
};

export function resolveBreedingOffspring(parent1ItemId: number, parent2ItemId: number): number {
  const e1 = DRAGON_PRIMARY_ELEMENTS[parent1ItemId] ?? ['e'];
  const e2 = DRAGON_PRIMARY_ELEMENTS[parent2ItemId] ?? ['f'];
  for (const a of e1) {
    for (const b of e2) {
      if (a === b) continue;
      const key = [a, b].sort().join('+');
      if (BREEDING_PAIR_OUTCOMES[key]) {
        return BREEDING_PAIR_OUTCOMES[key];
      }
    }
  }
  const sameKey = `${e1[0]}+${e1[0]}`;
  if (e1[0] === e2[0] && BREEDING_PAIR_OUTCOMES[sameKey]) {
    return BREEDING_PAIR_OUTCOMES[sameKey];
  }
  return 1012;
}

export function applyPacketCommandsWithResults(
  state: PlayerState,
  commands: PacketCommand[],
  nowSec = Math.floor(Date.now() / 1000),
): { state: PlayerState; responses: PacketCommandResponse[] } {
  const next: PlayerState = {
    ...state,
    expansions: [...state.expansions],
    items: state.items.map((item) => ({
      ...item,
      units: item.units ? [...item.units] : undefined,
      attrs: item.attrs ? { ...item.attrs } : undefined,
    })),
    dragons: state.dragons ? state.dragons.map((d) => ({ ...d })) : STARTER_DRAGONS.map((d) => ({ ...d })),
    work: state.work ? { ...state.work } : {},
    completedGoals: state.completedGoals ? [...state.completedGoals] : [],
    gifts: [...state.gifts],
    updatedAt: nowSec,
  };
  const responses: PacketCommandResponse[] = [];

  const UPGRADE_MAP: Record<number, number> = {
    1: 55, // Hatchery 1 -> 2
    55: 56, // Hatchery 2 -> 3
    56: 57, // Hatchery 3 -> 4
    57: 288, // Hatchery 4 -> 5
    16: 17, // Farm 1 -> 2
    17: 18, // Farm 2 -> 3
    26: 27, // Terra Habitat 1 -> 2
    28: 29, // Flame Habitat 1 -> 2
    30: 31, // Sea Habitat 1 -> 2
    34: 35, // Electric Habitat 1 -> 2
  };

  const ensureDragonList = () => {
    if (!next.dragons) next.dragons = [];
    return next.dragons;
  };

  for (const [cmdIndex, entry] of commands.entries()) {
    const cmd = (entry.cmd ?? entry.command ?? '').toLowerCase();
    const cmdNumber = Number.isFinite(Number(entry.number)) ? Number(entry.number) : cmdIndex + 1;
    const args = Array.isArray(entry.args) ? entry.args : [];
    if (!cmd) continue;
    let cmdResult: unknown = 'ok';

    if (cmd === 'activate' || cmd === 'start_farm' || cmd === 'grow_food' || cmd === 'plant' || cmd === 'farm_grow') {
      const targetId = Number(entry.id ?? args[0]);
      // SWF sends 1-indexed cp (1..9). Treat 0 as 1 so collect_farm always maps to a valid tier.
      const rawCp = Number(args[1] ?? entry.amount ?? 1);
      const cp = Number.isFinite(rawCp) && rawCp >= 1
        ? Math.min(FOOD_COLLECT_VALUES.length, Math.floor(rawCp))
        : 1;
      const cropIdx = cp - 1;
      const target = next.items.find((item) => item.id === targetId);
      const cost = FOOD_COLLECT_PRICES[cropIdx] ?? 50;
      if (target) {
        if (next.gold >= cost) {
          next.gold -= cost;
        }
        target.collected_at = nowSec;
        target.attrs = { ...(target.attrs ?? {}), cp, al: 0 };
      }
    } else if (cmd === 'collect_farm' || cmd.includes('harvest') || cmd.includes('collect_food')) {
      const targetId = Number(entry.id ?? args[0]);
      const target = next.items.find((item) => item.id === targetId);
      const attrCp = target?.attrs && typeof target.attrs.cp === 'number' ? target.attrs.cp : 0;
      const rawCp = attrCp >= 1 ? attrCp : Number(args[1] ?? 1);
      const cp = Number.isFinite(rawCp) && rawCp >= 1
        ? Math.min(FOOD_COLLECT_VALUES.length, Math.floor(rawCp))
        : 1;
      const cropIdx = cp - 1;
      const fallbackFood = FOOD_COLLECT_VALUES[cropIdx] ?? 50;
      const fallbackXp = FOOD_COLLECT_XP[cropIdx] ?? 25;
      const amount = Number(entry.amount ?? fallbackFood);
      next.food += Number.isFinite(amount) && amount > 0 ? amount : fallbackFood;
      next.xp += fallbackXp;
      if (target) {
        target.collected_at = nowSec;
        target.attrs = { ...(target.attrs ?? {}), cp: 0, al: 0 };
      }
    } else if (cmd.includes('collect_obstacle')) {
      const targetId = Number(entry.id ?? args[0]);
      const target = next.items.find((item) => item.id === targetId);
      next.xp += 25;
      next.gold += 50;
      if (target) {
        target.collected_at = nowSec;
      }
    } else if (cmd.includes('collect') || cmd === 'collect_gold' || cmd === 'collect_habitat') {
      const targetId = Number(entry.id ?? args[0]);
      const target = next.items.find((item) => item.id === targetId);
      const amount = Number(entry.amount ?? args[1] ?? 120);
      next.gold += Number.isFinite(amount) && amount > 0 ? amount : 120;
      if (target) {
        target.collected_at = nowSec;
      }
    } else if (cmd === 'expand_cash') {
      const requestedId = Number(entry.id ?? args[0]);
      const expId = Number.isFinite(requestedId) && requestedId >= 1 && requestedId <= 32 ? requestedId : 0;
      if (expId && !next.expansions.includes(expId)) {
        const cashCost = EXPANSION_PRICES[expId - 1]?.cash ?? 5;
        if (next.cash >= cashCost) next.cash -= cashCost;
        next.expansions.push(expId);
        next.expansions.sort((a, b) => a - b);
        next.xp += 100;
      }
    } else if (cmd === 'expand' || cmd === 'expand_gold' || cmd === 'buy_expansion' || cmd === 'expand_island' || cmd.includes('expand')) {
      const requestedId = Number(entry.id ?? args[0]);
      let expId = Number.isFinite(requestedId) && requestedId >= 1 && requestedId <= 32
        ? requestedId
        : 0;
      if (!expId) {
        for (let i = 1; i <= 32; i++) {
          if (!next.expansions.includes(i)) {
            expId = i;
            break;
          }
        }
      }
      if (expId && !next.expansions.includes(expId)) {
        const price = EXPANSION_PRICES[expId - 1]?.coins ?? 0;
        if (price > 0 && next.gold >= price) {
          next.gold -= price;
        }
        next.expansions.push(expId);
        next.expansions.sort((a, b) => a - b);
        next.xp += 100;
      }
    } else if (cmd === 'buy_egg') {
      // SWF sends args: [dragonInstanceId, dragonItemId, 0]
      const dragons = ensureDragonList();
      const rawInstId = Number(args[0] ?? entry.id);
      const rawItemId = Number(entry.item_id ?? args[1] ?? 1011);
      const nextDragonId = Number.isFinite(rawInstId) && rawInstId > 0
        ? rawInstId
        : dragons.reduce((max, d) => Math.max(max, d.id), 0) + 1;
      const itemId = Number.isFinite(rawItemId) && rawItemId > 0 ? rawItemId : 1011;
      if (!dragons.some((d) => d.id === nextDragonId)) {
        dragons.push({ id: nextDragonId, item_id: itemId, level: 1, xp: 0, in_habitat: 0 });
      }
      const hatchery = next.items.find((i) => i.item_id === 1 || i.item_id === 55 || i.item_id === 56 || i.item_id === 57 || i.item_id === 288);
      if (hatchery) {
        const units = Array.isArray(hatchery.units) ? [...hatchery.units] : [];
        if (!units.includes(itemId)) units.push(itemId);
        hatchery.units = units;
        hatchery.collected_at = nowSec;
      }
      next.xp += 20;
    } else if (cmd === 'hatch_egg' || cmd === 'place_stored_egg' || cmd === 'place_stored_dragon') {
      // SWF sends args: [dragonInstanceId, habitatId, ...]
      const dragons = ensureDragonList();
      const dragonId = Number(args[0] ?? entry.id);
      const habitatId = Number(args[1] ?? 0);
      const dragon = dragons.find((d) => d.id === dragonId);
      const hatchery = next.items.find((i) => i.item_id === 1 || i.item_id === 55 || i.item_id === 56 || i.item_id === 57 || i.item_id === 288);
      if (dragon && habitatId > 0) {
        dragon.in_habitat = habitatId;
        const habitat = next.items.find((i) => i.id === habitatId);
        if (habitat) {
          const units = Array.isArray(habitat.units) ? [...habitat.units] : [];
          units.push(dragon.item_id);
          habitat.units = units;
          habitat.attrs = { ...(habitat.attrs ?? {}), d: units };
        }
        if (hatchery && Array.isArray(hatchery.units)) {
          const idx = hatchery.units.indexOf(dragon.item_id);
          if (idx >= 0) hatchery.units.splice(idx, 1);
        }
        next.xp += 40;
      }
    } else if (cmd === 'move_dragon') {
      const dragons = ensureDragonList();
      const dragonId = Number(args[0] ?? entry.id);
      const targetHabitatId = Number(args[1] ?? 0);
      const dragon = dragons.find((d) => d.id === dragonId);
      if (dragon && targetHabitatId > 0) {
        const oldHab = next.items.find((i) => i.id === dragon.in_habitat);
        if (oldHab && Array.isArray(oldHab.units)) {
          const idx = oldHab.units.indexOf(dragon.item_id);
          if (idx >= 0) oldHab.units.splice(idx, 1);
        }
        dragon.in_habitat = targetHabitatId;
        const newHab = next.items.find((i) => i.id === targetHabitatId);
        if (newHab) {
          const units = Array.isArray(newHab.units) ? [...newHab.units] : [];
          units.push(dragon.item_id);
          newHab.units = units;
          newHab.attrs = { ...(newHab.attrs ?? {}), d: units };
        }
      }
    } else if (cmd === 'sell_dragon' || cmd === 'sell_egg') {
      const dragons = ensureDragonList();
      const dragonId = Number(args[0] ?? entry.id);
      const idx = dragons.findIndex((d) => d.id === dragonId);
      if (idx >= 0) {
        const removed = dragons[idx];
        dragons.splice(idx, 1);
        const owner = next.items.find((i) => i.id === removed.in_habitat);
        if (owner && Array.isArray(owner.units)) {
          const ui = owner.units.indexOf(removed.item_id);
          if (ui >= 0) owner.units.splice(ui, 1);
        }
        next.gold += 100;
      }
    } else if (cmd === 'feed_dragon' || cmd.includes('feed')) {
      const dragons = ensureDragonList();
      const targetId = Number(entry.id ?? args[0]);
      const targetDragon = Number.isFinite(targetId) && targetId > 0
        ? dragons.find((d) => d.id === targetId)
        : dragons[0];
      const levelIdx = Math.max(0, Math.min(DRAGON_FEED_COSTS.length - 1, (targetDragon?.level ?? 1) - 1));
      const feedCost = DRAGON_FEED_COSTS[levelIdx]?.food ?? 50;
      if (next.food >= feedCost) {
        next.food -= feedCost;
        next.xp += 25;
        if (targetDragon) {
          // Match SWF Base_sec_5.1.1.swf feed semantics: +1 feed per action, 4 feeds per level.
          targetDragon.xp = (targetDragon.xp ?? Math.max(0, (targetDragon.level - 1) * 4)) + 1;
          targetDragon.level = Math.min(40, Math.floor(targetDragon.xp / 4) + 1);
        }
      }
    } else if (cmd.includes('buy') || cmd.includes('build') || cmd === 'add_item') {
      // SWF sends [iIsoID, item_id, x, y]; test payloads may send { item_id, x, y } or [item_id, x, y].
      let itemId: number;
      let nextId: number;
      let x: number;
      let y: number;
      if (entry.item_id !== undefined) {
        itemId = Number(entry.item_id);
        nextId = entry.id !== undefined ? Number(entry.id) : next.items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
        x = Number(entry.x ?? args[1] ?? 50);
        y = Number(entry.y ?? args[2] ?? 50);
      } else if (args.length >= 4) {
        nextId = Number(args[0]);
        itemId = Number(args[1]);
        x = Number(args[2]);
        y = Number(args[3]);
      } else {
        itemId = Number(args[0] ?? 1000);
        nextId = next.items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
        x = Number(entry.x ?? args[1] ?? 50);
        y = Number(entry.y ?? args[2] ?? 50);
      }
      if (!Number.isFinite(nextId) || nextId <= 0 || next.items.some((i) => i.id === nextId)) {
        nextId = next.items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
      }
      next.items.push({
        id: nextId,
        item_id: Number.isFinite(itemId) ? itemId : 1000,
        x: Number.isFinite(x) ? x : 50,
        y: Number.isFinite(y) ? y : 50,
        orientation: 0,
        level: 1,
        collected_at: nowSec,
        units: [],
        attrs: itemId === 16 || itemId === 17 || itemId === 18 ? { cp: 0, al: 0 } : {},
      });
      next.xp += 15;
    } else if (cmd.includes('upgrade')) {
      const targetId = Number(entry.id ?? args[0]);
      const target = next.items.find((item) => item.id === targetId);
      if (target) {
        const nextItemId = UPGRADE_MAP[target.item_id];
        if (nextItemId) {
          target.item_id = nextItemId;
          target.level = (target.level ?? 1) + 1;
          target.collected_at = nowSec;
          next.xp += 50;
        }
      }
    } else if (cmd === 'dragon_obstacles_start_clear') {
      const targetId = Number(entry.id ?? args[0]);
      const target = next.items.find((item) => item.id === targetId);
      if (target) {
        target.collected_at = nowSec;
      }
    } else if (cmd === 'dragon_obstacles_end_clear' || cmd.includes('clean') || cmd.includes('clear')) {
      const targetId = Number(entry.id ?? args[0]);
      next.items = next.items.filter((item) => item.id !== targetId);
      next.xp += 25;
      next.gold += 50;
    } else if (cmd === 'breed_dragon') {
      // SWF sends args: [caveIsoId, dragon1InstId, dragon2InstId, boostBool]
      const caveIsoId = Number(args[0] ?? entry.id ?? 2);
      const d1Id = Number(args[1] ?? 0);
      const d2Id = Number(args[2] ?? 0);
      const dragons = ensureDragonList();
      const d1 = dragons.find((d) => d.id === d1Id);
      const d2 = dragons.find((d) => d.id === d2Id);
      const offspringItemId = resolveBreedingOffspring(d1?.item_id ?? 1011, d2?.item_id ?? 1020);
      if (!next.work) next.work = {};
      next.work[String(caveIsoId)] = [d1Id, d2Id, nowSec, 0, offspringItemId];
      cmdResult = offspringItemId;
      next.xp += 15;
    } else if (cmd === 'finish_breeding2') {
      // SWF sends args: [caveIsoId, dragonInstId, hatcheryIsoId, slot]
      const caveIsoId = Number(args[0] ?? 2);
      const rawInstId = Number(args[1] ?? 0);
      const hatcheryIsoId = Number(args[2] ?? 0);
      const workEntry = next.work?.[String(caveIsoId)];
      const offspringItemId = Number(Array.isArray(workEntry) ? workEntry[4] ?? 1012 : 1012) || 1012;
      if (next.work) {
        delete next.work[String(caveIsoId)];
      }
      const dragons = ensureDragonList();
      const nextDragonId = Number.isFinite(rawInstId) && rawInstId > 0
        ? rawInstId
        : dragons.reduce((max, d) => Math.max(max, d.id), 0) + 1;
      if (!dragons.some((d) => d.id === nextDragonId)) {
        dragons.push({ id: nextDragonId, item_id: offspringItemId, level: 1, xp: 0, in_habitat: 0 });
      }
      const hatchery = (hatcheryIsoId > 0 ? next.items.find((i) => i.id === hatcheryIsoId) : undefined)
        ?? next.items.find((i) => i.item_id === 1 || i.item_id === 55 || i.item_id === 56 || i.item_id === 57 || i.item_id === 288);
      if (hatchery) {
        const units = Array.isArray(hatchery.units) ? [...hatchery.units] : [];
        units.push(offspringItemId);
        hatchery.units = units;
        hatchery.collected_at = nowSec;
      }
      next.xp += 30;
    } else if (cmd === 'finish_breeding_store_egg') {
      const caveIsoId = Number(args[0] ?? 2);
      if (next.work) {
        delete next.work[String(caveIsoId)];
      }
      next.xp += 30;
    } else if (cmd === 'speed_breeding') {
      const caveIsoId = Number(entry.id ?? args[0] ?? 2);
      if (next.work && Array.isArray(next.work[String(caveIsoId)])) {
        const cur = [...next.work[String(caveIsoId)]];
        cur[2] = nowSec - 86400;
        next.work[String(caveIsoId)] = cur;
      }
      if (next.cash > 0) next.cash -= 1;
    } else if (cmd === 'dragon_obstacles_speed_up_clear' || cmd === 'speed_hatch' || cmd.includes('speed_up') || cmd === 'finish') {
      const targetId = Number(entry.id ?? args[0]);
      const target = next.items.find((item) => item.id === targetId);
      if (target) {
        target.collected_at = nowSec - 86400;
        if (next.cash > 0) next.cash -= 1;
      }
    } else if (cmd.includes('claim_goal') || cmd.includes('claim_mission')) {
      const goalId = Number(entry.id ?? args[0] ?? 1);
      if (!next.completedGoals?.includes(goalId)) {
        next.completedGoals = [...(next.completedGoals ?? []), goalId];
        next.gold += 500;
        next.xp += 100;
      }
    } else if (cmd.includes('move')) {
      const targetId = Number(entry.id ?? args[0]);
      const target = next.items.find((item) => item.id === targetId);
      if (target) {
        const x = entry.x ?? args[1];
        const y = entry.y ?? args[2];
        if (x !== undefined) target.x = Number(x);
        if (y !== undefined) target.y = Number(y);
      }
    } else if (cmd.includes('sell')) {
      const targetId = Number(entry.id ?? args[0]);
      next.items = next.items.filter((item) => item.id !== targetId);
      next.gold += 100;
    }
    responses.push({ number: cmdNumber, cmd, result: cmdResult });
  }

  return { state: next, responses };
}

export function applyPacketCommands(
  state: PlayerState,
  commands: PacketCommand[],
  nowSec = Math.floor(Date.now() / 1000),
): PlayerState {
  return applyPacketCommandsWithResults(state, commands, nowSec).state;
}

export function buildGameConfigPayload(version: string): Record<string, unknown> {
  const now = Math.floor(Date.now() / 1000);
  return {
    result: 'ok',
    timestamp: now,
    version,
    globals: {
      TIMER_NEIGHBOUR: { value: 86400 },
      TIMER_DOUBLE_FOOD_POPUP: { value: 3600 },
      TIMER_HARVEST: { value: 60 },
      TIMER_SPEECH_ACTIVE: { value: 300 },
      TIMER_MISTERYEGG_POPUP: { value: 86400 },
      BREEDING_OPPOSITES: { value: '{}' },
      DRAGON_LIMIT: { value: 500 },
      MAX_LEVEL: { value: MAX_PLAYER_LEVEL },
      XP_PER_FEED: { value: 25 },
      COLLECT_INTERVAL: { value: 60 },
      DAILY_BONUS: { value: [] },
      DAILY_BONUS_ENABLED: { value: 0 },
      COLLECT_PRICE: { value: FOOD_COLLECT_PRICES.map((g) => ({ g })) },
      COLLECT_XP: { value: FOOD_COLLECT_XP },
      COLLECT_MINUTES: { value: FOOD_COLLECT_MINUTES },
      COLLECT_VALUES: { value: FOOD_COLLECT_VALUES },
      COLLECT_CHECK_DISABLED: { value: 1 },
      COLLECT_CHECK_MIN_LEVEL: { value: 1 },
      PVP_REWARD: { value: {} },
      FONT_EQUIVALENCE: { value: {} },
      FIGHT_CATEGORY_DRAGONS: {
        value: {
          '1': { attack: 100, life: 500, speed: 100 },
          '2': { attack: 120, life: 600, speed: 105 },
          '3': { attack: 140, life: 700, speed: 110 },
          '4': { attack: 160, life: 800, speed: 115 },
          '5': { attack: 185, life: 950, speed: 120 },
          '6': { attack: 210, life: 1100, speed: 125 },
          '7': { attack: 235, life: 1250, speed: 130 },
          '8': { attack: 260, life: 1400, speed: 135 },
          '9': { attack: 290, life: 1600, speed: 140 },
          '10': { attack: 320, life: 1800, speed: 145 },
          '11': { attack: 360, life: 2000, speed: 150 },
        },
      },
      FIGHT_CATEGORY_DRAGONS_BALANCE: {
        value: {
          '1': { attack: 100, life: 500, speed: 100 },
          '2': { attack: 120, life: 600, speed: 105 },
          '3': { attack: 140, life: 700, speed: 110 },
          '4': { attack: 160, life: 800, speed: 115 },
          '5': { attack: 185, life: 950, speed: 120 },
          '6': { attack: 210, life: 1100, speed: 125 },
          '7': { attack: 235, life: 1250, speed: 130 },
          '8': { attack: 260, life: 1400, speed: 135 },
          '9': { attack: 290, life: 1600, speed: 140 },
          '10': { attack: 320, life: 1800, speed: 145 },
          '11': { attack: 360, life: 2000, speed: 150 },
        },
      },
      FIGHT_DRAGON_RANKS: { value: [] },
      KOMPU_BOX_CHANGE_PRICE: { value: 5 },
      KOMPU_BOX_OPEN_PRICE: { value: 5 },
      KOMPU_MIN_LEVEL: { value: 10 },
      CROSS_ITEMS: { value: {} },
      THEME_DRAGONS: { value: [] },
      ALIEN_MINIGAME_RESOURCES: { value: {} },
      BASE_RESOURCE_LIMITS: {
        value: {
          g: 999999999,
          f: 999999999,
          c: 999999,
          gold: 999999999,
          food: 999999999,
          cash: 999999,
        },
      },
      LIMITS_4_4: { value: {} },
      BUILD_SPEEDUP_MIN_TIME: { value: 60 },
      LIMITED_EDITION_EXPIRATION: { value: 0 },
      MONDAY_BONUS_REWARDS: { value: [] },
      MONDAY_BONUS_REWARDS_DRAGONS: { value: [] },
      NEWFRIENDS_REWARD_ID_UNIT: { value: 1011 },
      NEWFRIENDS_REWARD_ID_UNIT_CANVAS: { value: 1011 },
      NEWFRIENDS_REWARD_SCALE_UNIT: { value: 1 },
      NEWS_IMAGE: { value: '' },
      NEWS_ICON_MIN_LEVEL: { value: 99 },
      NEWS_ICON: { value: [] },
      NEWS_STORE: { value: [] },
      NEWS_HIGHLIGHT: { value: {} },
      NUM_ACTIVE_MISSIONS: { value: 3 },
      RESOURCES_MARKET_PER_ALLY: { value: 1 },
      ALLOW_CROSS_BUILDINGS: { value: 0 },
      ALLOW_CROSS_DRAGONS: { value: 0 },
      TOURNAMENT_COOLDOWN: { value: 3600 },
      TOURNAMENT_SPEED_UP_PRICE: { value: 5 },
      MIN_LEVEL_DRAGON_BOOK: { value: 1 },
      REQUEST_BETTER_DRAGON_LEVEL: { value: 5 },
      FEED_DRAGON_LEVEL_UP: { value: 4 },
      MAX_BETTER_DRAGON_REQUESTS: { value: 3 },
      MIN_LEVEL_TRAINING: { value: 7 },
      CROSS_PROMOTION_REWARD_LEVELS: { value: [] },
      MIN_LEVEL_UP_OFFER: { value: 99 },
      MIN_LEVEL_UP_OFFER_DISABLED: { value: 1 },
      OFFER_COUNTER_ENABLED: { value: 0 },
      SAVE_BUTTON_ENABLED: { value: 1 },
      EXPENSIVE_DRAGON_FEED_ENABLED: { value: 0 },
      POPUP_KOMPU_SHADOW_EASY_GEMS_AMOUNT: { value: 1 },
      MAX_DRAGON_CAP_STEP: { value: 40 },
      SPIN_WHEEL_DATA: { value: {} },
      RARITY_BOOST_LEVEL: { value: 10 },
      RARITY_BOOST_COST: { value: 5 },
      NORMAL_BREED_COST: { value: 0 },
      VIRAL_DRAGON_INFO: { value: [] },
      XMAS_OFFER_ACTIVE: { value: 0 },
      DRAGON_CARDS_TRY: { value: 0 },
      DRAGON_CARDS_SUPER_TRY: { value: 0 },
      OFFER_DISCOUNT: { value: 0 },
      FARM_PRICE: { value: FOOD_COLLECT_PRICES },
      DRAGONARIUM_START_SLOTS: { value: 10 },
      DRAGONARIUM_SLOT_PRICE: { value: 10 },
      SEASON_DRAGON: { value: {} },
      POPUP_LVL_21: { value: 0 },
      VIRAL_INFO: { value: {} },
      FIXED_ELEMENTS_POSITIONS: { value: {} },
      GEMS_ASK: { value: 0 },
      SHOW_ANDROID_INFO: { value: 0 },
      FIRST_GOAL_CANVAS: { value: 1 },
      COMPULSORY_GOALS_CANVAS: { value: 1 },
      FREE_GEMS_ENABLED: { value: 0 },
      UNCAUGHT_ERRORS_MODE: { value: 0 },
      REWARD_CROSS_PROMOTION_MOBILE: { value: 0 },
      SHOW_CROSS_PROMOTION_MOBILE: { value: 0 },
      SHOW_CROSS_PROMOTION_ML_MOBILE: { value: 0 },
      STARTER_TIME: { value: 0 },
      MIN_LEVEL_ISLAND_PUBE: { value: 99 },
      VIDEO_ADS_TIMER: { value: 86400 },
      VIDEO_ADS_LOOPS: { value: 0 },
      FACEBOOK_FAN_PAGE_PROMOTION: { value: 0 },
      REQUEST_COLLECT_LEVEL: { value: 99 },
      REQUEST_COLLECT_PROB: { value: 0 },
      REQUEST_BETTER_PROB: { value: 0 },
      INITIAL_GEMS_POPUP_CHANCE: { value: 0 },
      DEFAULT_GEMS_INVITE: { value: 0 },
      POPUP_NEW_ISLANDS: { value: 0 },
      NUM_GOALS_SHOWN_CANVAS: { value: 3 },
      GOALS_START_ARROW_MAX_LEVEL: { value: 0 },
      DAILY_REQUEST_MIN_LVL: { value: 99 },
      FREE_GEMS_PROMO_VALUE: { value: 0 },
      CALENDAR_GIFT_MIN_LVL: { value: 99 },
      COMMUNITY_GOAL_CONFIGURATION: { value: {} },
      INFORMATIVE_NEWS_CANVAS: { value: [] },
      BACKGROUND_ISLANDS_CANVAS: { value: '' },
      PAYMENT_STREAK_MULTIPLIER_STEPS: { value: [] },
      PAYMENT_STREAK_MULTIPLIER_DURATION: { value: 0 },
      WIZARDS_ENABLED: { value: 0 },
      DRAGON_MARKET_ALL_HIRED_REWARD: { value: 0 },
      BUY_GEMS_THROUGH_GATCHA_ONLY: { value: 0 },
      USE_SPEEDUP_TABLE: { value: 0 },
      FPS_ANALYTICS_TIME: { value: 0 },
      DRAGON_RARITIES_ORDER: { value: ['C', 'R', 'VR', 'E', 'L', 'H'] },
      FACEBOOK_FAVORITE_REWARD: { value: 0 },
      FACEBOOK_FAVORITE_MIN_LEVEL: { value: 99 },
      SAVE_TO_DESKTOP_REWARD: { value: 0 },
      SAVE_TO_DESKTOP_LEVELS: { value: [] },
      CONFIRM_GEM_PURCHASE_LIMIT: { value: 10 },
      ONLY_MOVABLE_BUILDINGS: { value: 0 },
      ENABLE_BATTLE_FREE_SWAP: { value: 1 },
      DRAGON_ATTACK_BONUS_PER_KILLS: { value: [] },
      BATTLE_AUTO_MODE_LEVEL_UNLOCK: { value: 1 },
      BATTLE_SPEED_MODE_LEVEL_UNLOCK_MAP: { value: {} },
      BATTLE_SHOW_SPEED_MODE_UNLOCK: { value: 0 },
      BUILDINGS_FORCED_SCALE: { value: [] },
      CANVAS_OPENGRAPH_LIMITED_PROBABILITY: { value: 0 },
      RANK_TO_KILLS: { value: {} },
      MASTER_POINTS_UNIQUENESS_BONUS: { value: [] },
      WINDOWS_XPROMO: { value: 0 },
      DEITY_WORLD_VISIBLE_MIN_LEVEL: { value: 99 },
    },
    levels: buildPlayerLevels(),
    items: [
      // ==========================================
      // HATCHERIES (1 -> 55 -> 56 -> 57 -> 288)
      // ==========================================
      {
        id: 1,
        name: 'Hatchery Level 1',
        description: 'Hatch your dragon eggs here.',
        type: 'b',
        category_id: 1,
        subcategory_id: 1,
        group_type: 'BUILDING',
        in_store: 1,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 5,
        xp: 50,
        min_level: 1,
        img_name: '0001_incubator',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 0,
        upgrades_to: 55,
        velocity: 0,
        display_order: 1,
        building_limit_same_id: 1,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 500,
        cost_type: 'gold',
        costs: { g: 500 },
        sell_price: { g: 250 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, building_level: 1, capacity: 1, max_dragons: 1, incubator: 1, enabled: 1, scale: 1 },
      },
      {
        id: 55,
        name: 'Hatchery Level 2',
        description: 'Upgrade to hatch up to 2 eggs simultaneously.',
        type: 'b',
        category_id: 1,
        subcategory_id: 1,
        group_type: 'BUILDING',
        in_store: 0,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 60,
        xp: 200,
        min_level: 5,
        img_name: '0055_incubator_2',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 0,
        upgrades_to: 56,
        velocity: 0,
        display_order: 1,
        building_limit_same_id: 1,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 5000,
        cost_type: 'gold',
        costs: { g: 5000 },
        sell_price: { g: 2500 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 5, building_level: 2, capacity: 2, max_dragons: 2, incubator: 1, enabled: 1, scale: 1 },
      },
      {
        id: 56,
        name: 'Hatchery Level 3',
        description: 'Upgrade to hatch up to 3 eggs simultaneously.',
        type: 'b',
        category_id: 1,
        subcategory_id: 1,
        group_type: 'BUILDING',
        in_store: 0,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 120,
        xp: 500,
        min_level: 10,
        img_name: '0055_incubator_2',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 0,
        upgrades_to: 57,
        velocity: 0,
        display_order: 1,
        building_limit_same_id: 1,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 25000,
        cost_type: 'gold',
        costs: { g: 25000 },
        sell_price: { g: 12500 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 10, building_level: 3, capacity: 3, max_dragons: 3, incubator: 1, enabled: 1, scale: 1 },
      },
      {
        id: 57,
        name: 'Hatchery Level 4',
        description: 'Upgrade to hatch up to 4 eggs simultaneously.',
        type: 'b',
        category_id: 1,
        subcategory_id: 1,
        group_type: 'BUILDING',
        in_store: 0,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 240,
        xp: 1000,
        min_level: 15,
        img_name: '0055_incubator_2',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 0,
        upgrades_to: 288,
        velocity: 0,
        display_order: 1,
        building_limit_same_id: 1,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 100000,
        cost_type: 'gold',
        costs: { g: 100000 },
        sell_price: { g: 50000 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 15, building_level: 4, capacity: 4, max_dragons: 4, incubator: 1, enabled: 1, scale: 1 },
      },
      {
        id: 288,
        name: 'Hatchery Level 5',
        description: 'Maximum level Hatchery. Hatch up to 5 eggs simultaneously.',
        type: 'b',
        category_id: 1,
        subcategory_id: 1,
        group_type: 'BUILDING',
        in_store: 0,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 480,
        xp: 2500,
        min_level: 20,
        img_name: '0055_incubator_2',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 0,
        upgrades_to: 0,
        velocity: 0,
        display_order: 1,
        building_limit_same_id: 1,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 500000,
        cost_type: 'gold',
        costs: { g: 500000 },
        sell_price: { g: 250000 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 20, building_level: 5, capacity: 5, max_dragons: 5, incubator: 1, enabled: 1, scale: 1 },
      },

      // ==========================================
      // SPECIAL BUILDINGS
      // ==========================================
      {
        id: 19,
        name: 'Breeding Mountain',
        description: 'Breed two dragons together to create new species.',
        type: 'b',
        category_id: 1,
        subcategory_id: 1,
        group_type: 'BUILDING',
        in_store: 1,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 30,
        xp: 100,
        min_level: 4,
        img_name: '0019_breeding_cave',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 0,
        upgrades_to: 0,
        velocity: 0,
        display_order: 2,
        building_limit_same_id: 1,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 1000,
        cost_type: 'gold',
        costs: { g: 1000 },
        sell_price: { g: 500 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 4, enabled: 1, scale: 1 },
      },
      {
        id: 21,
        name: 'Deus Statue',
        description: 'A grand monument to Deus, master of dragons.',
        type: 'd',
        category_id: 4,
        subcategory_id: 1,
        group_type: 'DECO',
        in_store: 1,
        new_item: 0,
        width: 3,
        height: 3,
        size_x: 3,
        size_y: 3,
        build_time: 10,
        xp: 50,
        min_level: 1,
        img_name: '0021_deus_statue',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 0,
        upgrades_to: 0,
        velocity: 0,
        display_order: 3,
        building_limit_same_id: 1,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 250,
        cost_type: 'gold',
        costs: { g: 250 },
        sell_price: { g: 125 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, enabled: 1, scale: 1 },
      },
      {
        id: 90,
        name: 'Kindergarten',
        description: 'Houses young baby dragons of any element.',
        type: 'b',
        category_id: 2,
        subcategory_id: 1,
        group_type: 'HABITAT',
        in_store: 1,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 60,
        xp: 300,
        min_level: 8,
        img_name: '0090_kindergarten_1',
        activation: 0,
        collect: 1000,
        collect_type: 'g',
        collect_xp: 20,
        upgrades_to: 0,
        velocity: 0,
        display_order: 5,
        building_limit_same_id: 1,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 10000,
        cost_type: 'gold',
        costs: { g: 10000 },
        sell_price: { g: 5000 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 8, capacity: 5, max_dragons: 5, max_gold: 1000, max_dragon_level: 40, production_cap: 1000, habitat: 1, collectable: 1, enabled: 1, scale: 1 },
      },
      {
        id: 130,
        name: 'Dragonarium',
        description: 'A sanctuary to store your extra dragons.',
        type: 'b',
        category_id: 1,
        subcategory_id: 1,
        group_type: 'BUILDING',
        in_store: 1,
        new_item: 0,
        width: 3,
        height: 3,
        size_x: 3,
        size_y: 3,
        build_time: 60,
        xp: 150,
        min_level: 5,
        img_name: '0130_dragonarium',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 0,
        upgrades_to: 0,
        velocity: 0,
        display_order: 7,
        building_limit_same_id: 1,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 2000,
        cost_type: 'gold',
        costs: { g: 2000 },
        sell_price: { g: 1000 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 5, enabled: 1, scale: 1 },
      },

      // ==========================================
      // FOOD FARMS (16 -> 17 -> 18)
      // ==========================================
      {
        id: 16,
        name: 'Food Farm',
        description: 'Grow food for your dragons.',
        type: 'b',
        category_id: 3,
        subcategory_id: 1,
        group_type: 'FARM',
        in_store: 1,
        new_item: 0,
        width: 3,
        height: 3,
        size_x: 3,
        size_y: 3,
        build_time: 5,
        xp: 15,
        min_level: 1,
        img_name: '0016_farm_1',
        activation: 30,
        collect: 50,
        collect_type: 'f',
        collect_xp: 5,
        upgrades_to: 17,
        velocity: 0,
        display_order: 8,
        building_limit_same_id: 14,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 150,
        cost_type: 'gold',
        costs: { g: 150 },
        sell_price: { g: 75 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, building_level: 1, production_cap: 100, collectable: 1, enabled: 1, scale: 1 },
      },
      {
        id: 17,
        name: 'Big Food Farm',
        description: 'Produces double the harvest with advanced crops.',
        type: 'b',
        category_id: 3,
        subcategory_id: 1,
        group_type: 'FARM',
        in_store: 1,
        new_item: 0,
        width: 3,
        height: 3,
        size_x: 3,
        size_y: 3,
        build_time: 30,
        xp: 50,
        min_level: 8,
        img_name: '0017_farm_2',
        activation: 30,
        collect: 250,
        collect_type: 'f',
        collect_xp: 15,
        upgrades_to: 18,
        velocity: 0,
        display_order: 9,
        building_limit_same_id: 14,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 2500,
        cost_type: 'gold',
        costs: { g: 2500 },
        sell_price: { g: 1250 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 8, building_level: 2, production_cap: 500, collectable: 1, enabled: 1, scale: 1 },
      },
      {
        id: 18,
        name: 'Huge Food Farm',
        description: 'The ultimate farm producing maximum yields.',
        type: 'b',
        category_id: 3,
        subcategory_id: 1,
        group_type: 'FARM',
        in_store: 1,
        new_item: 0,
        width: 3,
        height: 3,
        size_x: 3,
        size_y: 3,
        build_time: 60,
        xp: 150,
        min_level: 15,
        img_name: '0018_farm_3',
        activation: 30,
        collect: 1000,
        collect_type: 'f',
        collect_xp: 30,
        upgrades_to: 0,
        velocity: 0,
        display_order: 10,
        building_limit_same_id: 14,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 25000,
        cost_type: 'gold',
        costs: { g: 25000 },
        sell_price: { g: 12500 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 15, building_level: 3, production_cap: 2500, collectable: 1, enabled: 1, scale: 1 },
      },

      // ==========================================
      // HABITATS (L1 & L2)
      // ==========================================
      // Terra Habitats (26 -> 27)
      {
        id: 26,
        name: 'Terra Habitat Level 1',
        description: 'Houses Terra dragons.',
        type: 'b',
        category_id: 2,
        subcategory_id: 1,
        group_type: 'HABITAT',
        in_store: 1,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 10,
        xp: 20,
        min_level: 1,
        img_name: '0026_habitat_earth_1',
        activation: 60,
        collect: 500,
        collect_type: 'g',
        collect_xp: 10,
        upgrades_to: 27,
        velocity: 0,
        display_order: 11,
        building_limit_same_id: 10,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 100,
        cost_type: 'gold',
        costs: { g: 100 },
        sell_price: { g: 50 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, capacity: 2, max_dragons: 2, max_gold: 500, max_dragon_level: 40, attribute: 'e', production_cap: 500, building_level: 1, habitat: 1, collectable: 1, enabled: 1, scale: 1 },
      },
      {
        id: 27,
        name: 'Big Terra Habitat Level 2',
        description: 'Houses up to 2 Terra dragons with a larger gold capacity.',
        type: 'b',
        category_id: 2,
        subcategory_id: 1,
        group_type: 'HABITAT',
        in_store: 0,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 30,
        xp: 100,
        min_level: 5,
        img_name: '0027_habitat_earth_2',
        activation: 60,
        collect: 2000,
        collect_type: 'g',
        collect_xp: 25,
        upgrades_to: 0,
        velocity: 0,
        display_order: 12,
        building_limit_same_id: 10,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 1000,
        cost_type: 'gold',
        costs: { g: 1000 },
        sell_price: { g: 500 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 5, capacity: 4, max_dragons: 4, max_gold: 2000, max_dragon_level: 40, attribute: 'e', production_cap: 2000, building_level: 2, habitat: 1, collectable: 1, enabled: 1, scale: 1 },
      },

      // Flame Habitats (28 -> 29)
      {
        id: 28,
        name: 'Flame Habitat Level 1',
        description: 'Houses Flame dragons.',
        type: 'b',
        category_id: 2,
        subcategory_id: 1,
        group_type: 'HABITAT',
        in_store: 1,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 15,
        xp: 40,
        min_level: 1,
        img_name: '0028_habitat_fire_a_1',
        activation: 60,
        collect: 650,
        collect_type: 'g',
        collect_xp: 15,
        upgrades_to: 29,
        velocity: 0,
        display_order: 13,
        building_limit_same_id: 10,
        element_type: 'f',
        cash: 0,
        gid: 0,
        cost: 500,
        cost_type: 'gold',
        costs: { g: 500 },
        sell_price: { g: 250 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, capacity: 2, max_dragons: 2, max_gold: 650, max_dragon_level: 40, attribute: 'f', production_cap: 650, building_level: 1, habitat: 1, collectable: 1, enabled: 1, scale: 1 },
      },
      {
        id: 29,
        name: 'Big Flame Habitat Level 2',
        description: 'Houses up to 2 Flame dragons.',
        type: 'b',
        category_id: 2,
        subcategory_id: 1,
        group_type: 'HABITAT',
        in_store: 0,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 45,
        xp: 150,
        min_level: 6,
        img_name: '0029_habitat_fire_a_2',
        activation: 60,
        collect: 2500,
        collect_type: 'g',
        collect_xp: 30,
        upgrades_to: 0,
        velocity: 0,
        display_order: 14,
        building_limit_same_id: 10,
        element_type: 'f',
        cash: 0,
        gid: 0,
        cost: 2500,
        cost_type: 'gold',
        costs: { g: 2500 },
        sell_price: { g: 1250 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 6, capacity: 4, max_dragons: 4, max_gold: 2500, max_dragon_level: 40, attribute: 'f', production_cap: 2500, building_level: 2, habitat: 1, collectable: 1, enabled: 1, scale: 1 },
      },

      // Sea Habitats (30 -> 31)
      {
        id: 30,
        name: 'Sea Habitat Level 1',
        description: 'Houses Sea dragons.',
        type: 'b',
        category_id: 2,
        subcategory_id: 1,
        group_type: 'HABITAT',
        in_store: 1,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 20,
        xp: 60,
        min_level: 1,
        img_name: '0030_habitat_water_a_1',
        activation: 60,
        collect: 1000,
        collect_type: 'g',
        collect_xp: 20,
        upgrades_to: 31,
        velocity: 0,
        display_order: 15,
        building_limit_same_id: 10,
        element_type: 'w',
        cash: 0,
        gid: 0,
        cost: 1000,
        cost_type: 'gold',
        costs: { g: 1000 },
        sell_price: { g: 500 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, capacity: 2, max_dragons: 2, max_gold: 1000, max_dragon_level: 40, attribute: 'w', production_cap: 1000, building_level: 1, habitat: 1, collectable: 1, enabled: 1, scale: 1 },
      },
      {
        id: 31,
        name: 'Big Sea Habitat Level 2',
        description: 'Houses up to 2 Sea dragons.',
        type: 'b',
        category_id: 2,
        subcategory_id: 1,
        group_type: 'HABITAT',
        in_store: 0,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 60,
        xp: 200,
        min_level: 7,
        img_name: '0031_habitat_water_b_2',
        activation: 60,
        collect: 3500,
        collect_type: 'g',
        collect_xp: 40,
        upgrades_to: 0,
        velocity: 0,
        display_order: 16,
        building_limit_same_id: 10,
        element_type: 'w',
        cash: 0,
        gid: 0,
        cost: 5000,
        cost_type: 'gold',
        costs: { g: 5000 },
        sell_price: { g: 2500 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 7, capacity: 4, max_dragons: 4, max_gold: 3500, max_dragon_level: 40, attribute: 'w', production_cap: 3500, building_level: 2, habitat: 1, collectable: 1, enabled: 1, scale: 1 },
      },

      // Electric Habitats (34 -> 35)
      {
        id: 34,
        name: 'Electric Habitat Level 1',
        description: 'Houses Electric dragons.',
        type: 'b',
        category_id: 2,
        subcategory_id: 1,
        group_type: 'HABITAT',
        in_store: 1,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 30,
        xp: 100,
        min_level: 3,
        img_name: '0034_habitat_electric_a_1',
        activation: 60,
        collect: 2000,
        collect_type: 'g',
        collect_xp: 30,
        upgrades_to: 35,
        velocity: 0,
        display_order: 17,
        building_limit_same_id: 10,
        element_type: 'el',
        cash: 0,
        gid: 0,
        cost: 5000,
        cost_type: 'gold',
        costs: { g: 5000 },
        sell_price: { g: 2500 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 3, capacity: 2, max_dragons: 2, max_gold: 2000, max_dragon_level: 40, attribute: 'el', production_cap: 2000, building_level: 1, habitat: 1, collectable: 1, enabled: 1, scale: 1 },
      },
      {
        id: 35,
        name: 'Big Electric Habitat Level 2',
        description: 'Houses up to 2 Electric dragons.',
        type: 'b',
        category_id: 2,
        subcategory_id: 1,
        group_type: 'HABITAT',
        in_store: 0,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 90,
        xp: 300,
        min_level: 9,
        img_name: '0035_habitat_electric_b_2',
        activation: 60,
        collect: 7500,
        collect_type: 'g',
        collect_xp: 60,
        upgrades_to: 0,
        velocity: 0,
        display_order: 18,
        building_limit_same_id: 10,
        element_type: 'el',
        cash: 0,
        gid: 0,
        cost: 20000,
        cost_type: 'gold',
        costs: { g: 20000 },
        sell_price: { g: 10000 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 9, capacity: 4, max_dragons: 4, max_gold: 7500, max_dragon_level: 40, attribute: 'el', production_cap: 7500, building_level: 2, habitat: 1, collectable: 1, enabled: 1, scale: 1 },
      },

      // ==========================================
      // OBSTACLES (VERIFIED S3 SPRITESHEETS)
      // ==========================================
      {
        id: 734,
        name: 'Wild Bush',
        description: 'A small wild bush.',
        type: 'o',
        category_id: 5,
        subcategory_id: 1,
        group_type: 'OBSTACLE',
        in_store: 0,
        new_item: 0,
        width: 1,
        height: 1,
        size_x: 1,
        size_y: 1,
        build_time: 5,
        xp: 5,
        min_level: 1,
        img_name: '0734_treebush1reskinart_building',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 5,
        upgrades_to: 0,
        velocity: 0,
        display_order: 30,
        building_limit_same_id: 999,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 25,
        cost_type: 'gold',
        costs: { g: 25 },
        sell_price: { g: 10 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, enabled: 1, scale: 1, demolishable: 1, bulldozable: 1 },
      },
      {
        id: 735,
        name: 'Flowering Bush',
        description: 'A blooming bush on your island.',
        type: 'o',
        category_id: 5,
        subcategory_id: 1,
        group_type: 'OBSTACLE',
        in_store: 0,
        new_item: 0,
        width: 1,
        height: 1,
        size_x: 1,
        size_y: 1,
        build_time: 10,
        xp: 10,
        min_level: 1,
        img_name: '0735_treebush2reskinart_building',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 10,
        upgrades_to: 0,
        velocity: 0,
        display_order: 31,
        building_limit_same_id: 999,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 50,
        cost_type: 'gold',
        costs: { g: 50 },
        sell_price: { g: 25 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, enabled: 1, scale: 1, demolishable: 1, bulldozable: 1 },
      },
      {
        id: 736,
        name: 'Lush Forest Tree',
        description: 'A tall green forest tree.',
        type: 'o',
        category_id: 5,
        subcategory_id: 1,
        group_type: 'OBSTACLE',
        in_store: 0,
        new_item: 0,
        width: 2,
        height: 2,
        size_x: 2,
        size_y: 2,
        build_time: 20,
        xp: 15,
        min_level: 1,
        img_name: '0736_tree3reskinart_building',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 15,
        upgrades_to: 0,
        velocity: 0,
        display_order: 32,
        building_limit_same_id: 999,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 100,
        cost_type: 'gold',
        costs: { g: 100 },
        sell_price: { g: 50 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, enabled: 1, scale: 1, demolishable: 1, bulldozable: 1 },
      },
      {
        id: 737,
        name: 'Grand Ancient Tree',
        description: 'A massive ancient tree.',
        type: 'o',
        category_id: 5,
        subcategory_id: 1,
        group_type: 'OBSTACLE',
        in_store: 0,
        new_item: 0,
        width: 2,
        height: 2,
        size_x: 2,
        size_y: 2,
        build_time: 40,
        xp: 30,
        min_level: 1,
        img_name: '0737_tree4reskinart_building',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 30,
        upgrades_to: 0,
        velocity: 0,
        display_order: 33,
        building_limit_same_id: 999,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 200,
        cost_type: 'gold',
        costs: { g: 200 },
        sell_price: { g: 100 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, enabled: 1, scale: 1, demolishable: 1, bulldozable: 1 },
      },
      {
        id: 789,
        name: 'Deus Sacred Tree',
        description: 'A magical golden tree blessed by Deus.',
        type: 'o',
        category_id: 5,
        subcategory_id: 1,
        group_type: 'OBSTACLE',
        in_store: 0,
        new_item: 0,
        width: 2,
        height: 2,
        size_x: 2,
        size_y: 2,
        build_time: 60,
        xp: 50,
        min_level: 1,
        img_name: '0789_treedeus1reskinart_building',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 50,
        upgrades_to: 0,
        velocity: 0,
        display_order: 34,
        building_limit_same_id: 999,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 300,
        cost_type: 'gold',
        costs: { g: 300 },
        sell_price: { g: 150 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, enabled: 1, scale: 1, demolishable: 1, bulldozable: 1 },
      },
      {
        id: 729,
        name: 'Granite Boulder',
        description: 'A heavy boulder.',
        type: 'o',
        category_id: 5,
        subcategory_id: 1,
        group_type: 'OBSTACLE',
        in_store: 0,
        new_item: 0,
        width: 2,
        height: 2,
        size_x: 2,
        size_y: 2,
        build_time: 30,
        xp: 25,
        min_level: 1,
        img_name: '0729_stone1reskinart_building',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 25,
        upgrades_to: 0,
        velocity: 0,
        display_order: 35,
        building_limit_same_id: 999,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 150,
        cost_type: 'gold',
        costs: { g: 150 },
        sell_price: { g: 75 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, enabled: 1, scale: 1, demolishable: 1, bulldozable: 1 },
      },
      {
        id: 730,
        name: 'Jagged Rock Pile',
        description: 'A cluster of sharp rocks.',
        type: 'o',
        category_id: 5,
        subcategory_id: 1,
        group_type: 'OBSTACLE',
        in_store: 0,
        new_item: 0,
        width: 2,
        height: 2,
        size_x: 2,
        size_y: 2,
        build_time: 45,
        xp: 35,
        min_level: 1,
        img_name: '0730_stone2reskinart_building',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 35,
        upgrades_to: 0,
        velocity: 0,
        display_order: 36,
        building_limit_same_id: 999,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 250,
        cost_type: 'gold',
        costs: { g: 250 },
        sell_price: { g: 125 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, enabled: 1, scale: 1, demolishable: 1, bulldozable: 1 },
      },
      // Additional verified S3 clearable obstacles & special buildings
      {
        id: 731,
        name: 'Mossy Boulder',
        description: 'An ancient mossy rock formation.',
        type: 'o',
        category_id: 5,
        subcategory_id: 1,
        group_type: 'OBSTACLE',
        in_store: 0,
        new_item: 0,
        width: 2,
        height: 2,
        size_x: 2,
        size_y: 2,
        build_time: 25,
        xp: 20,
        min_level: 1,
        img_name: '0731_stone3reskinart_building',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 20,
        upgrades_to: 0,
        velocity: 0,
        display_order: 37,
        building_limit_same_id: 999,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 120,
        cost_type: 'gold',
        costs: { g: 120 },
        sell_price: { g: 60 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, enabled: 1, scale: 1, demolishable: 1, bulldozable: 1 },
      },
      {
        id: 732,
        name: 'Crystal Spire Rock',
        description: 'A sharp rock laced with glowing minerals.',
        type: 'o',
        category_id: 5,
        subcategory_id: 1,
        group_type: 'OBSTACLE',
        in_store: 0,
        new_item: 0,
        width: 2,
        height: 2,
        size_x: 2,
        size_y: 2,
        build_time: 35,
        xp: 30,
        min_level: 1,
        img_name: '0732_stone4reskinart_building',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 30,
        upgrades_to: 0,
        velocity: 0,
        display_order: 38,
        building_limit_same_id: 999,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 220,
        cost_type: 'gold',
        costs: { g: 220 },
        sell_price: { g: 110 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, enabled: 1, scale: 1, demolishable: 1, bulldozable: 1 },
      },
      {
        id: 733,
        name: 'Ancient Stone Cairn',
        description: 'A weathered stone monument blocking expansion.',
        type: 'o',
        category_id: 5,
        subcategory_id: 1,
        group_type: 'OBSTACLE',
        in_store: 0,
        new_item: 0,
        width: 2,
        height: 2,
        size_x: 2,
        size_y: 2,
        build_time: 50,
        xp: 45,
        min_level: 1,
        img_name: '0733_stone5reskinart_building',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 45,
        upgrades_to: 0,
        velocity: 0,
        display_order: 39,
        building_limit_same_id: 999,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 350,
        cost_type: 'gold',
        costs: { g: 350 },
        sell_price: { g: 175 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, enabled: 1, scale: 1, demolishable: 1, bulldozable: 1 },
      },
      {
        id: 790,
        name: 'Deus Emerald Tree',
        description: 'A vibrant sacred tree with emerald leaves.',
        type: 'o',
        category_id: 5,
        subcategory_id: 1,
        group_type: 'OBSTACLE',
        in_store: 0,
        new_item: 0,
        width: 2,
        height: 2,
        size_x: 2,
        size_y: 2,
        build_time: 70,
        xp: 60,
        min_level: 1,
        img_name: '0790_treedeus2reskinart_building',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 60,
        upgrades_to: 0,
        velocity: 0,
        display_order: 40,
        building_limit_same_id: 999,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 400,
        cost_type: 'gold',
        costs: { g: 400 },
        sell_price: { g: 200 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, enabled: 1, scale: 1, demolishable: 1, bulldozable: 1 },
      },
      {
        id: 791,
        name: 'Deus Starlight Tree',
        description: 'A rare luminous tree gifted by Deus.',
        type: 'o',
        category_id: 5,
        subcategory_id: 1,
        group_type: 'OBSTACLE',
        in_store: 0,
        new_item: 0,
        width: 2,
        height: 2,
        size_x: 2,
        size_y: 2,
        build_time: 90,
        xp: 75,
        min_level: 1,
        img_name: '0791_treedeus3reskinart_building',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 75,
        upgrades_to: 0,
        velocity: 0,
        display_order: 41,
        building_limit_same_id: 999,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 600,
        cost_type: 'gold',
        costs: { g: 600 },
        sell_price: { g: 300 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 1, enabled: 1, scale: 1, demolishable: 1, bulldozable: 1 },
      },
      {
        id: 22,
        name: 'Training Center',
        description: 'Train your dragons to unlock stronger attacks.',
        type: 'b',
        category_id: 1,
        subcategory_id: 1,
        group_type: 'BUILDING',
        in_store: 1,
        new_item: 0,
        width: 4,
        height: 4,
        size_x: 4,
        size_y: 4,
        build_time: 45,
        xp: 200,
        min_level: 7,
        img_name: '0022_training_center',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 0,
        upgrades_to: 0,
        velocity: 0,
        display_order: 6,
        building_limit_same_id: 1,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 15000,
        cost_type: 'gold',
        costs: { g: 15000 },
        sell_price: { g: 7500 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: 7, enabled: 1, scale: 1 },
      },
      // ==========================================
      // DECORATIONS ACROSS LEVELS (VERIFIED S3)
      // ==========================================
      ...(
        [
          { id: 801, name: 'Garden Bush', desc: 'A tidy green hedge for your island.', img: '0734_treebush1reskinart_building', sz: 1, minLvl: 1, cost: 100, xp: 10 },
          { id: 802, name: 'Stone Path Marker', desc: 'A decorative mossy trail stone.', img: '0045_stone_1', sz: 1, minLvl: 1, cost: 150, xp: 15 },
          { id: 803, name: 'Blooming Shrub', desc: 'Adds bright petals to any corner.', img: '0735_treebush2reskinart_building', sz: 1, minLvl: 2, cost: 250, xp: 20 },
          { id: 804, name: 'Carved Island Rock', desc: 'Hand-shaped rock accent.', img: '0046_stone_2', sz: 2, minLvl: 2, cost: 400, xp: 30 },
          { id: 805, name: 'Royal Fountain', desc: 'An ornate marble fountain flowing with clear water.', img: '0059_fountain', sz: 2, minLvl: 3, cost: 1200, xp: 60 },
          { id: 806, name: 'Runed Monolith', desc: 'A decorative stone pillar.', img: '0047_stone_3', sz: 2, minLvl: 3, cost: 750, xp: 45 },
          { id: 807, name: 'Whispering Pine', desc: 'Tall ornamental pine tree.', img: '0049_tree_2', sz: 2, minLvl: 4, cost: 900, xp: 50 },
          { id: 808, name: 'Ancient Oak', desc: 'A grand shaded oak for dragon paths.', img: '0050_tree_3', sz: 2, minLvl: 4, cost: 1500, xp: 75 },
          { id: 809, name: 'Granite Cairn', desc: 'Balanced stone sculpture.', img: '0076_stone_4', sz: 2, minLvl: 5, cost: 1800, xp: 90 },
          { id: 810, name: 'Emerald Canopy', desc: 'Ornamental lush forest tree.', img: '0736_tree3reskinart_building', sz: 2, minLvl: 5, cost: 2200, xp: 100 },
          { id: 811, name: 'Mossy Relic Stone', desc: 'Ancient mossy garden centerpiece.', img: '0731_stone3reskinart_building', sz: 2, minLvl: 6, cost: 3000, xp: 120 },
          { id: 812, name: 'Elder Sanctuary Tree', desc: 'Majestic golden-green sanctuary tree.', img: '0737_tree4reskinart_building', sz: 2, minLvl: 6, cost: 3500, xp: 140 },
          { id: 813, name: 'Mineral Spire', desc: 'Decorative crystal-studded boulder.', img: '0732_stone4reskinart_building', sz: 2, minLvl: 8, cost: 5000, xp: 180 },
          { id: 814, name: 'Deus Golden Tree', desc: 'Sacred tree shimmering in sunlight.', img: '0789_treedeus1reskinart_building', sz: 2, minLvl: 8, cost: 7500, xp: 240 },
          { id: 815, name: 'Imperial Stone Shrine', desc: 'Tall carved monument for high-level islands.', img: '0733_stone5reskinart_building', sz: 2, minLvl: 10, cost: 10000, xp: 300 },
          { id: 816, name: 'Deus Emerald Tree', desc: 'Rare emerald-crowned centerpiece tree.', img: '0790_treedeus2reskinart_building', sz: 2, minLvl: 10, cost: 12500, xp: 350 },
          { id: 817, name: 'Deus Starlight Tree', desc: 'Radiant collector tree for master islands.', img: '0791_treedeus3reskinart_building', sz: 2, minLvl: 12, cost: 18000, xp: 450 },
        ] as const
      ).map((d, idx) => ({
        id: d.id,
        name: d.name,
        description: d.desc,
        type: 'd',
        category_id: 4,
        subcategory_id: 1,
        group_type: 'DECO',
        in_store: 1,
        new_item: 0,
        width: d.sz,
        height: d.sz,
        size_x: d.sz,
        size_y: d.sz,
        build_time: 0,
        xp: d.xp,
        min_level: d.minLvl,
        img_name: d.img,
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 0,
        upgrades_to: 0,
        velocity: 0,
        display_order: 50 + idx,
        building_limit_same_id: 99,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: d.cost,
        cost_type: 'gold',
        costs: { g: d.cost },
        sell_price: { g: Math.floor(d.cost / 2) },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { unlock_level: d.minLvl, enabled: 1, scale: 1 },
      })),

      // ==========================================
      // EXPANSION TILE DUMMY ITEM
      // ==========================================
      {
        id: 54,
        name: 'Island Expansion',
        description: 'Expand your island.',
        type: '',
        category_id: 8,
        subcategory_id: 0,
        group_type: 'ATREZZO',
        in_store: 0,
        new_item: 0,
        width: 1,
        height: 1,
        size_x: 1,
        size_y: 1,
        build_time: 0,
        xp: 0,
        min_level: 1,
        img_name: 'forSaleElem',
        activation: 0,
        collect: 0,
        collect_type: 'g',
        collect_xp: 0,
        upgrades_to: 0,
        velocity: 0,
        display_order: 99,
        building_limit_same_id: 999,
        element_type: 'e',
        cash: 0,
        gid: 0,
        cost: 0,
        cost_type: 'gold',
        costs: { g: 0 },
        sell_price: { g: 0 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        properties: { walkable: 1, enabled: 1, scale: 1 },
      },

      // ==========================================
      // DRAGONS
      // ==========================================
      {
        id: 1011,
        name: 'Terra Dragon',
        description: 'A sturdy earth dragon.',
        type: 'u',
        category_id: 7,
        subcategory_id: 1,
        category: 1,
        group_type: 'DRAGON',
        dragon_rarity: 'C',
        attributes: ['e'],
        elements: ['earth'],
        element_type: 'e',
        lvl: 1,
        difficulty: 1,
        seeds_to_summon: 100,
        hatching_time: 15,
        breeding_time: 15,
        starting_coins: 100,
        coins_added: 10,
        breedable: 1,
        can_breed: 1,
        deity_breeding: 0,
        flying_level: 0,
        swim: 0,
        attacks: [1, 2, 3, 4],
        trainable_attacks: [1, 2, 3, 4],
        unitChainPointer: null,
        in_store: 1,
        new_item: 0,
        width: 1,
        height: 1,
        cost: 100,
        cost_type: 'gold',
        costs: { g: 100 },
        sell_price: { g: 50 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        income: 12,
        collect: 12,
        collect_type: 'g',
        collect_xp: 0,
        activation: 0,
        build_time: 15,
        xp: 10,
        upgrades_to: 0,
        velocity: 2,
        display_order: 1,
        building_limit_same_id: 99,
        cash: 0,
        gid: 0,
        min_level: 1,
        upgrade_levels: [4, 7],
        img_name: '1011_dragon_earth_a',
        properties: {},
      },
      {
        id: 1020,
        name: 'Flame Dragon',
        description: 'A fiery dragon.',
        type: 'u',
        category_id: 7,
        subcategory_id: 1,
        category: 1,
        group_type: 'DRAGON',
        dragon_rarity: 'C',
        attributes: ['f'],
        elements: ['fire'],
        element_type: 'f',
        lvl: 1,
        difficulty: 1,
        seeds_to_summon: 100,
        hatching_time: 30,
        breeding_time: 30,
        starting_coins: 100,
        coins_added: 12,
        breedable: 1,
        can_breed: 1,
        deity_breeding: 0,
        flying_level: 0,
        swim: 0,
        attacks: [1, 2, 3, 4],
        trainable_attacks: [1, 2, 3, 4],
        unitChainPointer: null,
        in_store: 1,
        new_item: 0,
        width: 1,
        height: 1,
        cost: 250,
        cost_type: 'gold',
        costs: { g: 250 },
        sell_price: { g: 125 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        income: 18,
        collect: 18,
        collect_type: 'g',
        collect_xp: 0,
        activation: 0,
        build_time: 30,
        xp: 20,
        upgrades_to: 0,
        velocity: 2,
        display_order: 2,
        building_limit_same_id: 99,
        cash: 0,
        gid: 0,
        min_level: 1,
        upgrade_levels: [4, 7],
        img_name: '1020_dragon_fire_a',
        properties: {},
      },
      {
        id: 1033,
        name: 'Sea Dragon',
        description: 'A water dragon.',
        type: 'u',
        category_id: 7,
        subcategory_id: 1,
        category: 1,
        group_type: 'DRAGON',
        dragon_rarity: 'C',
        attributes: ['w'],
        elements: ['water'],
        element_type: 'w',
        lvl: 1,
        difficulty: 1,
        seeds_to_summon: 100,
        hatching_time: 60,
        breeding_time: 60,
        starting_coins: 120,
        coins_added: 15,
        breedable: 1,
        can_breed: 1,
        deity_breeding: 0,
        flying_level: 0,
        swim: 1,
        attacks: [1, 2, 3, 4],
        trainable_attacks: [1, 2, 3, 4],
        unitChainPointer: null,
        in_store: 1,
        new_item: 0,
        width: 1,
        height: 1,
        cost: 500,
        cost_type: 'gold',
        costs: { g: 500 },
        sell_price: { g: 250 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        income: 24,
        collect: 24,
        collect_type: 'g',
        collect_xp: 0,
        activation: 0,
        build_time: 60,
        xp: 30,
        upgrades_to: 0,
        velocity: 2,
        display_order: 3,
        building_limit_same_id: 99,
        cash: 0,
        gid: 0,
        min_level: 1,
        upgrade_levels: [4, 7],
        img_name: '1033_dragon_water_a',
        properties: {},
      },
      {
        id: 1031,
        name: 'Electric Dragon',
        description: 'A spark-filled lightning dragon.',
        type: 'u',
        category_id: 7,
        subcategory_id: 1,
        category: 1,
        group_type: 'DRAGON',
        dragon_rarity: 'C',
        attributes: ['el'],
        elements: ['electric'],
        element_type: 'el',
        lvl: 1,
        difficulty: 1,
        seeds_to_summon: 100,
        hatching_time: 120,
        breeding_time: 120,
        starting_coins: 180,
        coins_added: 20,
        breedable: 1,
        can_breed: 1,
        deity_breeding: 0,
        flying_level: 0,
        swim: 0,
        attacks: [1, 2, 3, 4],
        trainable_attacks: [1, 2, 3, 4],
        unitChainPointer: null,
        in_store: 1,
        new_item: 0,
        width: 1,
        height: 1,
        cost: 1500,
        cost_type: 'gold',
        costs: { g: 1500 },
        sell_price: { g: 750 },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        income: 36,
        collect: 36,
        collect_type: 'g',
        collect_xp: 0,
        activation: 0,
        build_time: 120,
        xp: 50,
        upgrades_to: 0,
        velocity: 2,
        display_order: 4,
        building_limit_same_id: 99,
        cash: 0,
        gid: 0,
        min_level: 3,
        upgrade_levels: [4, 7],
        img_name: '1031_dragon_electric_b',
        properties: {},
      },
      ...[
        { id: 1000, name: 'Nature Dragon', attrs: ['p'], img: '1000_dragon_plant_b', cost: 2500, time: 180, income: 40, minLv: 4 },
        { id: 1003, name: 'Gummy Dragon', attrs: ['p', 'el'], img: '1003_dragon_gummy_b', cost: 15000, time: 300, income: 75, minLv: 5 },
        { id: 1010, name: 'Star Dragon', attrs: ['e', 'el'], img: '1010_dragon_star_b', cost: 10000, time: 180, income: 60, minLv: 4 },
        { id: 1012, name: 'Flaming Rock Dragon', attrs: ['e', 'f'], img: '1012_dragon_flaming_rock_a', cost: 2000, time: 60, income: 42, minLv: 1 },
        { id: 1013, name: 'Armadillo Dragon', attrs: ['e', 'm'], img: '1013_dragon_armadillo', cost: 12000, time: 240, income: 68, minLv: 6 },
        { id: 1014, name: 'Cloud Dragon', attrs: ['f', 'w'], img: '1014_dragon_cloud_a', cost: 4000, time: 90, income: 48, minLv: 2 },
        { id: 1015, name: 'Laser Dragon', attrs: ['el', 'f'], img: '1015_dragon_laser_b', cost: 6000, time: 120, income: 54, minLv: 3 },
        { id: 1016, name: 'Mud Dragon', attrs: ['e', 'w'], img: '1016_dragon_mud_a', cost: 3500, time: 90, income: 46, minLv: 2 },
        { id: 1017, name: 'Nenufar Dragon', attrs: ['w', 'p'], img: '1017_dragon_nenufar_a', cost: 8000, time: 180, income: 58, minLv: 4 },
        { id: 1021, name: 'Neon Dragon', attrs: ['el', 'd'], img: '1021_dragon_neon_b', cost: 14000, time: 240, income: 72, minLv: 6 },
        { id: 1023, name: 'Cool Fire Dragon', attrs: ['f', 'i'], img: '1023_dragon_cool_fire_a', cost: 18000, time: 300, income: 82, minLv: 6 },
        { id: 1024, name: 'Medieval Dragon', attrs: ['f', 'm'], img: '1024_dragon_medieval_b', cost: 16000, time: 240, income: 76, minLv: 6 },
        { id: 1025, name: 'Penguin Dragon', attrs: ['w', 'i'], img: '1025_dragon_penguin_a', cost: 11000, time: 200, income: 64, minLv: 5 },
        { id: 1026, name: 'Ice Dragon', attrs: ['i'], img: '1026_dragon_ice_b', cost: 5000, time: 150, income: 50, minLv: 5 },
        { id: 1029, name: 'Fluorescent Dragon', attrs: ['el', 'i'], img: '1029_dragon_fluorescent_b', cost: 13000, time: 240, income: 66, minLv: 5 },
        { id: 1032, name: 'Battery Dragon', attrs: ['el', 'm'], img: '1032_dragon_battery_b', cost: 15000, time: 240, income: 74, minLv: 6 },
        { id: 1039, name: 'Metal Dragon', attrs: ['m'], img: '1039_dragon_metal_b', cost: 8000, time: 180, income: 62, minLv: 6 },
        { id: 1040, name: 'Dark Dragon', attrs: ['d'], img: '1040_dragon_dark_b', cost: 12000, time: 200, income: 70, minLv: 7 },
        { id: 1046, name: 'Blizzard Dragon', attrs: ['f', 'w'], img: '1046_dragon_blizzard_b', cost: 5000, time: 120, income: 52, minLv: 3 },
        { id: 1049, name: 'Soccer Dragon', attrs: ['f', 'i'], img: '1049_dragon_soccer_a', cost: 20000, time: 300, income: 88, minLv: 6 },
        { id: 1059, name: 'Storm Dragon', attrs: ['w', 'el'], img: '1059_dragon_storm_a', cost: 9000, time: 150, income: 60, minLv: 4 },
      ].map((d, idx) => ({
        id: d.id,
        name: d.name,
        description: `${d.name} bred from compatible elemental parents.`,
        type: 'u',
        category_id: 7,
        subcategory_id: 1,
        category: 1,
        group_type: 'DRAGON',
        dragon_rarity: d.attrs.length > 1 ? 'R' : 'C',
        attributes: d.attrs,
        elements: d.attrs,
        element_type: d.attrs[0],
        lvl: 1,
        difficulty: 1,
        seeds_to_summon: 100,
        hatching_time: d.time,
        breeding_time: d.time,
        starting_coins: 150,
        coins_added: 20,
        breedable: 1,
        can_breed: 1,
        deity_breeding: 0,
        flying_level: 0,
        swim: d.attrs.includes('w') ? 1 : 0,
        attacks: [1, 2, 3, 4],
        trainable_attacks: [1, 2, 3, 4],
        unitChainPointer: null,
        in_store: 1,
        new_item: 0,
        width: 1,
        height: 1,
        cost: d.cost,
        cost_type: 'gold',
        costs: { g: d.cost },
        sell_price: { g: Math.floor(d.cost / 2) },
        costs_array: [],
        sell_price_array: [],
        multiple_costs: [],
        multiple_sell_prices: [],
        multiple_xp: [],
        multiple_build_time: [],
        income: d.income,
        collect: d.income,
        collect_type: 'g',
        collect_xp: 0,
        activation: 0,
        build_time: d.time,
        xp: 40,
        upgrades_to: 0,
        velocity: 2,
        display_order: 10 + idx,
        building_limit_same_id: 99,
        cash: 0,
        gid: 0,
        min_level: d.minLv,
        upgrade_levels: [4, 7],
        img_name: d.img,
        properties: {},
      })),
    ],
    expansions_config: {
      parameters: [],
      // All 8 official Dragon City islands with aligned Stage3D canvas coordinates
      islands: [
        {
          id: 1,
          cost: 0,
          initial_expansion_id: 1,
          tid_name: 'tid_island_1',
          name_mobile: 'Starter Island',
          name_canvas: 'Starter Island',
          position_canvas: [22, -18],
          price_canvas: null,
          popup_background: '',
          popup_description: '',
          min_level: 1,
          product_id_canvas: '',
        },
        {
          id: 2,
          cost: 0,
          initial_expansion_id: 10,
          tid_name: 'tid_island_2',
          name_mobile: 'Lava Island',
          name_canvas: 'Lava Island',
          position_canvas: [735, -580],
          price_canvas: null,
          popup_background: '',
          popup_description: '',
          min_level: 1,
          product_id_canvas: '',
        },
        {
          id: 3,
          cost: 0,
          initial_expansion_id: 33,
          tid_name: 'tid_island_3',
          name_mobile: 'Ice Island',
          name_canvas: 'Ice Island',
          position_canvas: [1386, -50],
          price_canvas: null,
          popup_background: '',
          popup_description: '',
          min_level: 1,
          product_id_canvas: '',
        },
        {
          id: 4,
          cost: 0,
          initial_expansion_id: 49,
          tid_name: 'tid_island_4',
          name_mobile: 'Desert Island',
          name_canvas: 'Desert Island',
          position_canvas: [755, 485],
          price_canvas: null,
          popup_background: '',
          popup_description: '',
          min_level: 1,
          product_id_canvas: '',
        },
        {
          id: 5,
          cost: 0,
          initial_expansion_id: 65,
          tid_name: 'tid_island_5',
          name_mobile: 'Skull Island',
          name_canvas: 'Skull Island',
          position_canvas: [1235, 695],
          price_canvas: null,
          popup_background: '',
          popup_description: '',
          min_level: 1,
          product_id_canvas: '',
        },
        {
          id: 6,
          cost: 0,
          initial_expansion_id: 81,
          tid_name: 'tid_island_6',
          name_mobile: 'Moon Island',
          name_canvas: 'Moon Island',
          position_canvas: [2220, 420],
          price_canvas: null,
          popup_background: '',
          popup_description: '',
          min_level: 1,
          product_id_canvas: '',
        },
        {
          id: 7,
          cost: 0,
          initial_expansion_id: 97,
          tid_name: 'tid_island_7',
          name_mobile: 'Future Island',
          name_canvas: 'Future Island',
          position_canvas: [619, 1194],
          price_canvas: null,
          popup_background: '',
          popup_description: '',
          min_level: 1,
          product_id_canvas: '',
        },
        {
          id: 8,
          cost: 0,
          initial_expansion_id: 113,
          tid_name: 'tid_island_8',
          name_mobile: 'Rune Island',
          name_canvas: 'Rune Island',
          position_canvas: [-182, 852],
          price_canvas: null,
          popup_background: '',
          popup_description: '',
          min_level: 1,
          product_id_canvas: '',
        },
      ],
      premium_island_gifts: [],
    },
    // 10x10 expansion blocks matching Base_sec_5.1.1.swf (8p.6$a = 10)
    expansions: EXPANSION_BLOCKS,
    expansion_prices: EXPANSION_PRICES,
    subcategories: [],
    skills: [],
    findable_items: [],
    opposite_elements: {},
    special_offers: [],
    treasure_discounts: [],
    treasure_items: [],
    icon_config: [
      'NPP',
      'calendarGift',
      'cross',
      'crossAndroid',
      'crossDCM',
      'crossIOS',
      'dailyClassic',
      'dailyRequest',
      'dcp_offer',
      'dragonCardPacks',
      'dragonCards',
      'fbPromo',
      'firstCalendar',
      'goalIcon',
      'kompu',
      'like',
      'monday',
      'news',
      'offerDiscount',
      'payerMultiplierIcon',
      'specialOffer',
      'tid_grid_islands_hud_icon_offer',
      'totalTournament',
      'treasure',
      'video',
      'viralOffer',
      'welcomeBackCalendar',
      'windows',
    ].map((id) => ({
      id,
      active: id === 'goalIcon' ? 1 : 0,
      priority: id === 'goalIcon' ? 1 : 0,
      icon_name: id,
    })),
    request_config: {},
    gems_invite_friends: [],
    translation_goals: [
      { id: 1, name: 'Collect Gold', description: 'Collect gold from your dragons in their habitats.' },
      { id: 2, name: 'Feed a Dragon', description: 'Feed any of your dragons to level them up and increase strength.' },
      { id: 3, name: 'Grow Food', description: 'Grow fresh dragon food at your food farm.' },
      { id: 4, name: 'Breed Dragons', description: 'Breed two dragons in the Breeding Mountain to discover new species.' },
      { id: 5, name: 'Clear an Obstacle', description: 'Clear trees, rocks, or bushes to make more room on your island.' },
      { id: 6, name: 'Upgrade Habitat', description: 'Upgrade a habitat to house more dragons and store more gold.' },
    ],
    neighbor_assists: [],
    map_prices: [],
    social_items: [],
    popup_priority: {
      popups: [],
      params: [{ key: 'max_popups', value: 0 }],
    },
    alien_positions: [],
    collect_game: [],
    collect_game_i18n: [],
    collect_game_probabilities: {},
    collect_game_quests: [],
    collect_game_items: [],
    collect_game_item_containers: [],
    dragon_card_prizes: [],
    offer_discount: [],
    deus_vault: {},
    dragon_feed_costs: DRAGON_FEED_COSTS,
    sale_offers: [],
    sanctuary_breeding: {
      general_config: {
        SHOW_AT_LEVEL: 99,
        ACTIVATE_AT_LEVEL: 99,
        INACTIVE_BUILDING: 1,
        PERCENT_OF_ACCUMULATED_GOLD: 0,
        GOLD_FACTOR_LEVEL: 1,
        GOLD_EXPONENT: 1,
        GOLD_MULTIPLIER: 1,
        GOLD_COEFICIENT: 1,
        GOLD_DIVISOR: 1,
      },
      upgrades_config: [],
    },
    levelup_feeds_reward: [],
    island_tournament: {
      tournament: {
        start_time: 0,
        duration: 0,
        platforms: [],
        data: {},
      },
      top_rewards: [],
      tier_rewards: [],
      energy_packs: [],
      streak_series: [{ id: 1, wins_streak: 1, multiplier: 1 }],
      wins_streak: [],
      variables: {
        ENABLED: 0,
        MIN_LEVEL: 99,
        BASE_POINTS_PER_WIN: 10,
        READ_ONLY_DURATION: 0,
        ENERGY_COST: 1,
        ENERGY_BOOST_COST: 5,
        MAX_ENERGY: 5,
        ENERGY_RECOVERY_TIME: 3600,
        BOOST: 1,
        TOP_PLAYERS_SHOWN: 10,
        TIER_REWARD_MULTIPLIERS: [],
        ENERGY_GIFT_COOLDOWN: 3600,
      },
    },
    viral_offers: [],
    daily_requests_reward: [],
    calendar_gift: {},
    tomato_tree: {},
    first_days_calendar: [],
    wizards: { buildings: [] },
    guardian_dragons: {
      towers: [],
      tower_parts: [],
      tower_part_pieces: [],
      quests: [],
      powers: [],
    },
    cumulative_calendar: {
      calendars: [],
      days: [],
      cumulative_rewards: [],
      strings: [],
    },
    chests: { chests: [] },
    max_dragon_levels: {
      max_levels_by_grade: [0, 1, 2, 3, 4, 5].map((grade) => ({ grade, max_level: 40 })),
    },
    grid_island: {
      islands: [],
      currencies: [],
      episodes: [],
      encounters: [],
      enemies: [],
      actions: [],
      squares: [],
      decorations: [],
    },
    dragon_tournaments: {
      parameters: [
        { name: 'ENEMY_TARGET_LEVEL_PER_STRENGTH', value: Array.from({ length: 101 }, () => 1) },
        { name: 'DIFFICULTIES', value: [] },
        { name: 'DIFFICULTY_MODIFIER', value: 0 },
        { name: 'DRAGON_LEVEL_THRESHOLD_PERCENT', value: 0 },
      ],
      tournaments: [],
      matches: [],
      difficulties: [],
    },
    spritesheet_versioning: {
      dragons: [
        { name: '1000_dragon_plant_b_1', linkage: '1000_dragon_plant_b_1', breathe: 32, walk: 44, special1: 295 },
        { name: '1000_dragon_plant_b_2', linkage: '1000_dragon_plant_b_2', breathe: 251, walk: 36, special1: 475 },
        { name: '1000_dragon_plant_b_3', linkage: '1000_dragon_plant_b_3', breathe: 348, walk: 32 },
        { name: '1003_dragon_gummy_b_1', linkage: '1003_dragon_gummy_b_1', breathe: 41, fly: 48, special1: 367 },
        { name: '1003_dragon_gummy_b_2', linkage: '1003_dragon_gummy_b_2', breathe: 48, fly: 48 },
        { name: '1003_dragon_gummy_b_3', linkage: '1003_dragon_gummy_b_3', breathe: 50, fly: 48 },
        { name: '1010_dragon_star_b_1', linkage: '1010_dragon_star_b_1', breathe: 42, fly: 63, special1: 400 },
        { name: '1010_dragon_star_b_2', linkage: '1010_dragon_star_b_2', breathe: 315, fly: 64, special1: 444 },
        { name: '1010_dragon_star_b_3', linkage: '1010_dragon_star_b_3', breathe: 315, fly: 64 },
        { name: '1011_dragon_earth_a_1', linkage: '1011_dragon_earth_a_1', breathe: 54, walk: 25, special1: 269, special2: 151 },
        { name: '1011_dragon_earth_a_2', linkage: '1011_dragon_earth_a_2', breathe: 40, walk: 33, special1: 149, special2: 242 },
        { name: '1011_dragon_earth_a_3', linkage: '1011_dragon_earth_a_3', breathe: 65, walk: 42 },
        { name: '1012_dragon_flaming_rock_a_1', linkage: '1012_dragon_flaming_rock_a_1', breathe: 54, walk: 25, special1: 163, special2: 38 },
        { name: '1012_dragon_flaming_rock_a_2', linkage: '1012_dragon_flaming_rock_a_2', breathe: 42, walk: 33, special1: 149, special2: 61 },
        { name: '1012_dragon_flaming_rock_a_3', linkage: '1012_dragon_flaming_rock_a_3', breathe: 33, walk: 42, special1: 332 },
        { name: '1013_dragon_armadillo_1', linkage: '1013_dragon_armadillo_1', breathe: 46, walk: 34, special1: 180, special2: 401 },
        { name: '1013_dragon_armadillo_2', linkage: '1013_dragon_armadillo_2', breathe: 210, walk: 36, special1: 227, special2: 454 },
        { name: '1013_dragon_armadillo_3', linkage: '1013_dragon_armadillo_3', breathe: 54, walk: 46, special1: 265 },
        { name: '1014_dragon_cloud_a_1', linkage: '1014_dragon_cloud_a_1', breathe: 43, fly: 51, special1: 344 },
        { name: '1014_dragon_cloud_a_2', linkage: '1014_dragon_cloud_a_2', breathe: 300, fly: 60 },
        { name: '1014_dragon_cloud_a_3', linkage: '1014_dragon_cloud_a_3', breathe: 230, fly: 60 },
        { name: '1015_dragon_laser_b_1', linkage: '1015_dragon_laser_b_1', breathe: 38, walk: 24, special1: 261, special2: 328 },
        { name: '1015_dragon_laser_b_2', linkage: '1015_dragon_laser_b_2', breathe: 46, fly: 15, special1: 208 },
        { name: '1015_dragon_laser_b_3', linkage: '1015_dragon_laser_b_3', breathe: 41, fly: 28, special1: 271 },
        { name: '1016_dragon_mud_a_1', linkage: '1016_dragon_mud_a_1', breathe: 68, fly: 56, special1: 303 },
        { name: '1016_dragon_mud_a_2', linkage: '1016_dragon_mud_a_2', breathe: 184, fly: 36, special1: 316 },
        { name: '1016_dragon_mud_a_3', linkage: '1016_dragon_mud_a_3', breathe: 204, fly: 37, special1: 324 },
        { name: '1017_dragon_nenufar_a_1', linkage: '1017_dragon_nenufar_a_1', breathe: 121, walk: 44 },
        { name: '1017_dragon_nenufar_a_2', linkage: '1017_dragon_nenufar_a_2', breathe: 218, walk: 37 },
        { name: '1017_dragon_nenufar_a_3', linkage: '1017_dragon_nenufar_a_3', breathe: 92, walk: 47 },
        { name: '1020_dragon_fire_a_1', linkage: '1020_dragon_fire_a_1', breathe: 38, walk: 33, special1: 67, special2: 47 },
        { name: '1020_dragon_fire_a_2', linkage: '1020_dragon_fire_a_2', breathe: 39, fly: 28, special1: 71 },
        { name: '1020_dragon_fire_a_3', linkage: '1020_dragon_fire_a_3', breathe: 40, fly: 28, special1: 90 },
        { name: '1021_dragon_neon_b_1', linkage: '1021_dragon_neon_b_1', breathe: 49, walk: 24, special1: 261, special2: 325 },
        { name: '1021_dragon_neon_b_2', linkage: '1021_dragon_neon_b_2', breathe: 148, fly: 25, special1: 219 },
        { name: '1021_dragon_neon_b_3', linkage: '1021_dragon_neon_b_3', breathe: 207, fly: 22 },
        { name: '1023_dragon_cool_fire_a_1', linkage: '1023_dragon_cool_fire_a_1', breathe: 29, walk: 33, special1: 162, special2: 47 },
        { name: '1023_dragon_cool_fire_a_2', linkage: '1023_dragon_cool_fire_a_2', breathe: 39, fly: 28, special1: 116 },
        { name: '1023_dragon_cool_fire_a_3', linkage: '1023_dragon_cool_fire_a_3', breathe: 40, fly: 28, special1: 99 },
        { name: '1024_dragon_medieval_b_1', linkage: '1024_dragon_medieval_b_1', breathe: 46, walk: 33, special1: 67, special2: 387 },
        { name: '1024_dragon_medieval_b_2', linkage: '1024_dragon_medieval_b_2', breathe: 47, fly: 28, special1: 363 },
        { name: '1024_dragon_medieval_b_3', linkage: '1024_dragon_medieval_b_3', breathe: 51, fly: 28, special1: 126 },
        { name: '1025_dragon_penguin_a_1', linkage: '1025_dragon_penguin_a_1', breathe: 40, fly: 48, special1: 114 },
        { name: '1025_dragon_penguin_a_2', linkage: '1025_dragon_penguin_a_2', breathe: 49, fly: 47, special1: 120 },
        { name: '1025_dragon_penguin_a_3', linkage: '1025_dragon_penguin_a_3', breathe: 150, fly: 56, special1: 244 },
        { name: '1026_dragon_ice_b_1', linkage: '1026_dragon_ice_b_1', breathe: 39, walk: 28, special1: 219 },
        { name: '1026_dragon_ice_b_2', linkage: '1026_dragon_ice_b_2', breathe: 40, fly: 40, special1: 262 },
        { name: '1026_dragon_ice_b_3', linkage: '1026_dragon_ice_b_3', breathe: 43, fly: 25 },
        { name: '1029_dragon_fluorescent_b_1', linkage: '1029_dragon_fluorescent_b_1', breathe: 49, walk: 24, special1: 261, special2: 298 },
        { name: '1029_dragon_fluorescent_b_2', linkage: '1029_dragon_fluorescent_b_2', breathe: 250, fly: 15, special1: 219 },
        { name: '1029_dragon_fluorescent_b_3', linkage: '1029_dragon_fluorescent_b_3', breathe: 207, fly: 28 },
        { name: '1031_dragon_electric_b_1', linkage: '1031_dragon_electric_b_1', breathe: 49, walk: 24, special1: 261, special2: 298 },
        { name: '1031_dragon_electric_b_2', linkage: '1031_dragon_electric_b_2', breathe: 250, fly: 15, special1: 219 },
        { name: '1031_dragon_electric_b_3', linkage: '1031_dragon_electric_b_3', breathe: 207, fly: 20 },
        { name: '1032_dragon_battery_b_1', linkage: '1032_dragon_battery_b_1', breathe: 41, walk: 33, special1: 599 },
        { name: '1032_dragon_battery_b_2', linkage: '1032_dragon_battery_b_2', breathe: 41, fly: 29 },
        { name: '1032_dragon_battery_b_3', linkage: '1032_dragon_battery_b_3', breathe: 33, fly: 29 },
        { name: '1033_dragon_water_a_1', linkage: '1033_dragon_water_a_1', breathe: 63, walk: 77, special1: 323, special2: 413 },
        { name: '1033_dragon_water_a_2', linkage: '1033_dragon_water_a_2', breathe: 200, walk: 45, special1: 351, special2: 412 },
        { name: '1033_dragon_water_a_3', linkage: '1033_dragon_water_a_3', breathe: 265, walk: 60, special1: 235, special2: 335 },
        { name: '1039_dragon_metal_b_1', linkage: '1039_dragon_metal_b_1', breathe: 40, walk: 28, special1: 189 },
        { name: '1039_dragon_metal_b_2', linkage: '1039_dragon_metal_b_2', breathe: 40, fly: 28, special1: 122 },
        { name: '1039_dragon_metal_b_3', linkage: '1039_dragon_metal_b_3', breathe: 40, fly: 28, special1: 93 },
        { name: '1040_dragon_dark_b_1', linkage: '1040_dragon_dark_b_1', breathe: 80, fly: 17, special1: 346 },
        { name: '1040_dragon_dark_b_2', linkage: '1040_dragon_dark_b_2', breathe: 195, fly: 29, special1: 460 },
        { name: '1040_dragon_dark_b_3', linkage: '1040_dragon_dark_b_3', breathe: 252, fly: 36 },
        { name: '1046_dragon_blizzard_b_1', linkage: '1046_dragon_blizzard_b_1', breathe: 41, fly: 31, special1: 253 },
        { name: '1046_dragon_blizzard_b_2', linkage: '1046_dragon_blizzard_b_2', breathe: 40, fly: 15, special1: 246 },
        { name: '1046_dragon_blizzard_b_3', linkage: '1046_dragon_blizzard_b_3', breathe: 41, fly: 28 },
        { name: '1049_dragon_soccer_a_1', linkage: '1049_dragon_soccer_a_1', breathe: 66, fly: 32, special1: 346 },
        { name: '1049_dragon_soccer_a_2', linkage: '1049_dragon_soccer_a_2', breathe: 40, fly: 28, special1: 202 },
        { name: '1049_dragon_soccer_a_3', linkage: '1049_dragon_soccer_a_3', breathe: 50, fly: 28 },
        { name: '1059_dragon_storm_a_1', linkage: '1059_dragon_storm_a_1', breathe: 103, fly: 51 },
        { name: '1059_dragon_storm_a_2', linkage: '1059_dragon_storm_a_2', breathe: 75, fly: 60 },
        { name: '1059_dragon_storm_a_3', linkage: '1059_dragon_storm_a_3', breathe: 105, fly: 60 },
      ],
    },
    steam_shop: {
      config: [{ value: { canvas: [0] } }, { value: 99 }],
      shops: ['building', 'decoration', 'habitat', 'dragon'].map((shop, idx) => ({
        id: idx + 1,
        shop,
        offer_groups: [],
        offer_cooldown: 3600,
        new_groups: [],
        new_cooldown: 3600,
      })),
      groups: [],
      offers: [],
    },
    heroic_races: {
      islands: [],
      lap_rewards: [],
      rewards: [],
      laps: [],
      nodes: [],
      missions: [],
      encounters: [],
      enemies: [],
      nodes_position: [],
      spin_rewards: [],
    },
    maze_island: {
      islands: [],
      paths: [],
      nodes: [],
      encounters: [],
      clouds: [],
      happy_hours: [],
      currencies: [],
      actions: [],
      enemies: [],
    },
    fog_island: { islands: [], parameters: [], rewards: [], hints: [], actions: [], currencies: [] },
    tower_island: { islands: [], parameters: [], rewards: [], hints: [], actions: [], currencies: [] },
    deus_magical_island: {
      islands: [],
      quests: [],
      advisors: [],
      missions: [],
      submissions: [],
      sets: [],
      parameters: [{ name: 'p0', value: {} }, { name: 'p1', value: [] }],
    },
    trader_island: {
      islands: [],
      quests: [],
      advisors: [],
      missions: [],
      submissions: [],
      sets: [],
      parameters: [{ name: 'p0', value: {} }, { name: 'p1', value: [] }],
    },
    event_island: { parameters: [], islands: [] },
    piggy_bank: {
      config: [],
      xp_required: [],
      parameters: [{ name: 'MIN_USER_LEVEL', value: 99 }],
      xp_rewarded: [],
      canvas_store_packs: [],
    },
    tree_of_life: {
      parameters: [],
      rarity_summon_time: [],
      dragonid_summon_time: [],
      rarity_seeds: [],
    },
    tree_of_life_recall: {
      parameters: [],
      recall_seeds: [],
      multiplier_times: [],
    },
    tree_of_life_powerup: {
      grades_by_rarity: [],
      grades_by_dragon: [],
      multiplier_times: [],
      visuals: {},
      grade_master_points: [],
    },
    tree_of_life_shop: null,
    gatcha: {
      gatchas: [],
      random_rewards: [],
      static_rewards: [],
      parameters: [],
    },
    puzzle_island: {
      parameters: [],
      islands: [],
      boards: [],
      missions: [],
      symbols: [],
      rewards: [],
    },
    special_breeding: {
      special_breeding: [],
      parameters: [],
    },
    claim_popup_rewards: { rewards: [] },
    offer_packs: [],
    greenhouse: {
      production_rates: [],
      subscriptions: [],
      parameters: [],
    },
    vip_pass: {
      packs: [],
      perks: [],
      subscriptions: [],
      parameters: [
        { name: 'ACTIVE_PLATFORMS', value: { canvas: 0 } },
        { name: 'MIN_USER_LEVEL', value: 99 },
        { name: 'REWARD_CLAIM_INTERVAL', value: 86400 },
      ],
    },
    levelup_offers: {
      offers: [],
      parameters: [],
      levelup_offers: [],
    },
    dragon_skins: {
      parameters: [{ name: 'USE_EVOLUTIONS_AS_SKINS', value: 1 }],
      dragon_skins: [],
    },
    combat_leagues: { parameters: [], leagues: [] },
    dragon_card_packs: {
      packs: [],
      config: [
        { name: 'DRAGON_CARD_PACKS_CANVAS_MIN_PLAYER_LEVEL', value: 99 },
        { name: 'DRAGON_CARD_PACKS_CANVAS_TUTORIAL_INIT_TS', value: 0 },
        { name: 'DRAGON_CARD_PACKS_CANVAS_HINTS', value: [] },
        { name: 'DRAGON_CARD_PACKS_CANVAS_ASSETS', value: {} },
      ],
      rewards: [],
    },
    speed_up: [],
    news: { canvas: [] },
    dragon_collections: {},
    dragon_book: {
      collection_numbers: [
        1000, 1003, 1010, 1011, 1012, 1013, 1014, 1015, 1016, 1017,
        1020, 1021, 1023, 1024, 1025, 1026, 1029, 1031, 1032, 1033,
        1039, 1040, 1046, 1049, 1059,
      ].map((dragon_id, idx) => ({ dragon_id, number: idx + 1 })),
    },
    images: {},
    burrow: { burrow: [] },
    welcome_back_calendar: { days: [], parameters: [] },
    canvas_cross_config: { info: [] },
    collectibles: { rewards: [] },
    breed_oposite: {},
    sounds: {},
    texts: {},
    canvas_experiments: {
      experiments: [],
      premium_hatchery: {},
      config_items: [],
    },
    dragons_black_friday_offer: [],
    flash_external_assets: [
      'DC_ExclusivePayersOffer',
      'DC_SpecialOffer',
      'DC_DragonCards',
      'DC_Calendar',
      'DC_DailyRequest',
      'DC_Kompu',
      'DC_FreeGemsPromo',
      'DC_OfferMatrix',
      'DC_WelcomeBackCalendar',
      'DC_FirstCalendar',
      'DC_DragonsTournaments',
      'DC_NewCombatLeague',
      'DC_GridIsland',
      'DC_DragonCardPacks',
      'DC_GuardianDragons2',
      'DC_GuardianDragons',
      'DC_4_0_Island',
      'DC_DeityWorld_Basti',
      'DC_DeityWorld',
      'DC_BreedingSanctuary',
    ].map((feature) => ({ feature, version: feature === 'DC_NewCombatLeague' ? 3 : 1 })),
    payment_vip_dragons: { dragons: [] },
    payment_mythical_dragons: { dragons: [] },
    progressive_island: {
      rewards: [],
      rewards_config: [],
      canvas_strings: [],
      missions: [],
      quests: [],
      islands: [
        {
          id: 1,
          claimedQuests: [],
          available_quests: [],
          building_id: 0,
          building_position: [],
          start_ts: 0,
          end_ts: 0,
          expiration_time: 0,
          min_level: 99,
          canvas_config: {
            assets_path: '',
            iconURL: '',
          },
        },
      ],
    },
    dragonarium: {
      config: [{ free_slots: 10, max_slots: 50 }],
      prices: [],
    },
    habitat_tokens: { multipliers: [] },
    farm_collect_values: { parameters: [], prices: [] },
    deity_world_parameters: {
      globals: [
        { name: 'DEITY_WORLD_ENABLED', value: 0 },
        { name: 'DEITY_WORLD_VISIBLE_MIN_LEVEL', value: 99 },
        { name: 'DEITY_WORLD_MIN_LEVEL', value: 99 },
        { name: 'DEITY_WORLD_HELPVIEW_ID', value: 0 },
        { name: 'DEITY_WORLD_HELPVIEW_INDEXES', value: [] },
        { name: 'DEITY_WORLD_MAP_SIZE', value: [10, 10] },
        { name: 'DEITY_WORLD_CENTER_ON_TILE_ON_INIT', value: [5, 5] },
        { name: 'DEITY_WORLD_TILES_POSITION', value: [] },
        { name: 'DEITY_WORLD_ZOOM', value: 1 },
        { name: 'DEITY_WORLD_PORTAL_POSITION', value: [48, 48] },
        { name: 'DEITY_WORLD_PORTAL_ID', value: 0 },
        { name: 'DEITY_WORLD_DRAGON_SCALES', value: {} },
        { name: 'DEITY_WORLD_SHARE_NEW_DRAGON_BUTTON_ENABLED', value: 0 },
        { name: 'DEITY_WORLD_HABITAT_SCALE', value: 1 },
        { name: 'DEITY_WORLD_STARTING_PLATINUM', value: 0 },
        { name: 'DEITY_WORLD_PARALLAX_BACKGROUND', value: '' },
        { name: 'DEITY_WORLD_PARALLAX_CLOUDS', value: '' },
      ],
    },
    deity_world_crystals: { crystals: [], crystal_types: [], crystal_purities: [] },
    deity_world_buildings: {
      mines: [],
      habitats: [],
      crafting: [],
      summoning: [],
      fusioning: [],
      breeding: [],
    },
    deity_world_dragons: { dragons: [] },
    localization_strings: {},
    offers: [],
    // Active starter goals with direct matching events
    goals: [
      {
        id: 1,
        name: 'Collect Gold',
        description: 'Collect gold from your habitats',
        steps: 1,
        event_type: 'collect_gold',
        target: 1,
        reward: { g: 500, xp: 50 },
        min_level: 1,
        active_on_not_fb: 1,
        prerequisite: null,
        category: 'core',
        order: 1,
      },
      {
        id: 2,
        name: 'Feed a Dragon',
        description: 'Feed any dragon to level up',
        steps: 1,
        event_type: 'feed',
        target: 1,
        reward: { g: 300, f: 100, xp: 75 },
        min_level: 1,
        active_on_not_fb: 1,
        prerequisite: null,
        category: 'core',
        order: 2,
      },
      {
        id: 3,
        name: 'Grow Food',
        description: 'Grow food in a Food Farm',
        steps: 1,
        event_type: 'harvest',
        target: 1,
        reward: { g: 250, c: 1, xp: 100 },
        min_level: 1,
        active_on_not_fb: 1,
        prerequisite: null,
        category: 'core',
        order: 3,
      },
      {
        id: 4,
        name: 'Breed Dragons',
        description: 'Breed two dragons in the Breeding Mountain',
        steps: 1,
        event_type: 'breed',
        target: 1,
        reward: { g: 1000, c: 2, xp: 150 },
        min_level: 4,
        active_on_not_fb: 1,
        prerequisite: null,
        category: 'core',
        order: 4,
      },
      {
        id: 5,
        name: 'Clear an Obstacle',
        description: 'Clear trees or rocks from your island',
        steps: 1,
        event_type: 'clean',
        target: 1,
        reward: { g: 500, xp: 100 },
        min_level: 1,
        active_on_not_fb: 1,
        prerequisite: null,
        category: 'core',
        order: 5,
      },
      {
        id: 6,
        name: 'Upgrade a Habitat',
        description: 'Upgrade your Terra Habitat to Level 2',
        steps: 1,
        event_type: 'upgrade',
        target: 1,
        reward: { g: 1500, c: 2, xp: 200 },
        min_level: 2,
        active_on_not_fb: 1,
        prerequisite: null,
        category: 'core',
        order: 6,
      },
    ],
    attacks: [],
    reward_system: {},
    rewards_config: [],
  };
}

export function applyTranslationOverrides(raw: unknown): unknown {
  if (!Array.isArray(raw)) {
    return raw;
  }
  const items = (buildGameConfigPayload('5.1.1').items as Array<{
    id: number;
    name?: string;
    description?: string;
    group_type?: string;
  }>) ?? [];
  const overrides = new Map<string, string>();
  for (const item of items) {
    if (item.group_type === 'DECO' || item.group_type === 'OBSTACLE') {
      if (item.name) overrides.set(`tid_building_${item.id}_name`, item.name);
      if (item.description) overrides.set(`tid_building_${item.id}_description`, item.description);
    }
  }
  const islandNames: Record<string, string> = {
    tid_island_1: 'Starter Island',
    tid_island_2: 'Lava Island',
    tid_island_3: 'Ice Island',
    tid_island_4: 'Desert Island',
    tid_island_5: 'Skull Island',
    tid_island_6: 'Moon Island',
    tid_island_7: 'Future Island',
    tid_island_8: 'Rune Island',
  };
  for (const [k, v] of Object.entries(islandNames)) {
    overrides.set(k, v);
  }
  const seen = new Set<string>();
  const patched = raw.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return entry;
    }
    const obj = entry as Record<string, unknown>;
    const keys = Object.keys(obj);
    if (keys.length === 1 && overrides.has(keys[0])) {
      seen.add(keys[0]);
      return { [keys[0]]: overrides.get(keys[0]) };
    }
    return entry;
  });
  for (const [k, v] of overrides.entries()) {
    if (!seen.has(k)) {
      patched.push({ [k]: v });
    }
  }
  return patched;
}

export function buildActiveGoals(state: PlayerState): unknown[] {
  const allGoals = (buildGameConfigPayload('5.1.1').goals as Array<Record<string, unknown>>) ?? [];
  const completed = new Set(state.completedGoals ?? []);
  return allGoals.filter((g) => !completed.has(Number(g.id)) && Number(g.min_level ?? 1) <= state.level);
}

export function buildPlayerInfoPayload(state: PlayerState): Record<string, unknown> {
  const now = Math.floor(Date.now() / 1000);
  const profile = {
    pid: state.pid,
    fbid: state.pid,
    name: state.name,
    pic: '',
    pic_square: '',
    xp: state.xp,
    level: Math.min(MAX_PLAYER_LEVEL, Math.max(1, state.level)),
    gold: state.gold,
    cash: state.cash,
    food: state.food,
    pvpLevel: state.pvpLevel,
    world_id: 1,
    country: 'US',
    race: 'h',
    skin: '',
    tsReg: now - 86400 * 30,
    tsLogged: now,
    completed_tutorial: 1,
  };

  const hatcheryBuilding = state.items.find((i) => i.item_id === 1 || i.item_id === 55 || i.item_id === 56 || i.item_id === 57 || i.item_id === 288);
  const hatcheryUid = hatcheryBuilding?.id ?? 1;
  let hatcherySlotIdx = 0;
  const DRAGON_NICKNAMES: Record<number, string> = {
    1000: 'Leaf',
    1003: 'Gummy',
    1010: 'Star',
    1011: 'Rocky',
    1012: 'Flaming Rock',
    1013: 'Armadillo',
    1014: 'Cloud',
    1015: 'Laser',
    1016: 'Mud',
    1017: 'Nenufar',
    1020: 'Blaze',
    1021: 'Neon',
    1023: 'Cool Fire',
    1024: 'Medieval',
    1025: 'Penguin',
    1026: 'Ice',
    1029: 'Fluorescent',
    1031: 'Sparky',
    1032: 'Battery',
    1033: 'Splash',
    1039: 'Metal',
    1040: 'Dark',
    1046: 'Blizzard',
    1049: 'Soccer',
    1059: 'Storm',
  };
  const dragonsList = (state.dragons ?? STARTER_DRAGONS).map((d) => {
    const habId = d.in_habitat ?? 0;
    const isEgg = habId === 0;
    const slot = isEgg ? hatcherySlotIdx++ : 0;
    return {
      id: d.id,
      type: d.item_id,
      item_id: d.item_id,
      level: d.level,
      xp: d.xp ?? Math.max(0, (d.level - 1) * 4),
      habitatId: habId,
      in_habitat: habId,
      hatcheryUid: isEgg ? hatcheryUid : 0,
      hatcherySlot: slot,
      name: DRAGON_NICKNAMES[d.item_id] ?? 'Dragon',
      skin: 0,
    };
  });

  // Full item tuple: [item_id, x, y, orientation, collected_at, units, attrs, level]
  const itemsMap: Record<string, unknown[]> = {};
  for (const item of state.items) {
    itemsMap[String(item.id)] = [
      item.item_id,
      item.x,
      item.y,
      item.orientation ?? 0,
      item.collected_at ?? now - 300,
      item.units ?? [],
      item.attrs ?? {},
      item.level ?? 1,
    ];
  }
  // Inject Island 1 expansion tile markers (item_id 54, category_id 8) at (gx*10+9, gy*10+9)
  // so 0!y activates TileCover on locked plots and renders clickable FOR SALE signs.
  for (const exp of EXPANSION_BLOCKS) {
    if (exp.islandID === 0) {
      itemsMap[String(500 + exp.id)] = [54, exp.x * 10 + 9, exp.y * 10 + 9, 0, 0, [], {}, 1];
    }
  }

  return {
    result: 'ok',
    timestamp: now,
    canvas_only: 0,
    sGiftUsers: [],
    nextUid: { building: 1000 },
    playerInfo: {
      ...profile,
      dragons: dragonsList,
    },
    me: {
      ...profile,
      dragons: dragonsList,
    },
    building_limits: {},
    guardianDragons: {},
    chests: {},
    gridIsland: {
      currency: { amount: 0, lastAmountGiven: 0 },
      currencyAmount: 0,
      remainingPoolPoints: 0,
      startPoolTime: 0,
      buildingsCooldown: {},
      pointsAddedHistory: [],
      island: {},
    },
    fbSourceReward: { favRewardStatus: 0 },
    neighbors: [],
    towerIsland: null,
    fogIsland: null,
    deusIsland: {
      islands: [],
      quests: [],
      advisors: [],
      missions: [],
      submissions: [],
      sets: [],
    },
    traderIsland: {
      islands: [],
      quests: [],
      advisors: [],
      missions: [],
      submissions: [],
      sets: [],
    },
    user_defaults: {},
    cumulativeCalendar: [],
    combatLeagues: [],
    claimPopup: [],
    badgeNotifications: {},
    dragonCollections: {},
    premiumIsland: {},
    mazeIsland: {},
    heroicRaces: {
      islandId: 0,
      xRandomSeed: 0,
      claimed: [],
      currentLap: {
        completedLaps: 0,
        completedNodes: 0,
        startedAt: 0,
        currentNode: {
          missionsData: [],
        },
      },
      lastSpinTimestamp: 0,
      freeSpins: 0,
      raceProgress: { finished: 0 },
      finalResultsDisplayed: 0,
      playerTier: 0,
      playersMetadata: [],
      claimedLapRewards: [],
      lapRewardsCompletedInTime: [],
    },
    dragonCardPacks: {
      packs: [],
      open_card_packs: [],
      pending_rewards: [],
    },
    gatchas: [],
    vip_pass: {
      pass_id: 0,
      pass_end_ts: 0,
      next_reward_claim_ts: 0,
      perk_ids: [],
    },
    levelup_offers: { pending_offer_level: 0 },
    progressiveIsland: {},
    paymentStreak: {},
    dragons: dragonsList,
    welcome_back_calendar: {},
    crossPromotion: {},
    calendarGift: { collected_days: { free: [], premium: [] } },
    vipDragons: [],
    purchased_mythical_dragons: [],
    dailyRequests: { enabled: 0, last_sent_ts: 0, day: 0, segment: '', users: [] },
    firstDaysCalendar: { claimedRewards: [] },
    islandTournament: {},
    offerMatrix: null,
    dragonTournaments: [],
    breeding_island: { special_breeding: [], parameters: [] },
    puzzle_island: {
      rewards: {},
      missions: [],
      board: { id: 0, state: [] },
      moves: 0,
      level: 0,
      free_moves_last_claim_ts: 0,
    },
    redeposit_offer: {},
    greenhouse: {},
    treeOfLife: {
      seeds: [],
      summon: null,
      recall: null,
      powerup: null,
      orbs_shop: {},
      raritySeeds: [{ min_level: 1, items: [] }],
      isSummonTutorialCompleted: 1,
    },
    reward_system: [],
    dragonSkins: [],
    dragonSkinsAchievements: [],
    piggy_bank: {},
    map: {
      id: 0,
      race: 'h',
      skin: '',
      world_id: 1,
      increasedPopulation: 0,
      timestamp: now,
      expansions: state.expansions,
      items: itemsMap,
      store: [],
      resourceAlliesMarket: [],
      islandNumber: 1,
      dragons: dragonsList,
      eggs: [],
      work: state.work ?? {},
      ownedDragons: dragonsList,
      nextUid: 1000,
    },
    goals: {
      completedGoals: state.completedGoals ?? [],
      readyToClaimGoals: [],
    },
    privateState: {
      showedNewsTimestamp: [now],
      deusCardsLastGenerated: {},
      deusCardsLastTimestamp: now,
      buyOfferGiven: [],
      buySpecialOfferGiven: 0,
      deusCardsLastSuperTimestamp: now,
      currentTournament: 0,
      beginTournamentTs: 0,
      endTournamentTs: 0,
      quality: 1,
      gemsConfirmation: 0,
      xmasPresentReceived: 0,
      breedingSanctuary: {
        level: 0,
        stepsBought: 0,
        userLevelLastStep: 0,
        percentGoldLastStep: 0,
        activated: 0,
      },
      neighborAssists: {},
      friendsHelpedCoveredItem: {},
      kompuSpells: {},
      kompuLastTimeStamp: 0,
      kompuSteps: {},
      kompuCompleted: [],
      kompuPlay: {},
      kompuBoxesDragons: [],
      kompuBoxesShuffledDragons: [],
      kompuBoxesOpened: [],
      casinoSpins: 0,
      casinoSpinCounter: 0,
      casinoPrizeCounter: 0,
      collectGame: {
        active: 0,
        quests: {},
        formulaVars: { playerLevelAtCollectGameStart: state.level },
      },
      deusVault: [],
      lastUpgrades: {},
      formulaParameters: {
        dragonMarket: {
          playerLevel: state.level,
        },
      },
      gifts: state.gifts,
      timestampLastBonus: now,
      lastBonusReceive: now,
      bonusNextId: 0,
      timeStampMondayBonus: now,
      weeklyReward: {},
      dragonarium: { unlockedSlots: 10, slots: [] },
      pendingVideoAdRewards: [],
      viralOffer: {},
      eggsBreaker: {},
      communityGoals: {},
      teams: {},
      timeZoneModifier: 0,
    },
  };
}
