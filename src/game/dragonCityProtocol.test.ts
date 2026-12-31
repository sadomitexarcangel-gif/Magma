import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_EXPANSION_IDS,
  DRAGON_FEED_COSTS,
  EXPANSION_BLOCKS,
  EXPANSION_PRICES,
  FOOD_COLLECT_PRICES,
  FOOD_COLLECT_VALUES,
  FOOD_COLLECT_XP,
  MAX_PLAYER_LEVEL,
  STARTER_ITEMS,
  applyPacketCommands,
  applyPacketCommandsWithResults,
  applyTranslationOverrides,
  buildActiveGoals,
  buildFlashVars,
  buildGameConfigPayload,
  buildPlayerInfoPayload,
  compareVersionsDesc,
  createInitialPlayerState,
  parseSwfVersionMeta,
  signDragonCityResponse,
  verifyDragonCitySignature,
} from './dragonCityProtocol.ts';

test('signDragonCityResponse produces valid hmac;json signature verifiable with RGhXbiy4xEeDnSNX1oBG', () => {
  const payload = { result: 'ok', version: '5.1.1', gold: 25000 };
  const signed = signDragonCityResponse(payload);
  const parts = signed.split(';');
  assert.equal(parts.length, 2);
  assert.equal(parts[0].length, 64);

  const check = verifyDragonCitySignature(signed);
  assert.equal(check.valid, true);
  assert.deepEqual(JSON.parse(check.json), payload);

  const tampered = signed.replace('25000', '99999');
  assert.equal(verifyDragonCitySignature(tampered).valid, false);
});

test('parseSwfVersionMeta classifies Stage3D vs DisplayList builds and sorts latest first', () => {
  const v511 = parseSwfVersionMeta('Base_sec_5.1.1.swf', 6922306);
  const v266 = parseSwfVersionMeta('Base_sec_2.6.6.swf', 10083120);
  const v073 = parseSwfVersionMeta('Base_sec_0.7.3.swf', 5489915);
  const invalid = parseSwfVersionMeta('readme.txt', 100);

  assert.equal(invalid, null);
  assert.ok(v511 && v266 && v073);
  assert.equal(v511.engine, 'Stage3D (Starling)');
  assert.equal(v511.isLatest, true);
  assert.equal(v266.engine, 'DisplayList (2D)');
  assert.equal(v073.engine, 'DisplayList (2D)');

  const sorted = [v073, v511, v266].sort(compareVersionsDesc);
  assert.deepEqual(
    sorted.map((item) => item.version),
    ['5.1.1', '2.6.6', '0.7.3'],
  );
});

test('buildFlashVars constructs local servicesBaseURL and staticUrl paths', () => {
  const vars = buildFlashVars({
    origin: 'http://localhost:3000/',
    version: '5.1.1',
    skipHash: false,
  });
  assert.equal(vars.urlServicesBase, 'http://localhost:3000/');
  assert.equal(vars.servicesBaseURL, 'http://localhost:3000/');
  assert.equal(vars.fb_sig_user, '100000000000001');
  assert.equal(vars.staticUrl, 'http://localhost:3000/dc-static-v2/assets/');
  assert.equal(vars.clientVersion, '5.1.1');
  assert.equal(vars.shortClientVersion, '5.1');
  assert.equal(vars.skiphash12341, undefined);
});

test('STARTER_ITEMS layout has zero bounding-box collisions and stays inside owned safe zone [30..49]', () => {
  const ITEM_SIZES: Record<number, number> = {
    1: 4, // Hatchery
    19: 4, // Breeding Mountain
    16: 3, // Farm L1
    17: 3, // Farm L2
    26: 4, // Terra Habitat
    28: 4, // Flame Habitat
    30: 4, // Sea Habitat
    34: 4, // Electric Habitat
    21: 3, // Deus Statue
    130: 3, // Dragonarium
    805: 2, // Royal Fountain deco
    736: 2, // Tree 3
    734: 1, // Bush 1
    735: 1, // Bush 2
    729: 2, // Stone 1
    737: 2, // Tree 4
    789: 2, // Deus Tree
    730: 2, // Stone 2
    731: 2, // Stone 3
    732: 2, // Stone 4
    733: 2, // Stone 5
    790: 2, // Deus Emerald Tree
    791: 2, // Deus Starlight Tree
  };

  assert.equal(STARTER_ITEMS.length, 30);

  const starterBlocks = EXPANSION_BLOCKS.filter((b) => b.islandID === 0);
  assert.equal(starterBlocks.length, 9);

  // Verify Dragon City bottom-right anchor footprint [tx - size + 1 .. tx] x [ty - size + 1 .. ty]
  // stays inside owned starter 2x2 blocks [30..49] x [30..49] and avoids (gx*10+9, gy*10+9) markers.
  for (const item of STARTER_ITEMS) {
    const size = ITEM_SIZES[item.item_id] ?? 2;
    const minX = item.x - size + 1;
    const maxX = item.x;
    const minY = item.y - size + 1;
    const maxY = item.y;
    assert.ok(minX >= 30 && maxX <= 49, `Item ${item.id} X [${minX}..${maxX}] outside owned safe zone [30..49]`);
    assert.ok(minY >= 30 && maxY <= 49, `Item ${item.id} Y [${minY}..${maxY}] outside owned safe zone [30..49]`);
    for (const exp of starterBlocks) {
      const mx = exp.x * 10 + 9;
      const my = exp.y * 10 + 9;
      const hitsMarker = mx >= minX && mx <= maxX && my >= minY && my <= maxY;
      assert.equal(hitsMarker, false, `Item ${item.id} overlaps expansion marker (${mx},${my})`);
    }
  }

  for (let i = 0; i < STARTER_ITEMS.length; i++) {
    for (let j = i + 1; j < STARTER_ITEMS.length; j++) {
      const a = STARTER_ITEMS[i];
      const b = STARTER_ITEMS[j];
      const sizeA = ITEM_SIZES[a.item_id] ?? 2;
      const sizeB = ITEM_SIZES[b.item_id] ?? 2;

      const aLeft = a.x - sizeA + 1;
      const aRight = a.x;
      const aTop = a.y - sizeA + 1;
      const aBottom = a.y;

      const bLeft = b.x - sizeB + 1;
      const bRight = b.x;
      const bTop = b.y - sizeB + 1;
      const bBottom = b.y;

      const noOverlap = aRight < bLeft || aLeft > bRight || aBottom < bTop || aTop > bBottom;
      assert.ok(
        noOverlap,
        `Collision between item ${a.id} (type ${a.item_id} at [${a.x},${a.y}] sz ${sizeA}) and item ${b.id} (type ${b.item_id} at [${b.x},${b.y}] sz ${sizeB})`,
      );
    }
  }
});

test('applyPacketCommands handles upgrade, clean, expand, feed, farm grow/harvest, eggs, obstacles, and goals', () => {
  const initial = createInitialPlayerState('player-1');

  // 1. Upgrade Hatchery (id: 1, item_id: 1 -> 55)
  const afterUpgrade = applyPacketCommands(initial, [{ cmd: 'upgrade', id: 1 }]);
  const upgradedHatchery = afterUpgrade.items.find((i) => i.id === 1);
  assert.equal(upgradedHatchery?.item_id, 55);
  assert.equal(upgradedHatchery?.level, 2);

  // 2. Clean obstacle (id: 12, tree) with timed start + end clear
  const afterStartClear = applyPacketCommands(afterUpgrade, [{ cmd: 'dragon_obstacles_start_clear', args: [12] }], 950);
  assert.equal(afterStartClear.items.find((i) => i.id === 12)?.collected_at, 950);
  const afterClean = applyPacketCommands(afterStartClear, [{ cmd: 'dragon_obstacles_end_clear', args: [12] }], 960);
  assert.equal(afterClean.items.some((i) => i.id === 12), false);
  assert.ok(afterClean.gold > initial.gold);

  // 3. Grow food in Farm (id: 3, 1-indexed cp=2 -> 150 food, 250 gold cost, 100 XP)
  const afterGrow = applyPacketCommands(afterClean, [{ cmd: 'activate', args: [3, 2] }], 1000);
  const grownFarm = afterGrow.items.find((i) => i.id === 3);
  assert.equal(grownFarm?.attrs?.cp, 2);
  assert.equal(grownFarm?.attrs?.al, 0);
  assert.equal(grownFarm?.collected_at, 1000);
  assert.equal(afterGrow.gold, afterClean.gold - FOOD_COLLECT_PRICES[1]);

  // 4. Harvest food from Farm (collect_farm reads 1-indexed cp=2)
  const afterHarvest = applyPacketCommands(afterGrow, [{ cmd: 'collect_farm', args: [3] }], 1400);
  assert.equal(afterHarvest.food, afterGrow.food + FOOD_COLLECT_VALUES[1]);
  assert.equal(afterHarvest.xp, afterGrow.xp + FOOD_COLLECT_XP[1]);
  assert.equal(afterHarvest.items.find((i) => i.id === 3)?.attrs?.cp, 0);

  // 5. Expand next locked square plots on Island 1 (plot 3 with gold, plot 6 with cash)
  // Default state now unlocks all plots, so explicitly start from locked plots 3 & 6 to verify purchases.
  const lockedState = { ...afterHarvest, expansions: [1, 2, 4, 5] };
  const afterExpand = applyPacketCommands(lockedState, [{ cmd: 'expand_gold', args: [3] }]);
  assert.ok(afterExpand.expansions.includes(3));
  assert.equal(afterExpand.gold, afterHarvest.gold - EXPANSION_PRICES[2].coins);
  const afterExpandCash = applyPacketCommands(afterExpand, [{ cmd: 'expand_cash', args: [6] }]);
  assert.ok(afterExpandCash.expansions.includes(6));
  assert.equal(afterExpandCash.cash, afterExpand.cash - EXPANSION_PRICES[5].cash);

  // 6. Buy egg into Hatchery and hatch into Terra Habitat (id 5)
  const afterBuyEgg = applyPacketCommands(afterExpandCash, [{ cmd: 'buy_egg', args: [99, 1011, 0] }]);
  assert.ok(afterBuyEgg.dragons?.some((d) => d.id === 99 && d.in_habitat === 0));
  assert.ok(afterBuyEgg.items.find((i) => i.id === 1)?.units?.includes(1011));
  const afterHatch = applyPacketCommands(afterBuyEgg, [{ cmd: 'hatch_egg', args: [99, 5] }]);
  assert.equal(afterHatch.dragons?.find((d) => d.id === 99)?.in_habitat, 5);
  assert.equal(afterHatch.items.find((i) => i.id === 1)?.units?.includes(1011), false);

  // 7. Feed dragon using DRAGON_FEED_COSTS (+1 feed per action, 4 feeds per level)
  const dragon1Before = afterHatch.dragons!.find((d) => d.id === 1)!;
  const expectedFeedCost = DRAGON_FEED_COSTS[dragon1Before.level - 1].food;
  const afterFeed = applyPacketCommands(afterHatch, [{ cmd: 'feed_dragon', args: [1] }]);
  assert.equal(afterFeed.food, afterHatch.food - expectedFeedCost);
  assert.equal(afterFeed.dragons!.find((d) => d.id === 1)!.xp, (dragon1Before.xp ?? 0) + 1);
  assert.equal(afterFeed.dragons!.find((d) => d.id === 1)!.level, 4);

  // 8. SWF 4-arg buy command [iIsoID, item_id, x, y]
  const afterBuy = applyPacketCommands(afterFeed, [{ cmd: 'buy', args: [900, 805, 45, 45] }]);
  assert.ok(afterBuy.items.some((i) => i.id === 900 && i.item_id === 805 && i.x === 45 && i.y === 45));

  // 9. Claim starter goal
  const afterGoal = applyPacketCommands(afterBuy, [{ cmd: 'claim_goal', id: 1 }]);
  assert.ok(afterGoal.completedGoals?.includes(1));
});

test('buildGameConfigPayload includes all 8 islands, valid goals, and complete upgrade chains', () => {
  const config = buildGameConfigPayload('5.1.1');
  const islands = (config.expansions_config as { islands: Array<{ id: number }> }).islands;
  assert.equal(islands.length, 8);
  assert.deepEqual(
    islands.map((i) => i.id),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );

  const items = config.items as Array<{ id: number; upgrades_to: number }>;
  const itemMap = new Map(items.map((i) => [i.id, i]));

  // Verify Hatchery upgrade chain targets exist
  assert.equal(itemMap.get(1)?.upgrades_to, 55);
  assert.ok(itemMap.has(55));
  assert.equal(itemMap.get(55)?.upgrades_to, 56);
  assert.ok(itemMap.has(56));
  assert.equal(itemMap.get(56)?.upgrades_to, 57);
  assert.ok(itemMap.has(57));
  assert.equal(itemMap.get(57)?.upgrades_to, 288);
  assert.ok(itemMap.has(288));

  // Verify Farm upgrade chain targets exist
  assert.equal(itemMap.get(16)?.upgrades_to, 17);
  assert.ok(itemMap.has(17));
  assert.equal(itemMap.get(17)?.upgrades_to, 18);
  assert.ok(itemMap.has(18));

  // Verify Habitat upgrade chains exist
  assert.equal(itemMap.get(26)?.upgrades_to, 27);
  assert.ok(itemMap.has(27));
  assert.equal(itemMap.get(28)?.upgrades_to, 29);
  assert.ok(itemMap.has(29));

  // Verify goals exist
  const goals = config.goals as Array<{ id: number }>;
  assert.ok(goals.length >= 6);

  // Verify food farm 9-tier tables & expansion prices are populated
  const globals = config.globals as Record<string, { value: unknown[] }>;
  assert.equal(globals.COLLECT_VALUES.value.length, 9);
  assert.equal(globals.COLLECT_XP.value.length, 9);
  assert.equal(globals.COLLECT_MINUTES.value.length, 9);
  assert.equal(globals.COLLECT_PRICE.value.length, 9);
  const expansionPrices = config.expansion_prices as Array<{ coins: number; cash: number; neighbors: number }>;
  assert.equal(expansionPrices.length, 32);
  assert.ok(expansionPrices.every((p) => p.coins > 0 && p.cash > 0 && p.neighbors === 0));

  // Verify Electric Dragon uses real ID 1031 with verified asset name
  const electricDragon = (config.items as Array<{ id: number; name: string; img_name: string }>).find((i) => i.id === 1031);
  assert.ok(electricDragon);
  assert.equal(electricDragon.name, 'Electric Dragon');
  assert.equal(electricDragon.img_name, '1031_dragon_electric_b');

  // Verify decorations exist across multiple levels with group_type DECO
  const decos = (config.items as Array<{ group_type: string; min_level: number }>).filter((i) => i.group_type === 'DECO');
  assert.ok(decos.length >= 15);
  assert.ok(new Set(decos.map((d) => d.min_level)).size >= 5);

  // Verify translation override replaces stale/missing decoration & island names
  const patchedTrans = applyTranslationOverrides([{ tid_building_805_name: 'Rock' }]) as Array<Record<string, string>>;
  const flatTrans = Object.assign({}, ...patchedTrans);
  assert.equal(flatTrans.tid_building_801_name, 'Garden Bush');
  assert.equal(flatTrans.tid_building_805_name, 'Royal Fountain');
  assert.equal(flatTrans.tid_island_2, 'Lava Island');

  // Verify Hatchery & Habitat capacity properties and dragon_feed_costs are populated
  const fullItems = config.items as Array<{ id: number; group_type?: string; collect_xp?: number; properties?: Record<string, unknown> }>;
  const hatcheryItem = fullItems.find((i) => i.id === 1);
  assert.equal(hatcheryItem?.properties?.capacity, 1);
  assert.equal(fullItems.find((i) => i.id === 55)?.properties?.capacity, 2);
  assert.equal(fullItems.find((i) => i.id === 26)?.properties?.capacity, 2);
  const feedCosts = config.dragon_feed_costs as Array<{ level: number; food: number }>;
  assert.equal(feedCosts.length, 40);
  assert.ok(feedCosts.every((f, idx) => f.level === idx + 1 && f.food > 0));
  const obstacles = fullItems.filter((i) => i.group_type === 'OBSTACLE');
  assert.ok(obstacles.length >= 12);
  assert.ok(obstacles.every((o) => (o.collect_xp ?? 0) > 0 && o.properties?.demolishable === 1));

  // Active goals helper
  const state = createInitialPlayerState();
  const active = buildActiveGoals(state);
  assert.ok(active.length >= 5);
});

test('applyPacketCommandsWithResults supports full breeding fusion, speedup, hatching, and placement', () => {
  const initial = createInitialPlayerState('player-1');
  assert.equal(initial.items.find((i) => i.id === 3)?.attrs?.cp, 0);
  assert.equal(initial.dragons?.every((d) => d.level >= 4), true);

  // Pair Terra Dragon (id 1, item_id 1011) + Flame Dragon (id 2, item_id 1020) in Breeding Mountain (id 2)
  const breedRes = applyPacketCommandsWithResults(
    initial,
    [{ number: 7, cmd: 'breed_dragon', args: [2, 1, 2, 0] }],
    2000,
  );
  assert.deepEqual(breedRes.responses, [{ number: 7, cmd: 'breed_dragon', result: 1012 }]);
  assert.deepEqual(breedRes.state.work?.['2'], [1, 2, 2000, 0, 1012]);

  // Speed up breeding, then finish_breeding2 -> Egg goes into Hatchery (id 1)
  const speedRes = applyPacketCommandsWithResults(
    breedRes.state,
    [{ number: 8, cmd: 'speed_breeding', args: [2] }],
    2100,
  );
  assert.equal(speedRes.state.cash, initial.cash - 1);
  assert.equal((speedRes.state.work?.['2'] as number[])[2], 2100 - 86400);

  const finishRes = applyPacketCommandsWithResults(
    speedRes.state,
    [{ number: 9, cmd: 'finish_breeding2', args: [2, 200, 1, 0] }],
    2200,
  );
  assert.equal(finishRes.state.work?.['2'], undefined);
  assert.ok(finishRes.state.dragons?.some((d) => d.id === 200 && d.item_id === 1012 && d.in_habitat === 0));
  assert.ok(finishRes.state.items.find((i) => i.id === 1)?.units?.includes(1012));

  // Hatch bred egg into Terra Habitat (id 5) and confirm it appears in buildPlayerInfoPayload
  const hatchedState = applyPacketCommandsWithResults(
    finishRes.state,
    [{ number: 10, cmd: 'hatch_egg', args: [200, 5] }],
    2300,
  ).state;
  const bredDragon = hatchedState.dragons?.find((d) => d.id === 200);
  assert.equal(bredDragon?.in_habitat, 5);

  const payload = buildPlayerInfoPayload(hatchedState);
  const mapObj = payload.map as { dragons: Array<Record<string, unknown>>; work: Record<string, unknown> };
  assert.ok(mapObj.dragons.some((d) => d.id === 200 && d.item_id === 1012 && d.habitatId === 5));
  assert.deepEqual(mapObj.work, {});
});

test('buildGameConfigPayload populates dragon spritesheet_versioning, upgrade_levels, and aligned island offset', () => {
  const config = buildGameConfigPayload('5.1.1');
  const islands = (config.expansions_config as { islands: Array<{ id: number; position_canvas?: number[]; initial_expansion_id?: number }> }).islands;
  assert.deepEqual(islands[0].position_canvas, [22, -18]);
  assert.equal(islands[1].initial_expansion_id, 10);

  const items = config.items as Array<{ id: number; group_type?: string; upgrade_levels?: number[] }>;
  const dragons = items.filter((i) => i.group_type === 'DRAGON');
  assert.ok(dragons.length >= 25);
  assert.ok(dragons.every((d) => Array.isArray(d.upgrade_levels) && d.upgrade_levels.length === 2));

  const sv = config.spritesheet_versioning as { dragons: Array<{ name: string; breathe?: number }> };
  assert.ok(sv.dragons.length >= 75);
  const earth1 = sv.dragons.find((d) => d.name === '1011_dragon_earth_a_1');
  const flaming1 = sv.dragons.find((d) => d.name === '1012_dragon_flaming_rock_a_1');
  assert.ok(earth1 && (earth1.breathe ?? 0) > 0);
  assert.ok(sv.dragons.some((d) => d.name === '1011_dragon_earth_a_2'));
  assert.ok(sv.dragons.some((d) => d.name === '1011_dragon_earth_a_3'));
  assert.ok(flaming1 && (flaming1.breathe ?? 0) > 0);
});

test('buildPlayerInfoPayload serializes full tuples, FOR SALE markers, and live dragons', () => {
  const state = createInitialPlayerState();
  const payload = buildPlayerInfoPayload(state);
  const mapObj = payload.map as {
    items: Record<string, unknown[]>;
    ownedDragons: Array<Record<string, unknown>>;
    dragons: Array<Record<string, unknown>>;
    eggs: unknown[];
    work: Record<string, unknown>;
    nextUid: number;
  };

  assert.ok(mapObj.items['1']);
  assert.ok(Array.isArray(mapObj.items['1']));
  assert.equal(mapObj.items['1'].length, 8); // [item_id, x, y, orientation, collected_at, units, attrs, level]
  assert.equal(mapObj.nextUid, 1000);
  assert.deepEqual(mapObj.items['501'], [54, 39, 39, 0, 0, [], {}, 1]);
  assert.deepEqual(mapObj.items['509'], [54, 59, 59, 0, 0, [], {}, 1]);
  assert.equal(mapObj.items['510'], undefined);

  assert.ok(mapObj.ownedDragons.length >= 4);
  assert.equal(mapObj.dragons.length, mapObj.ownedDragons.length);
  assert.deepEqual(mapObj.eggs, []);
  assert.deepEqual(mapObj.work, {});
  assert.equal(mapObj.ownedDragons[0].habitatId, 5);
  assert.equal(mapObj.ownedDragons[1].habitatId, 6);
  assert.equal(mapObj.ownedDragons[2].habitatId, 7);
  assert.equal(mapObj.ownedDragons[3].habitatId, 8);
});

test('all island expansions are unlocked by default and dragons progress through evolution stages', () => {
  const state = createInitialPlayerState();
  assert.deepEqual(state.expansions, ALL_EXPANSION_IDS);

  const config = buildGameConfigPayload('5.1.1');
  const islands = (config.expansions_config as { islands: Array<{ id: number; cost: number; min_level: number }> }).islands;
  assert.ok(islands.every((i) => i.cost === 0 && i.min_level === 1));

  const maxLevels = (config.max_dragon_levels as { max_levels_by_grade: Array<{ grade: number; max_level: number }> }).max_levels_by_grade;
  assert.ok(maxLevels.length > 0);
  assert.ok(maxLevels.every((entry) => entry.max_level >= 40));

  // Starter dragons start at level 4 with SWF-aligned xp=12 (below max level cap so Feed button stays active)
  assert.ok(state.dragons?.every((d) => d.level === 4 && d.xp === 12));

  // Feeding 12 times advances a starter dragon from Young (Lv 4, xp=12) to Adult evolution (Lv 7, xp=24)
  let evolved = { ...state, food: 100000 };
  for (let i = 0; i < 12; i++) {
    evolved = applyPacketCommands(evolved, [{ cmd: 'feed_dragon', args: [1] }]);
  }
  const rocky = evolved.dragons?.find((d) => d.id === 1);
  assert.equal(rocky?.xp, 24);
  assert.equal(rocky?.level, 7);
});

test('player max level is 999 in game config and player info payloads', () => {
  assert.equal(MAX_PLAYER_LEVEL, 999);

  const config = buildGameConfigPayload('5.1.1');
  const globals = config.globals as Record<string, { value: unknown }>;
  assert.equal(globals.MAX_LEVEL.value, 999);

  const configLevels = config.levels as Array<{ level: number; xp_required: number }>;
  assert.equal(configLevels.length, 999);
  assert.equal(configLevels[0].level, 1);
  assert.equal(configLevels[998].level, 999);
  assert.equal(configLevels[998].xp_required, 998 * 250);

  const info = buildPlayerInfoPayload({ ...createInitialPlayerState(), level: 1500 });
  assert.equal((info.playerInfo as { level: number }).level, 999);
});
