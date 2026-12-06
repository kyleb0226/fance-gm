# NEXT: players can say no (handoff note, Dec 5 2026)

Kyle's request, word for word:
> players should say no and stuff like that from time to time, especially if you're in a bad league
> or not paying them extra, or in a lower tier, just really a less prestigious league.

Not started. Nothing is coded yet. This note is the whole handoff: the other account picks it up here.

## What to build (in ALL four games, in one change: soccer, baseball, hockey, football)
When you try to sign a free agent, buy or trade for a player, or re-sign your own player, he can
REFUSE. How likely that is depends on:
- **League / tier prestige.** A lower tier or weaker nation/league means more refusals. A star
  turning down a 2nd-tier club should be common.
- **Money vs. his ask.** Paying at or below his asking wage means more refusals. Paying above it
  (say +10–30%) wins him over, so money is the lever that fixes a bad league.
- **Team quality / prestige / recent success.** A good team, or a winning team, is easier to sign.
- **Player quality vs. team.** A star joining a bad team refuses more; a fringe player rarely does.
- **Playing time** (nice to have). He refuses more if he'd be a backup behind better players.
- **Loyalty / age** (nice to have). Older players are happier to settle; young stars want big stages.

It should be shown, not hidden. Before you offer, show "Interest: High / Medium / Low / Won't
talk", with a one-line reason ("wants a top-tier club", "asking $X, you offered $Y"). A refusal gives
a short message in the inbox or a toast, like "Declined: wants Champions-level football".

## Existing code to reuse first (found Dec 5; read before building)
| Game | Already there | File |
| --- | --- | --- |
| soccer | `acceptTransferOffer` / `rejectTransferOffer` (~line 5670), `declineDealOffers` (~12113). Has 4 nations × 2 tiers, so tier prestige is easy | soccer/index.html |
| baseball | `ifaInterest` (~9704) = intl FA interest; extend the idea to MLB FA and trades | baseball/index.html |
| hockey | `sellWillingness` (~522), `acceptOffer` (~7646), `fanMood` (~1458) | hockey/index.html |
| football | `faInterest` + `recruitInterest` (src/06b-scouting.js), `basePrestige` (src/03-season.js) | football/src/ → `node football/tools/assemble.js` |

Search each game for where an FA signing, re-signing or incoming transfer is completed, and add the
"does he agree?" check there. The AI teams should face the same rule, so it stays fair.

## Rules (see hub CLAUDE.md + ~/.claude/CLAUDE.md)
- Same feature in all four games, in the same change.
- Refusal rolls must use the game's seeded RNG, not Math.random, so simtests stay deterministic.
- Readable code: header/why-comments, lines under 110 characters, small functions, `// ===== SECTION =====` banners.
- Add a simtest check per game, for example: over a season, a low-tier or bad team is refused more
  than a top team, and overpaying lowers refusals. Then run all four simtests:
  `node <game>/tools/simtest.js`.
- `node build.js`, then check in the browser at http://127.0.0.1:8150 (NOT localhost, which holds
  real saves).
- Commit when done. A push to main is a PUBLIC Pages deploy: ask Kyle before pushing.
- Model: Opus. This is design and tuning work across four games.
