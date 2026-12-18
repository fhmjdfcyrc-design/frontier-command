// Frontier Command — Campaign: Operation Whiteout (6 missions on the ice world Vesk-9).
// Every mission is plain data. See MISSIONS.md for the full format.
'use strict';
(function (FC) {
  const OPS = 'Lt. Sana Okafor', DOC = 'Dr. Ilse Varga', SGT = 'Sgt. Dmitri Hale';
  const BASIC = ['hub', 'habitat', 'barracks', 'turret', 'engineer', 'trooper'];
  const T2 = BASIC.concat(['extractor', 'armory', 'medic', 'grenadier']);
  const T3 = T2.concat(['factory', 'rover', 'strider']);
  const T4 = T3.concat(['airfield', 'gunship']);

  const missions = [
    // ------------------------------------------------------------ 1
    {
      id: 'wo-1-landfall', title: 'Landfall', subtitle: 'Hollow Pines Basin, Vesk-9',
      briefing: [
        'Commander, the mining colony on Vesk-9 went silent eleven days ago. You are the first boots on the ice.',
        'Set up a forward base, gather crystals, and raise a squad of Troopers. Survey drones picked up something warm moving under the snow to the north-east.',
        'Once your squad is ready, find whatever is out there and burn it out.'
      ],
      map: {
        w: 64, h: 64, seed: 11, border: true,
        rocks: [[24, 42, 3.5], [40, 40, 4], [20, 20, 4], [50, 32, 3], [34, 12, 3]],
        ice: [[32, 32, 7], [12, 30, 4]],
        trees: [[7, 10, 6, 0.55], [56, 56, 6, 0.5], [58, 30, 4, 0.5], [22, 60, 4, 0.45]],
        scatter: { rocks: 0.006, trees: 0.012 }
      },
      weather: { snow: 0.5 },
      player: {
        start: [12, 51], crystals: 150, flux: 0, tech: BASIC,
        buildings: [{ type: 'hub', x: 10, y: 50 }],
        units: [{ type: 'engineer', n: 5, x: 13, y: 55 }, { type: 'trooper', n: 4, x: 17, y: 50 }]
      },
      resources: [{ type: 'crystals', x: 5, y: 46, n: 8 }, { type: 'crystals', x: 31, y: 57, n: 6 }],
      enemy: {
        bases: [{ x: 51, y: 12, tag: 'nest', level: 1, spines: 1, defenders: 4 }],
        units: [{ type: 'skitter', n: 4, x: 28, y: 28 }, { type: 'skitter', n: 3, x: 42, y: 22 }, { type: 'spitter', n: 1, x: 43, y: 21 }],
        waves: [
          { at: 240, units: { skitter: 3 }, from: [[60, 4]], msg: 'Movement on the northern ridge. Small pack, heading your way.', who: OPS },
          { at: 420, units: { skitter: 4, spitter: 1 }, from: ['nest'] }
        ],
        waveLoop: { start: 600, every: 120, base: { skitter: 3 }, grow: { skitter: 1, spitter: 0.5 }, from: ['nest'] }
      },
      objectives: [
        { id: 'o1', type: 'build', building: 'barracks', text: 'Build a Barracks' },
        { id: 'o2', type: 'have', unit: 'trooper', count: 8, text: 'Assemble 8 Troopers' },
        { id: 'o3', type: 'destroy', tag: 'nest', text: 'Destroy the Rime hive to the north-east', after: 'o2' }
      ],
      triggers: [
        { when: { time: 1 }, do: [{ msg: 'Touchdown confirmed. Engineers are already mining the crystal field to the west. Select an Engineer and use Build → Barracks.', who: OPS }] },
        { when: { time: 14 }, do: [{ msg: 'Tip: Habitats raise your supply cap. If you cannot train more units, build a Habitat.', who: OPS }] },
        { when: { built: 'barracks' }, do: [{ msg: 'Barracks online. Select it and train Troopers. Set a rally point so they gather where you want.', who: SGT }] },
        { when: { objective: 'o2' }, do: [{ msg: 'Squad assembled. The heat signature is coming from the north-east. Use Attack so your troops fight their way there.', who: OPS }, { reveal: [51, 12, 6] }, { ping: [51, 12] }] },
        { when: { time: 150 }, do: [{ msg: 'There is more crystal in the south-east. A second Command Hub there would double your income.', who: OPS }] }
      ],
      victoryText: 'The hive is ash. But Dr. Varga says that was a nursery, not a nest. There are more.'
    },

    // ------------------------------------------------------------ 2
    {
      id: 'wo-2-whiteout', title: 'Whiteout', subtitle: 'Sundered Flats, during the storm',
      briefing: [
        'A blizzard rolled in overnight. Three colony security squads are pinned down across the flats, their beacons fading.',
        'You have no base and no reinforcements. Take your strike team through the storm, find each squad, and bring everyone to the extraction point in the south-east.',
        'Visibility is terrible. Move carefully, keep your medics close, and let survivors join your column.'
      ],
      map: {
        w: 72, h: 56, seed: 23, border: true,
        rocks: [[16, 36, 5], [30, 26, 4], [46, 18, 3.5], [44, 50, 3], [58, 8, 4], [67, 32, 3]],
        trees: [[10, 10, 6, 0.5], [24, 46, 6, 0.5], [52, 38, 4, 0.45], [68, 12, 4, 0.5]],
        ice: [[40, 30, 6]],
        scatter: { rocks: 0.01, trees: 0.02 }
      },
      weather: { snow: 1, sight: 2, whiteout: 0.7 },
      player: {
        start: [6, 28], crystals: 0, flux: 0, tech: [],
        units: [{ type: 'trooper', n: 8, x: 7, y: 28 }, { type: 'medic', n: 2, x: 4, y: 28 }]
      },
      stranded: [
        { type: 'trooper', n: 3, x: 28, y: 8, tag: 'alpha' }, { type: 'medic', n: 1, x: 27, y: 9, tag: 'alpha' },
        { type: 'grenadier', n: 2, x: 34, y: 48, tag: 'bravo' }, { type: 'trooper', n: 2, x: 35, y: 47, tag: 'bravo' },
        { type: 'trooper', n: 4, x: 60, y: 22, tag: 'charlie' }
      ],
      enemy: {
        units: [
          { type: 'skitter', n: 5, x: 18, y: 16 },
          { type: 'skitter', n: 5, x: 36, y: 15 }, { type: 'spitter', n: 2, x: 38, y: 14 },
          { type: 'skitter', n: 4, x: 42, y: 40 }, { type: 'spitter', n: 3, x: 44, y: 41 }, { type: 'brute', n: 1, x: 43, y: 38 },
          { type: 'skitter', n: 6, x: 50, y: 27 }, { type: 'spitter', n: 3, x: 52, y: 26 },
          { type: 'skitter', n: 5, x: 60, y: 43 }, { type: 'spitter', n: 3, x: 62, y: 44 },
          { type: 'brute', n: 1, x: 56, y: 48 }
        ]
      },
      objectives: [
        { id: 'r1', type: 'rescue', tag: 'alpha', text: 'Find Alpha squad (north)' },
        { id: 'r2', type: 'rescue', tag: 'bravo', text: 'Find Bravo squad (south)' },
        { id: 'r3', type: 'rescue', tag: 'charlie', text: 'Find Charlie squad (east)' },
        { id: 'ev', type: 'reach', x: 66, y: 49, r: 3, text: 'Reach the extraction point', hidden: true }
      ],
      triggers: [
        { when: { time: 1 }, do: [{ msg: 'Beacons marked on your minimap. Walk a unit close to each squad and they will join you.', who: OPS }, { ping: [28, 8] }, { ping: [34, 48] }, { ping: [60, 22] }, { reveal: [28, 8, 2] }, { reveal: [34, 48, 2] }, { reveal: [60, 22, 2] }] },
        { when: { objective: 'r2' }, do: [{ msg: 'Bravo here! Glad to see you. We brought the heavy launchers. Grenadiers hit hard but cannot shoot at flyers.', who: SGT }] },
        { when: { objectives: ['r1', 'r2', 'r3'] }, do: [{ objective: 'ev' }, { msg: 'Everyone accounted for. Extraction is south-east. Something big is stirring behind you, so move.', who: OPS }, { spawn: [{ type: 'skitter', n: 9, x: 66, y: 4, attack: true }, { type: 'spitter', n: 1, x: 64, y: 4, attack: true }] }, { ping: [66, 49] }] },
        { when: { time: 200 }, do: [{ weather: { whiteout: 0.45, sight: 1.5 } }, { msg: 'The storm is easing a little. Use the break.', who: OPS }] }
      ],
      victoryText: 'All squads extracted. The survivors describe the creatures as \"the Rime\" — the colonists woke them while drilling.'
    },

    // ------------------------------------------------------------ 3
    {
      id: 'wo-3-lifeline', title: 'Frozen Lifeline', subtitle: 'Hollow Pines Colony',
      briefing: [
        'Four hundred colonists are sheltering in Hollow Pines. Evacuation transports are ten minutes out.',
        'Hold the colony until they land. The Rime will come from the northern pass and from a hive in the eastern ravine.',
        'You now have flux. Build an Extractor on a flux vent, then an Armory to unlock Grenadiers and weapon upgrades. Turrets at the chokepoints will save lives.'
      ],
      map: {
        w: 72, h: 72, seed: 37, border: true,
        ridges: [[0, 30, 29, 30, 3], [41, 30, 72, 30, 3], [52, 32, 52, 44, 3], [52, 53, 52, 72, 3]],
        rocks: [[52, 31, 2.5], [20, 46, 3], [62, 18, 4], [12, 14, 4]],
        trees: [[6, 62, 5, 0.5], [24, 10, 6, 0.5], [46, 12, 5, 0.45], [64, 66, 4, 0.4]],
        ice: [[35, 18, 6], [44, 44, 4]],
        scatter: { rocks: 0.005, trees: 0.012 }
      },
      weather: { snow: 0.7 },
      player: {
        start: [36, 55], crystals: 300, flux: 0, tech: T2, newTech: ['Extractor (flux)', 'Armory', 'Field Medic', 'Grenadier'],
        buildings: [{ type: 'hub', x: 34, y: 54, tag: 'colony' }, { type: 'habitat', x: 30, y: 54 }, { type: 'habitat', x: 30, y: 57 }, { type: 'barracks', x: 39, y: 50 }],
        units: [{ type: 'engineer', n: 8, x: 37, y: 60 }, { type: 'trooper', n: 6, x: 36, y: 47 }]
      },
      resources: [{ type: 'crystals', x: 36, y: 64, n: 8 }, { type: 'vent', x: 42, y: 60 }, { type: 'crystals', x: 14, y: 48, n: 6 }, { type: 'vent', x: 11, y: 55 }],
      enemy: {
        bases: [{ x: 63, y: 58, tag: 'eastHive', level: 2, spines: 1, defenders: 5 }],
        waves: [{ at: 540, units: { skitter: 10, spitter: 6, brute: 3 }, from: [[36, 3]], msg: 'Massive contact in the north pass. This is their final push. Hold!', who: OPS }],
        waveLoop: { start: 50, every: 50, speedup: 1, min: 35, until: 600, base: { skitter: 3 }, grow: { skitter: 0.7, spitter: 0.45, brute: 0.18 }, unlock: { spitter: 2, brute: 5 }, from: [[36, 3], 'eastHive'] }
      },
      objectives: [
        { id: 'sv', type: 'survive', seconds: 600, text: 'Hold the colony until the transports arrive (10:00)' },
        { id: 'pr', type: 'protect', tag: 'colony', text: 'The colony Command Hub must survive', failText: 'The colony Command Hub was destroyed.' },
        { id: 'opt', type: 'destroy', tag: 'eastHive', optional: true, text: 'Destroy the eastern hive to stop its attacks', onDone: [{ msg: 'Eastern ravine is quiet. Only the north pass to worry about now.', who: OPS }, { give: { c: 200, f: 100 } }] }
      ],
      triggers: [
        { when: { time: 2 }, do: [{ msg: 'The Rime is coming down the north pass and through the eastern ravine. Wall them off with Turrets.', who: OPS }, { ping: [35, 30] }, { ping: [52, 48] }] },
        { when: { time: 20 }, do: [{ msg: 'Flux vents are the green steaming holes. Build an Extractor on top, and send three Engineers to harvest it.', who: DOC }] },
        { when: { time: 300 }, do: [{ msg: 'Five minutes left. Transports are through the upper atmosphere.', who: OPS }] }
      ],
      victoryText: 'The transports lift off with every colonist aboard. Dr. Varga stays behind. She wants to see the Rime up close.'
    },

    // ------------------------------------------------------------ 4
    {
      id: 'wo-4-iceshelf', title: 'Ice Shelf', subtitle: 'Lake Orrin, frozen solid',
      briefing: [
        'Dr. Varga has tracked the Rime to two breeding hives on the far shores of Lake Orrin.',
        'The Factory is now available. Striders are slow walking artillery that out-range anything the Rime has. Rovers are quick and burn swarms of Skitters.',
        'Cross the ice and destroy both hives. Expect Icebrutes: heavy armor, so bring big guns.'
      ],
      map: {
        w: 80, h: 80, seed: 41, border: true,
        ice: [[40, 40, 15], [62, 70, 5]],
        rocks: [[26, 54, 4], [54, 64, 4], [24, 24, 4], [60, 30, 3], [40, 14, 3], [16, 40, 3]],
        trees: [[70, 72, 5, 0.5], [6, 6, 6, 0.5], [30, 4, 4, 0.4], [76, 30, 4, 0.5]],
        scatter: { rocks: 0.006, trees: 0.012 }
      },
      weather: { snow: 0.5 },
      player: {
        start: [10, 67], crystals: 400, flux: 100, tech: T3, newTech: ['Factory', 'Rover', 'Strider'],
        buildings: [{ type: 'hub', x: 8, y: 66 }, { type: 'barracks', x: 13, y: 62 }, { type: 'habitat', x: 5, y: 62 }, { type: 'habitat', x: 12, y: 70 }],
        units: [{ type: 'engineer', n: 8, x: 10, y: 72 }, { type: 'trooper', n: 8, x: 18, y: 60 }, { type: 'grenadier', n: 2, x: 19, y: 62 }, { type: 'medic', n: 2, x: 17, y: 62 }]
      },
      resources: [{ type: 'crystals', x: 4, y: 74, n: 8 }, { type: 'vent', x: 16, y: 74 }, { type: 'crystals', x: 30, y: 70, n: 7 }, { type: 'vent', x: 36, y: 74 }, { type: 'crystals', x: 8, y: 40, n: 6 }, { type: 'vent', x: 14, y: 35 }],
      enemy: {
        bases: [
          { x: 66, y: 12, tag: 'hiveNorth', level: 2, spines: 3, spores: 1, defenders: 8 },
          { x: 70, y: 48, tag: 'hiveEast', level: 2, spines: 3, defenders: 8 }
        ],
        units: [{ type: 'brute', n: 1, x: 40, y: 40 }, { type: 'skitter', n: 4, x: 42, y: 38 }, { type: 'spitter', n: 3, x: 50, y: 22 }],
        waveLoop: { start: 180, every: 75, base: { skitter: 5 }, grow: { skitter: 0.7, spitter: 0.6, brute: 0.3 }, unlock: { brute: 3 }, from: ['hiveNorth', 'hiveEast'] }
      },
      objectives: [
        { id: 'h1', type: 'destroy', tag: 'hiveNorth', text: 'Destroy the northern hive' },
        { id: 'h2', type: 'destroy', tag: 'hiveEast', text: 'Destroy the eastern hive' }
      ],
      triggers: [
        { when: { time: 2 }, do: [{ msg: 'Hive signatures marked. Build a Factory: it needs flux, so get an Extractor running first.', who: OPS }, { ping: [66, 12] }, { ping: [70, 48] }, { reveal: [66, 12, 4] }, { reveal: [70, 48, 4] }] },
        { when: { built: 'factory' }, do: [{ msg: 'Factory ready. Striders out-range Spine Crawlers. Let them shell defenses from a distance.', who: SGT }] },
        { when: { objective: 'h1' }, do: [{ msg: 'Northern hive down. The other is on the eastern shore.', who: OPS }] }
      ],
      victoryText: 'Both hives are destroyed. In the wreckage Dr. Varga finds signs of a single controlling mind, deeper in the glacier.'
    },

    // ------------------------------------------------------------ 5
    {
      id: 'wo-5-glacierpass', title: 'Glacier Pass', subtitle: 'Kerrow Gorge',
      briefing: [
        'To reach the glacier we need the deep-scan relay at the end of Kerrow Gorge. A Supply Crawler is carrying its core.',
        'The Crawler moves on its own along the marked route, but it stops whenever the Rime is close. Clear the way ahead of it.',
        'Gloomwings, flying Rime predators, nest on the cliffs. The Airfield is now available, and Gunships can fly over the mountains.'
      ],
      map: {
        w: 100, h: 48, seed: 53, border: true,
        ridges: [[18, 9, 96, 9, 7], [18, 39, 96, 39, 7]],
        rocks: [[30, 18, 3.5], [40, 33, 3], [52, 31, 3.5], [64, 16, 3.5], [76, 32, 3.5], [88, 16, 3]],
        trees: [[4, 4, 5, 0.5], [60, 24, 3, 0.3]],
        paths: [{ pts: [[16, 30], [24, 30], [34, 26], [46, 28], [58, 22], [70, 26], [82, 24], [94, 24]], w: 5 }],
        scatter: { rocks: 0.004, trees: 0.008 }
      },
      weather: { snow: 0.6 },
      player: {
        start: [8, 24], crystals: 400, flux: 200, tech: T4, newTech: ['Airfield', 'Gunship'],
        buildings: [{ type: 'hub', x: 5, y: 22 }, { type: 'barracks', x: 10, y: 16 }, { type: 'factory', x: 10, y: 28 }, { type: 'habitat', x: 4, y: 17 }, { type: 'habitat', x: 4, y: 28 }, { type: 'habitat', x: 1, y: 22 }],
        units: [{ type: 'engineer', n: 8, x: 8, y: 27 }, { type: 'trooper', n: 8, x: 18, y: 22 }, { type: 'strider', n: 2, x: 18, y: 25 }, { type: 'medic', n: 2, x: 16, y: 22 }, { type: 'grenadier', n: 2, x: 17, y: 20 }]
      },
      resources: [{ type: 'crystals', x: 4, y: 11, n: 8 }, { type: 'vent', x: 13, y: 11 }, { type: 'vent', x: 4, y: 34 }],
      escort: { type: 'crawler', x: 16, y: 31, tag: 'convoy', startAt: 45, haltRange: 9, waypoints: [[24, 30], [34, 26], [46, 28], [58, 22], [70, 26], [82, 24], [94, 24]] },
      enemy: {
        bases: [{ x: 80, y: 8, tag: 'roost', level: 1, defenders: 3, spawn: { gloomwing: 1 } }],
        structures: [{ type: 'spine', x: 43, y: 21 }, { type: 'spine', x: 50, y: 31 }, { type: 'spine', x: 68, y: 19 }, { type: 'spore', x: 64, y: 29 }, { type: 'spine', x: 88, y: 19 }, { type: 'spine', x: 89, y: 28 }],
        units: [
          { type: 'skitter', n: 5, x: 34, y: 22 }, { type: 'spitter', n: 3, x: 47, y: 26 },
          { type: 'skitter', n: 5, x: 60, y: 26 }, { type: 'brute', n: 1, x: 62, y: 24 },
          { type: 'spitter', n: 4, x: 78, y: 24 }, { type: 'skitter', n: 5, x: 86, y: 24 }, { type: 'brute', n: 1, x: 92, y: 26 }
        ],
        waveLoop: { start: 110, every: 70, base: { skitter: 4 }, grow: { skitter: 0.6, spitter: 0.4, gloomwing: 0.3, brute: 0.2 }, unlock: { gloomwing: 2, brute: 4 }, from: [[97, 24]] }
      },
      objectives: [
        { id: 'go', type: 'reach', tag: 'convoy', x: 94, y: 24, r: 3, text: 'Escort the Supply Crawler to the relay' },
        { id: 'pc', type: 'protect', tag: 'convoy', text: 'The Supply Crawler must survive', failText: 'The Supply Crawler was destroyed.' },
        { id: 'opt', type: 'destroy', tag: 'roost', optional: true, text: 'Destroy the Gloomwing roost on the northern cliffs' }
      ],
      triggers: [
        { when: { time: 2 }, do: [{ msg: 'Crawler rolls out in 45 seconds. It follows the orange route and will halt near the Rime. Get ahead of it.', who: OPS }] },
        { when: { time: 45 }, do: [{ msg: 'Crawler is moving.', who: SGT }] },
        { when: { area: [58, 22, 5], time: 60 }, do: [{ msg: 'Ambush! They were waiting under the snow!', who: SGT }, { spawn: [{ type: 'skitter', n: 7, x: 58, y: 15, attack: true }, { type: 'spitter', n: 3, x: 56, y: 32, attack: true }] }] },
        { when: { area: [80, 25, 5], time: 60 }, do: [{ msg: 'Icebrutes breaking out of the gorge wall!', who: OPS }, { spawn: [{ type: 'brute', n: 2, x: 86, y: 31, attack: true }, { type: 'skitter', n: 6, x: 84, y: 16, attack: true }] }] },
        { when: { hpBelow: ['convoy', 0.5] }, do: [{ msg: 'The Crawler is badly damaged! Protect it!', who: OPS }] },
        { when: { time: 120 }, do: [{ msg: 'Gloomwings incoming from the cliffs. Troopers, Turrets and Gunships can hit flyers. Striders and Grenadiers cannot.', who: OPS }, { ping: [80, 8] }] }
      ],
      victoryText: 'The relay hums to life. The scan finds it: a living core under the glacier, pulsing like a heart.'
    },

    // ------------------------------------------------------------ 6
    {
      id: 'wo-6-frostcore', title: 'Frostcore', subtitle: 'The Vesk Glacier',
      briefing: [
        'The Frost Matriarch sits in a fortress of ice in the north-east, guarded by hives on every approach.',
        'This is everything we have, Commander. Build up, push through, and destroy the Matriarch. Kill it and the Rime on Vesk-9 goes back to sleep for good.',
        'Taking out the outer hives will thin their attacks, but the Matriarch is the only target that matters.'
      ],
      map: {
        w: 96, h: 96, seed: 67, border: true,
        ridges: [[62, 34, 69, 34, 3], [77, 34, 93, 34, 3], [62, 3, 62, 14, 3], [62, 22, 62, 34, 3]],
        rocks: [[30, 40, 5], [64, 70, 5], [20, 30, 4], [86, 80, 4], [44, 58, 3]],
        ice: [[48, 50, 9], [80, 86, 6]],
        trees: [[5, 5, 7, 0.5], [90, 90, 5, 0.5], [30, 4, 5, 0.45], [92, 44, 4, 0.5], [6, 46, 5, 0.4]],
        scatter: { rocks: 0.005, trees: 0.012 }
      },
      weather: { snow: 0.8, whiteout: 0.15 },
      player: {
        start: [10, 84], crystals: 500, flux: 200, tech: T4,
        buildings: [{ type: 'hub', x: 8, y: 82 }, { type: 'barracks', x: 14, y: 78 }, { type: 'factory', x: 14, y: 86 }, { type: 'habitat', x: 4, y: 78 }, { type: 'habitat', x: 7, y: 88 }, { type: 'habitat', x: 3, y: 84 }, { type: 'habitat', x: 11, y: 90 }],
        units: [{ type: 'engineer', n: 10, x: 10, y: 79 }, { type: 'trooper', n: 10, x: 20, y: 80 }, { type: 'medic', n: 2, x: 19, y: 82 }, { type: 'grenadier', n: 4, x: 21, y: 78 }, { type: 'strider', n: 2, x: 21, y: 84 }]
      },
      resources: [
        { type: 'crystals', x: 4, y: 92, n: 8 }, { type: 'vent', x: 18, y: 91 },
        { type: 'crystals', x: 30, y: 88, n: 7 }, { type: 'vent', x: 36, y: 84 },
        { type: 'crystals', x: 8, y: 60, n: 7 }, { type: 'vent', x: 14, y: 55 },
        { type: 'crystals', x: 48, y: 72, n: 8 }, { type: 'vent', x: 54, y: 76 }
      ],
      enemy: {
        bases: [
          { x: 76, y: 18, type: 'matriarch', tag: 'matriarch', level: 3, spines: 2, spores: 2, defenders: 5, spawn: { skitter: 2, spitter: 2, brute: 1, gloomwing: 1 } },
          { x: 44, y: 18, tag: 'hiveA', level: 2, spines: 2, spores: 1 },
          { x: 80, y: 52, tag: 'hiveB', level: 2, spines: 2, spores: 1 },
          { x: 56, y: 40, tag: 'hiveC', level: 1, spines: 1 }
        ],
        waveLoop: { start: 150, every: 70, speedup: 1, min: 40, base: { skitter: 4, spitter: 1 }, grow: { skitter: 0.7, spitter: 0.5, brute: 0.3, gloomwing: 0.3 }, unlock: { brute: 2, gloomwing: 3 }, from: ['hiveA', 'hiveB', 'hiveC', 'matriarch'] }
      },
      objectives: [
        { id: 'm', type: 'destroy', tag: 'matriarch', text: 'Destroy the Frost Matriarch' },
        { id: 'a', type: 'destroy', tag: 'hiveA', optional: true, text: 'Destroy the western hive' },
        { id: 'b', type: 'destroy', tag: 'hiveB', optional: true, text: 'Destroy the eastern hive' },
        { id: 'c', type: 'destroy', tag: 'hiveC', optional: true, text: 'Destroy the central hive' }
      ],
      triggers: [
        { when: { time: 2 }, do: [{ msg: 'The Matriarch is inside the ice fortress, north-east. Its walls have two gaps: west and south.', who: OPS }, { ping: [76, 18] }, { reveal: [76, 18, 5] }] },
        { when: { time: 60 }, do: [{ msg: 'There are open crystal fields in the centre of the map. Expand if you can hold them.', who: OPS }] },
        { when: { hpBelow: ['matriarch', 0.5] }, do: [{ msg: 'It is calling every creature on the glacier! Finish it!', who: DOC }, { spawn: { type: 'brute', n: 2, x: 76, y: 26, attack: false } }, { spawn: { type: 'gloomwing', n: 3, x: 80, y: 14, attack: true } }] }
      ],
      victoryText: 'The Matriarch falls silent and the glacier goes still. Across Vesk-9, the Rime sinks back into the ice. Operation Whiteout is complete.'
    }
  ];

  FC.CAMPAIGNS = FC.CAMPAIGNS || [];
  FC.CAMPAIGNS.push({
    id: 'whiteout', title: 'Operation Whiteout', theme: 'snow',
    desc: 'Six battles on the frozen colony world Vesk-9. Rescue the colonists, hold the line, and destroy the Frost Matriarch.',
    missions
  });

  // A small example for the Custom Missions screen.
  FC.MISSION_TEMPLATE = {
    id: 'my-first-mission', title: 'Frostbite Ridge', subtitle: 'A custom mission',
    briefing: ['Destroy the hive on the far side of the ridge.', 'Edit any number here and press Add to try your changes.'],
    map: { w: 48, h: 48, seed: 5, border: true, ridges: [[0, 24, 20, 24, 3], [28, 24, 48, 24, 3]], trees: [[8, 8, 5, 0.5]], ice: [[36, 38, 5]], scatter: { rocks: 0.006, trees: 0.01 } },
    weather: { snow: 0.7, whiteout: 0, sight: 0 },
    player: {
      start: [10, 40], crystals: 200, flux: 0,
      tech: ['hub', 'habitat', 'barracks', 'turret', 'engineer', 'trooper'],
      buildings: [{ type: 'hub', x: 8, y: 38 }],
      units: [{ type: 'engineer', n: 5, x: 12, y: 43 }, { type: 'trooper', n: 4, x: 14, y: 38 }]
    },
    resources: [{ type: 'crystals', x: 4, y: 44, n: 8 }],
    enemy: {
      bases: [{ x: 38, y: 10, tag: 'hive', level: 1, spines: 1 }],
      units: [{ type: 'skitter', n: 4, x: 24, y: 18 }],
      waveLoop: { start: 240, every: 100, base: { skitter: 3 }, grow: { skitter: 1 }, from: ['hive'] }
    },
    objectives: [{ id: 'kill', type: 'destroy', tag: 'hive', text: 'Destroy the hive' }],
    triggers: [{ when: { time: 1 }, do: [{ msg: 'Good luck, Commander.', who: 'Command' }] }],
    victoryText: 'The ridge is clear.'
  };
})(window.FC);
