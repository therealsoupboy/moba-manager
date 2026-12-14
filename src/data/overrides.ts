// Hand-set combo and counter overrides from the locked hero sheet, using original hero names.
// Group entries ("any big-cleave carry") are expanded to the named examples.

export interface ComboOverride { a: string[]; b: string[]; strength: number; why: string; }
export interface CounterOverride { counter: string[]; countered: string[]; strength: number; why: string; }

export const COMBOS: ComboOverride[] = [
  { a: ['Tusked Ram'], b: ['Stormcleaver', 'Axethrower', 'Skyrigger'], strength: 8, why: 'Empower cleave + Skewer/Reverse setup' },
  { a: ['Tetherlight'], b: ['Skyrigger', 'Boulderkin', 'Riftrider'], strength: 9, why: 'Relocate dives and tether sustain on a tempo core' },
  { a: ['Twinskull'], b: ['Axethrower', 'Mauler'], strength: 7, why: 'Attack speed buff stacking on early burst' },
  { a: ['Mindwall'], b: ['Mirage', 'Riftrider'], strength: 7, why: 'Ion shell and wall illusions' },
  { a: ['Singularity'], b: ['Faultline', 'Archon'], strength: 9, why: 'Singularity into big AoE follow-up' },
  { a: ['Stillhand'], b: ['Blazecaller', 'Skyscribe', 'Archon'], strength: 8, why: 'Time lock for AoE nukes' },
  { a: ['Umbral Fiend'], b: ['Tidewraith', 'Shoalsinger', 'Abyssal'], strength: 7, why: 'Disruption illusions of the carry' },
  { a: ['Wronged Wing'], b: ['Veiled Edge', 'Frostshot'], strength: 6, why: 'Armour aura on physical early cores' },
  { a: ['Ironhorn'], b: ['Skyfather', 'Grovewalker'], strength: 6, why: 'Cross-map charge with global follow-up' },
  { a: ['Stormherald'], b: ['Shieldwall', 'Stillhand'], strength: 7, why: 'Field + arena/time lock area lock' },
  { a: ['Mistknight'], b: ['Emberblood'], strength: 6, why: 'Shield and borrowed time on a self-damage core' },
  { a: ['Bogcroaker'], b: ['Riftfiend', 'Thundersprite', 'Rampage', 'Galeshot'], strength: 8, why: 'Mana/damage echo and songs on spell-heavy tempo cores' },
  { a: ['Staffsage'], b: ['Umbral Fiend', 'Faultline', 'Galeshot'], strength: 8, why: 'Brawling enabled by early disruption setup' },
];

export const COUNTERS: CounterOverride[] = [
  { counter: ['Spellbane'], countered: ['Coilqueen', 'Thundersprite', 'Ashen King', 'Bogcroaker'], strength: 7, why: 'Mana burn punishes mana-reliant heroes' },
  { counter: ['Bloodgrin'], countered: ['Mirage', 'Shoalsinger', 'Pack of Moles'], strength: 7, why: 'Counter helix shreds illusions and clones' },
  { counter: ['Ironhorn'], countered: ['Longbarrel', 'Frostshot'], strength: 6, why: 'Charge reaches immobile ranged cores' },
  { counter: ['Pyrelord'], countered: ['Goldrot', 'Gnawer', 'Emberblood'], strength: 7, why: 'Removes passives and self-buffs' },
  { counter: ['Hushblade'], countered: ['Thundersprite', 'Archon', 'Gearwright'], strength: 6, why: 'Global silence vs spell-reliant heroes' },
  { counter: ['Rimewraith'], countered: ['Emberblood', 'Goldrot', 'Plaguedoctor', 'Bogcroaker'], strength: 8, why: 'Heal block' },
  { counter: ['Faultline'], countered: ['Pack of Moles', 'Webmother', 'Shepherd'], strength: 7, why: 'Big AoE punishes units' },
  { counter: ['Carapace'], countered: ['Thundersprite', 'Skyfather'], strength: 6, why: 'Reflect and mana burn vs burst casters' },
  { counter: ['Cogfist'], countered: ['Longbarrel', 'Gillslip', 'Prismguard'], strength: 6, why: 'Hookshot catches backliners' },
  { counter: ['Deepguard', 'Coinblade', 'Skyfather'], countered: ['Smokestep', 'Cinderbow', 'Loomskitter'], strength: 6, why: 'Reveals invisible heroes' },
  { counter: ['Venomwing'], countered: ['Mirage', 'Gnawer'], strength: 6, why: 'Break disables key passives' },
  { counter: ['Sawblade'], countered: ['Hookjaw', 'Emberblood'], strength: 6, why: 'Pure damage and armour vs strength cores' },
  { counter: ['Umbral Fiend', 'Thief of Spells'], countered: ['Shepherd', 'Brawlbrew', 'Bogcroaker'], strength: 7, why: 'Purge and spell steal disrupt buffs and summons' },
];
