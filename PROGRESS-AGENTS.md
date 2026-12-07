# Player agents: progress (Dec 7 2026)

Session may be cut off by the weekly Claude limit. Pick up at the first unticked box.

## Design (same block, names and wording in all four games: `// ===== PLAYER AGENTS =====`)
- 36 invented agents. A player's agent = FNV hash of `agent|<id>`; nothing is stored on players.
- Styles (they scale reactions only, so a neutral relationship changes no price):
  - Hard bargainer: sours x1.5, warms x0.75, chance x1.0, price x1.25, forgets 25% a season
  - Loyal:          sours x1.0, warms x1.25, chance x1.25, price x0.75, forgets 15%
  - Money first:    sours x1.0, warms x1.0,  chance x0.6,  price x1.0,  forgets 35%, money lever x1.25
- Relationship -100..100 per agent, user's club only: `G.agentRel = {club, season, v:{agent:n}, done:{pid:[worst,best]}}`.
  A new club (manager moves) starts neutral.
- Events: offer under 92% of ask = lowball (-10 to -35); signing at 98%+ = +10 to +25; release = -25.
  One player can only count once each way per season (`done`), so repeating a deal can't farm it.
- A player's own deals this season don't change HIS price or chance: only the agent's other clients.
- Effect: chance += 0.2 x rel/100 x style.chance; ask x= 1 - 0.08 x rel/100 x style.price.
- Season rollover: each value shrinks by the style's "forgets" share; under 3 is dropped.
- UI: "Agent: <name> · <style> · Relationship: <word>" on the player card and every contract screen.
- Soccer's (and hockey's) pay picker gains -20% / -10%, or there is no way to lowball.

## Steps
- [x] soccer: engine, UI, harness check `agents`
- [x] baseball
- [x] football (edit `football/src/`, then `node football/tools/assemble.js`)
- [x] hockey (last; another session is editing `hockey/`)
- [x] browser check (127.0.0.1:8167)
- [x] all four harnesses pass (soccer 339, baseball 241, football 229, hockey 1819), docs, local commits. Not pushed, not merged.
