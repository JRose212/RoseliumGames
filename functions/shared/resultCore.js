// What to write when a result is finalized, as a pure function with no
// Firestore calls inside it - reproduces exactly what pokemon-schedule.js's
// submitResult computes today (winnerUid, injury outForWeek flags, the
// bonus-session undo/reapply dance, the chat announcement text). Same
// dual-export convention as boxScoreValidator.js: module.exports for
// Cloud Functions, window.ResultCore for the browser via a plain
// <script> tag. Each caller (browser compat SDK today, Admin SDK for
// the connector later) applies the returned plan with its own Firestore
// calls - that glue is fine to "duplicate," it's not where the risk is.
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ResultCore = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  // input:
  //   matchup: { week, round, homeUid, awayUid, homeScore, awayScore,
  //              winnerUid, status, bonusClearedFromWinner, resultVersion }
  //     - the CURRENT stored state, before this update
  //   homeScore, awayScore, driveSummary, shortSummary - the new values
  //   injuredSlots: [{ uid, slot }] - which roster slots to flag outForWeek
  //   teamBonusSessions: { [uid]: number } - each side's CURRENT
  //     training.bonusSessionsAvailable (home/away uid only)
  //   homeTeamName, awayTeamName - for the announcement text
  //
  // output:
  //   matchupUpdate - fields to update() on matchups/{id}
  //   teamUpdates - { [uid]: fields } to update() on teams/{uid}
  //   announceText - chat message text, or null for a quiet edit
  //   resultVersion - the new matchups/{id}.resultVersion value
  const computeResultWritePlan = (input) => {
    const matchup = input.matchup;
    const homeScore = input.homeScore;
    const awayScore = input.awayScore;

    const winnerUid = homeScore === awayScore ? null : homeScore > awayScore ? matchup.homeUid : matchup.awayUid;
    const isFirstDeclaration = matchup.status !== "final";
    const scoreChanged = homeScore !== matchup.homeScore || awayScore !== matchup.awayScore;
    const previousWinnerUid = matchup.winnerUid || null;
    const winnerChanged = winnerUid !== previousWinnerUid;

    const teamUpdates = {};
    const mergeTeamUpdate = (uid, fields) => {
      teamUpdates[uid] = Object.assign(teamUpdates[uid] || {}, fields);
    };

    (input.injuredSlots || []).forEach(({ uid, slot }) => {
      mergeTeamUpdate(uid, { [`slots.${slot}.outForWeek`]: matchup.week + 1 });
    });

    // A losing team banks a bonus training session for the weeks ahead; a
    // winning team's banked sessions reset to zero. Whenever a game's
    // winner changes - a first result, a blank result filled in, or a
    // correction - the old outcome is undone before the new one applies.
    const matchupFields = {};
    if (winnerChanged) {
      const opponentOf = (uid) => (uid === matchup.homeUid ? matchup.awayUid : matchup.homeUid);
      const bonus = {};
      [matchup.homeUid, matchup.awayUid].forEach((uid) => {
        bonus[uid] = (input.teamBonusSessions && input.teamBonusSessions[uid]) || 0;
      });
      if (previousWinnerUid) {
        const previousLoserUid = opponentOf(previousWinnerUid);
        bonus[previousWinnerUid] += matchup.bonusClearedFromWinner || 0;
        bonus[previousLoserUid] = Math.max(0, bonus[previousLoserUid] - 1);
      }
      matchupFields.bonusClearedFromWinner = 0;
      if (winnerUid) {
        const loserUid = opponentOf(winnerUid);
        matchupFields.bonusClearedFromWinner = bonus[winnerUid];
        bonus[winnerUid] = 0;
        bonus[loserUid] += 1;
      }
      Object.keys(bonus).forEach((uid) => mergeTeamUpdate(uid, { "training.bonusSessionsAvailable": bonus[uid] }));
    }

    // Clears the roster lock saveSnapshot set - this matchup is settled
    // now, nothing left to protect. Harmless if it was never locked.
    mergeTeamUpdate(matchup.homeUid, { rosterLocked: false });
    mergeTeamUpdate(matchup.awayUid, { rosterLocked: false });

    const resultText = winnerUid
      ? `${winnerUid === matchup.homeUid ? input.homeTeamName : input.awayTeamName} defeated ${
          winnerUid === matchup.homeUid ? input.awayTeamName : input.homeTeamName
        } ${Math.max(homeScore, awayScore)}-${Math.min(homeScore, awayScore)} (Week ${matchup.week})`
      : `${input.homeTeamName} and ${input.awayTeamName} tied ${homeScore}-${awayScore} (Week ${matchup.week})`;
    // Editing only the summaries of a final game stays quiet.
    const announceText = isFirstDeclaration ? resultText : scoreChanged ? `Score updated: ${resultText}` : null;

    const resultVersion = (matchup.resultVersion || 0) + 1;

    return {
      matchupUpdate: {
        homeScore,
        awayScore,
        winnerUid,
        driveSummary: input.driveSummary,
        shortSummary: input.shortSummary,
        status: "final",
        resultVersion,
        ...matchupFields,
      },
      teamUpdates,
      announceText,
      winnerUid,
      resultVersion,
      isFirstDeclaration,
      scoreChanged,
    };
  };

  return { computeResultWritePlan };
});
