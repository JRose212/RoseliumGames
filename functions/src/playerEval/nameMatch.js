// Pokemon-name matching helper. team.slots[].pokemonName comes straight
// from PokeAPI's list endpoint (always lowercase, e.g. "slaking") since
// that's what the draft UI picks from, but box score entries get a
// differently-cased display name (e.g. "Slaking") from wherever results
// are recorded. The two never reliably match by strict string equality -
// same inconsistency the client already works around with its own
// normalizePokemonName (pokemon-schedule.js) for Player of the Week
// search. This is that same normalization, shared by every Player Eval
// file that compares a roster name against a box-score name.
const slugify = (name) =>
  String(name || "")
    .toLowerCase()
    .trim()
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const sameName = (a, b) => slugify(a) === slugify(b);

module.exports = { slugify, sameName };
