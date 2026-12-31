// materials.js — what parts can be made of. SI units.
//
// stiffness: how hard it is to bend (Young's modulus, Pa).
// limit: the stress we count as "too much" (Pa). For the plastics this is well below
//   the datasheet strength, because printed parts are weaker than solid plastic.
// All numbers are cautious, typical values, not from one real product.

export const MATERIALS = {
  pla:       { name: 'PLA',       density: 1240, stiffness: 2.6e9, limit: 35e6,  fails: 'Breaks', wouldFail: 'would break', printed: true },
  petg:      { name: 'PETG',      density: 1270, stiffness: 1.8e9, limit: 30e6,  fails: 'Breaks', wouldFail: 'would break', printed: true },
  nylon:     { name: 'Nylon',     density: 1010, stiffness: 1.3e9, limit: 28e6,  fails: 'Breaks', wouldFail: 'would break', printed: true },
  aluminium: { name: 'Aluminium', density: 2700, stiffness: 69e9,  limit: 240e6, fails: 'Bends for good', wouldFail: 'would bend for good', printed: false },
};

// How much a material gets thinner when stretched (Poisson's ratio). It differs a little
// per material (0.33–0.40), but it hardly changes the stress, so we use one value. That
// makes changing the material instant.
export const POISSON = 0.35;

// Parts of your own that are magnetic. Not on the lists: you choose them on the Model page.
// Neodymium magnets are pressed powder: hard, and they break like a cup (typical values of makers).
export const MAGNET_MATERIALS = {
  magnet: { name: 'a neodymium magnet', density: 7500, stiffness: 160e9, limit: 75e6, fails: 'Breaks', wouldFail: 'would break', printed: false },
  iron: { name: 'soft iron', density: 7870, stiffness: 210e9, limit: 180e6, fails: 'Bends for good', wouldFail: 'would bend for good', printed: false },
};

/** What a part of your own is made of. materials: { part id: name }, as chosen on the Machine page. */
export const materialOf = (part, materials) => MAGNET_MATERIALS[part.magnet?.kind] ?? MATERIALS[materials?.[part.id] ?? 'pla'];
