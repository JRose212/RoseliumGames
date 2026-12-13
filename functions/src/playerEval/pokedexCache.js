// Server-side PokeAPI lookup for the one thing teams/{uid}.slots and box
// score entries don't store: a Pokemon's types/ability. Looked up by
// NAME, not id - box score entries only ever carry pokemonName (no id at
// all, confirmed against functions/shared/boxScoreValidator.js), and
// PokeAPI's /pokemon/{slug} endpoint accepts the species name directly,
// so there's no need for a separate id-keyed path just for the handful
// of callers (roster slots) that happen to also have a pokemonId.
// Mirrors the client's own fetchDetail pattern (pokemon-dex.js) but
// backed by a small Firestore cache instead of localStorage, since a
// Cloud Function has no persistent local cache and the payload builder
// touches a lot of Pokemon per eval request (full roster + up to 3
// opponent rosters + every league-leader entry + every historical
// opponent lineup). Types/abilities never change, so there's no TTL -
// once cached, cached for good.
const admin = require("firebase-admin");

const db = () => admin.firestore();
const API_BASE = "https://pokeapi.co/api/v2";

const slugify = (name) =>
  String(name || "")
    .toLowerCase()
    .trim()
    .replace(/['’.]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const fetchFromApi = async (slug) => {
  const response = await fetch(`${API_BASE}/pokemon/${slug}`);
  if (!response.ok) throw new Error(`PokeAPI returned ${response.status} for "${slug}"`);
  const payload = await response.json();
  const types = (payload.types || []).map((t) => t.type.name);
  const nonHidden = (payload.abilities || []).find((a) => !a.is_hidden);
  const ability = (nonHidden || (payload.abilities || [])[0] || {}).ability;
  return { name: payload.name, types, ability: ability ? ability.name : null };
};

// One Firestore read per uncached name, one write to populate it -
// callers should batch via fetchPokemonDetails below rather than call
// this in a tight loop. Falls back to an empty detail (never throws) so
// one unrecognized name (a typo, a since-removed form) doesn't fail the
// whole eval - types/ability are flavor, not load-bearing.
const fetchPokemonDetail = async (pokemonName) => {
  const slug = slugify(pokemonName);
  if (!slug) return { name: pokemonName, types: [], ability: null };
  const ref = db().collection("pokedexCache").doc(slug);
  const snap = await ref.get();
  if (snap.exists) return snap.data();
  try {
    const detail = await fetchFromApi(slug);
    await ref.set(detail);
    return detail;
  } catch (error) {
    return { name: pokemonName, types: [], ability: null };
  }
};

// Dedupes by name and resolves in parallel.
const fetchPokemonDetails = async (pokemonNames) => {
  const uniqueNames = [...new Set(pokemonNames.filter(Boolean))];
  const details = await Promise.all(uniqueNames.map((name) => fetchPokemonDetail(name)));
  return new Map(uniqueNames.map((name, i) => [name, details[i]]));
};

module.exports = { fetchPokemonDetail, fetchPokemonDetails };
