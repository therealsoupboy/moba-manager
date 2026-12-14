// Patch meta file. meta_strength per hero for the current patch, from -0.15 (gutted) to +0.20
// (overtuned), per questionnaire H4. Heroes not listed are 0 (neutral). Values come from the
// pro-scene notes on the locked hero sheet (patch 7.42 / 7.42a) and should be updated per patch.
export const PATCH = { id: '7.42a', name: 'Obelisk patch 7.42a' };

export const META_STRENGTH: Record<string, number> = {
  'staffsage': 0.15,      // top contested hero
  'galeshot': 0.12,       // most picked
  'bogcroaker': 0.15,     // top meta pick
  'shepherd': 0.12,       // most banned
  'wildcaller': 0.12,     // perma-banned / high contest
  'tusked-ram': 0.1,      // 81% contested
  'umbral-fiend': 0.1,    // top contested support
  'mistknight': 0.1,      // top meta support/offlane
  'brawlbrew': 0.08,      // high WR
  'sawblade': 0.06,       // high offlane WR
  'showrunner': 0.07,     // strong 7.42 WR
  'twinfang': 0.08,       // major pick
  'coinblade': 0.05,      // high contest
  'soulreaper': 0.05,     // heavy contest
  'blazecaller': -0.1,    // nerfed heavily in 7.42
  'oakwarden': -0.05,     // nerfed post-TI
  'redhound': -0.05,      // low pro presence
  'tidewraith': -0.04,    // low pro picks
  'frostshot': -0.03,     // quiet pro showing
  'bex-and-bogg': 0.0,    // new hero, unknown
};
