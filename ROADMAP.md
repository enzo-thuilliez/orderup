# Roadmap

The order of work: make the observer worth installing, then make it beautiful, then go past a
view, then ship the crew.

## Where OrderUp stands

Running and managing coding agents is a crowded place:
[agent-office](https://github.com/AgentSystemLabs/agent-office),
[pixel-agents](https://github.com/pablodelucca/pixel-agents) and Claude Code's own agent view
already do it. OrderUp is the kitchen you leave open next to them. It watches the sessions you
already run, needs no setup beyond `npx orderup-cli`, spends no token, sends nothing off your
machine, and is lovely to look at. It will not become a terminal, an IDE, a hosted service or
another way to launch agents. The crew is an option on top of the kitchen, never a condition to
enjoy it.

## 0.1: Observer and a walkable kitchen (released)

Watch every Claude Code session as a cook: hooks and transcript tail, the four states, commis
for subagents, the ticket rail. Orbit overview and first-person walk. `?demo` mode and a README
GIF.

## 0.2: Observer worth installing

[Milestone](https://github.com/enzo-thuilliez/orderup/milestone/3). States you can trust, a bell
you hear when a session needs you, a way back to its terminal, a scene light enough to stay open
all day, and a demo to try before installing.

## 0.3: Art overhaul

[Milestone](https://github.com/enzo-thuilliez/orderup/milestone/4). Real models within a size
budget, a rigged cook you recognise, light and sound.

## 0.4: Beyond a view

[Milestone](https://github.com/enzo-thuilliez/orderup/milestone/5). Failures, a context gauge,
other coding agents, a plugin install, a recap of the day.

## V1: A brigade you can talk to

[Milestone](https://github.com/enzo-thuilliez/orderup/milestone/1). A head chef run by the server
through the user's own `claude` CLI (ADR-015), with cooks at fixed stations: hot, garde-manger,
commis, pastry and dish (ADR-016). Walk up, press F and talk to the head chef; it dispatches the
work and its reports land on a whiteboard at the pass. Watch any cook read-only. Local SQLite for
crew state and history. Command channel secured.

The server half is merged. The kitchen has no crew interface yet and no release contains crew
mode.

## V2: Scheduled crew

Crew roles on schedules that pick up order tickets (issues) and build OrderUp through PRs.
(npm publishing as a single bundled package landed early, in 0.1.0: ADR-013.)

## Open crew issues

What happens to the issues opened before this order of work:

| Issues                                        | Plan                                                         |
| --------------------------------------------- | ------------------------------------------------------------ |
| #22, #23, #25, #26, #27, #31, #33, #50 to #56 | Kept for V1, after 0.4                                       |
| #32 toon art pass                             | Folded into the 0.3 issues, mainly #105, #106 and #108       |
| #34 Chinese kitchen                           | The first theme after 0.3, once a theme can swap real models |
| #35 cooks talking through the chef            | After V1                                                     |
