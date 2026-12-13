// Builds the roster[] / upcoming[].opponentRoster[] shape - same for
// both, just pointed at a different team doc.
const { ALL_SLOTS, SLOTS } = require("./evalConstants");
const { totalStatsObject } = require("./leagueScan");
const { fetchPokemonDetails } = require("./pokedexCache");
const { sameName } = require("./nameMatch");

const buildRosterSection = async (teamDoc, observations) => {
  const slots = (teamDoc && teamDoc.slots) || {};
  const filled = ALL_SLOTS.map((slot) => ({ slot, entry: slots[slot] })).filter((x) => x.entry);
  const details = await fetchPokemonDetails(filled.map((x) => x.entry.pokemonName));

  return filled.map(({ slot, entry }) => {
    const detail = details.get(entry.pokemonName) || {};
    const playerObs = observations.filter((o) => sameName(o.pokemonName, entry.pokemonName));
    const groupsStarted = [...new Set(playerObs.map((o) => o.group))];
    const seasonStats = {};
    groupsStarted.forEach((group) => {
      seasonStats[group] = totalStatsObject(
        playerObs.filter((o) => o.group === group),
        group
      );
    });
    return {
      slot,
      pokemonName: entry.pokemonName,
      types: detail.types || [],
      ability: detail.ability || null,
      starts: playerObs.length,
      slotsPlayed: [...new Set(playerObs.filter((o) => SLOTS.indexOf(o.slot) !== -1).map((o) => o.slot))],
      seasonStats,
    };
  });
};

module.exports = { buildRosterSection };
