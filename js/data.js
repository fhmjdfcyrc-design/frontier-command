// Frontier Command — unit, building and research definitions.
// Distances are in map tiles, times in seconds, speeds in tiles/second.
'use strict';
window.FC = window.FC || {};
(function (FC) {
  FC.TILE = 32;
  FC.VERSION = '1.0';

  FC.COLORS = {
    player: '#f2a541', playerDark: '#5a3a12',
    enemy: '#b55cf2', enemyDark: '#3a1352',
    ally: '#9cc4e4', allyDark: '#2a4256',
    crystal: '#7fe0ff', flux: '#8ef0a7'
  };

  // weapon: dmg, cd (cooldown s), range, g (hits ground), a (hits air), splash (radius), fx (visual), up (+dmg per upgrade level)
  FC.UNITS = {
    // ---------- Coalition (player) ----------
    engineer: {
      name: 'Engineer', hp: 45, armor: 0, speed: 2.9, r: 0.32, sight: 7, cost: [50, 0], time: 12, supply: 1,
      weapon: { dmg: 5, cd: 1.5, range: 0.2, g: true, a: false, fx: 'spark' },
      worker: true, bio: true, hotkey: 'E', from: 'hub',
      desc: 'Gathers crystals and flux. Builds structures.'
    },
    trooper: {
      name: 'Trooper', hp: 45, armor: 0, speed: 2.6, r: 0.3, sight: 8, cost: [50, 0], time: 18, supply: 1,
      weapon: { dmg: 6, cd: 0.85, range: 4.5, g: true, a: true, fx: 'bullet', up: 1 },
      bio: true, hotkey: 'T', from: 'barracks',
      desc: 'Rifle infantry. Hits ground and air.'
    },
    medic: {
      name: 'Field Medic', hp: 60, armor: 1, speed: 2.6, r: 0.3, sight: 8, cost: [50, 25], time: 20, supply: 1,
      heal: { rate: 9, range: 2.5 }, bio: true, hotkey: 'M', from: 'barracks',
      desc: 'Heals nearby infantry. Unarmed.'
    },
    grenadier: {
      name: 'Grenadier', hp: 125, armor: 1, speed: 2.4, r: 0.38, sight: 8, cost: [100, 25], time: 24, supply: 2,
      weapon: { dmg: 14, cd: 1.4, range: 5, g: true, a: false, splash: 0.6, fx: 'grenade', up: 2 },
      bio: true, hotkey: 'G', from: 'barracks', req: 'armory',
      desc: 'Heavy infantry with grenade launcher. Ground only. Needs Armory.'
    },
    rover: {
      name: 'Rover', hp: 95, armor: 0, speed: 4.4, r: 0.42, sight: 9, cost: [100, 0], time: 21, supply: 2,
      weapon: { dmg: 9, cd: 1.2, range: 4.5, g: true, a: false, splash: 0.9, fx: 'flame', up: 1 },
      mech: true, hotkey: 'R', from: 'factory',
      desc: 'Fast scout buggy with a flame lance. Hurts swarms.'
    },
    strider: {
      name: 'Strider', hp: 175, armor: 1, speed: 2.25, r: 0.55, sight: 10, cost: [150, 100], time: 32, supply: 3,
      weapon: { dmg: 22, cd: 1.8, range: 7, g: true, a: false, splash: 1.1, fx: 'shell', up: 2 },
      mech: true, hotkey: 'S', from: 'factory',
      desc: 'Walking artillery. Long range, splash damage. Ground only.'
    },
    gunship: {
      name: 'Gunship', hp: 150, armor: 1, speed: 3.6, r: 0.55, sight: 10, cost: [150, 100], time: 36, supply: 3,
      weapon: { dmg: 10, cd: 1.0, range: 5, g: true, a: true, fx: 'laser', up: 1 },
      mech: true, air: true, hotkey: 'G', from: 'airfield',
      desc: 'Armored aircraft. Flies over cliffs. Hits ground and air.'
    },
    crawler: {
      name: 'Supply Crawler', hp: 900, armor: 3, speed: 1.0, r: 0.75, sight: 7, cost: [0, 0], time: 1, supply: 0,
      mech: true, desc: 'Heavy convoy vehicle. Stops when the Rime is close. Keep it alive.'
    },

    // ---------- The Rime (enemy swarm) ----------
    skitter: {
      name: 'Skitter', hp: 35, armor: 0, speed: 3.7, r: 0.28, sight: 7, supply: 0,
      weapon: { dmg: 5, cd: 0.6, range: 0.15, g: true, a: false, fx: 'claw' }, bio: true,
      desc: 'Fast pack hunter.'
    },
    spitter: {
      name: 'Spitter', hp: 75, armor: 0, speed: 2.5, r: 0.36, sight: 8, supply: 0,
      weapon: { dmg: 10, cd: 1.25, range: 5, g: true, a: true, fx: 'acid' }, bio: true,
      desc: 'Lobs freezing acid. Hits ground and air.'
    },
    brute: {
      name: 'Icebrute', hp: 360, armor: 2, speed: 2.5, r: 0.62, sight: 7, supply: 0,
      weapon: { dmg: 22, cd: 1.35, range: 0.2, g: true, a: false, splash: 0.7, fx: 'claw' }, bio: true,
      desc: 'Armored crusher.'
    },
    gloomwing: {
      name: 'Gloomwing', hp: 120, armor: 0, speed: 3.6, r: 0.5, sight: 8, supply: 0,
      weapon: { dmg: 9, cd: 1.0, range: 3, g: true, a: true, fx: 'acid' }, bio: true, air: true,
      desc: 'Flying predator.'
    }
  };

  FC.BUILDINGS = {
    // ---------- Coalition ----------
    hub: {
      name: 'Command Hub', size: 3, hp: 1500, armor: 1, cost: [400, 0], time: 60, sight: 10, supplyGive: 10,
      trains: ['engineer'], dropoff: true, hotkey: 'C', desc: 'Main base. Trains Engineers. Resources are returned here.'
    },
    habitat: {
      name: 'Habitat', size: 2, hp: 400, armor: 1, cost: [100, 0], time: 22, sight: 7, supplyGive: 8,
      hotkey: 'H', desc: 'Housing. +8 supply.'
    },
    extractor: {
      name: 'Extractor', size: 2, hp: 500, armor: 1, cost: [75, 0], time: 20, sight: 7, onVent: true,
      hotkey: 'X', desc: 'Build on a flux vent so Engineers can harvest flux.'
    },
    barracks: {
      name: 'Barracks', size: 3, hp: 1000, armor: 1, cost: [150, 0], time: 40, sight: 8, req: 'hub',
      trains: ['trooper', 'medic', 'grenadier'], hotkey: 'B', desc: 'Trains infantry.'
    },
    turret: {
      name: 'Frost Turret', size: 2, hp: 350, armor: 1, cost: [100, 0], time: 25, sight: 9, req: 'barracks',
      weapon: { dmg: 12, cd: 0.9, range: 7, g: true, a: true, fx: 'bullet' },
      hotkey: 'T', desc: 'Defensive gun. Hits ground and air.'
    },
    armory: {
      name: 'Armory', size: 2, hp: 750, armor: 1, cost: [125, 50], time: 45, sight: 7, req: 'barracks',
      research: ['weapons', 'armor'], hotkey: 'A', desc: 'Researches upgrades. Unlocks Grenadiers.'
    },
    factory: {
      name: 'Factory', size: 3, hp: 1250, armor: 1, cost: [150, 100], time: 50, sight: 8, req: 'barracks',
      trains: ['rover', 'strider'], hotkey: 'F', desc: 'Builds vehicles.'
    },
    airfield: {
      name: 'Airfield', size: 3, hp: 1300, armor: 1, cost: [150, 100], time: 50, sight: 8, req: 'factory',
      trains: ['gunship'], hotkey: 'G', desc: 'Builds aircraft.'
    },

    // ---------- The Rime ----------
    hive: {
      name: 'Hive', size: 3, hp: 1600, armor: 1, sight: 9, spawner: true,
      desc: 'Spawns Rime creatures.'
    },
    spine: {
      name: 'Spine Crawler', size: 2, hp: 450, armor: 2, sight: 8,
      weapon: { dmg: 18, cd: 1.4, range: 6, g: true, a: false, fx: 'spine' }, desc: 'Ground defense.'
    },
    spore: {
      name: 'Spore Tower', size: 2, hp: 400, armor: 1, sight: 9,
      weapon: { dmg: 16, cd: 1.0, range: 7, g: false, a: true, fx: 'acid' }, desc: 'Anti-air defense.'
    },
    matriarch: {
      name: 'Frost Matriarch', size: 4, hp: 4000, armor: 2, sight: 10, spawner: true,
      weapon: { dmg: 20, cd: 1.6, range: 6.5, g: true, a: true, splash: 0.7, fx: 'acid' },
      desc: 'The mind of the Rime on this world.'
    }
  };

  FC.RESEARCH = {
    weapons: { name: 'Weapon Systems', hotkey: 'W', max: 2, levels: [[100, 100, 55], [175, 175, 75]], desc: '+damage for all units.' },
    armor: { name: 'Composite Armor', hotkey: 'R', max: 2, levels: [[100, 100, 55], [175, 175, 75]], desc: '+1 armor for all units.' }
  };

  FC.PLAYER_BUILD_ORDER = ['hub', 'habitat', 'extractor', 'barracks', 'turret', 'armory', 'factory', 'airfield'];
})(window.FC);
