// arranger.js — loads the library that arranges diagrams (ELK), only when it is needed: 1.5 MB.

let elk = null;

export async function arranger() {
  elk ??= import('elkjs/lib/elk.bundled.js').then(({ default: ELK }) => new ELK());
  try { return await elk; } catch (error) { elk = null; throw new Error('The arranging part couldn’t load. Check the internet connection and try again.', { cause: error }); }
}
