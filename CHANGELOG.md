# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- ADR-016: the V1 crew is a head chef plus fixed stations (hot, garde-manger, commis, pastry,
  dish) run as Claude Code subagents. The user talks only to the head chef, reports land on a
  whiteboard, and cooks can be peeked at read-only.
- Kitchen (web): the bell rings for real. A sound when a cook needs you and a softer one when
  a turn finishes, an opt-in browser notification that opens the cook's panel, and the number
  of waiting cooks in the tab title and icon. Settings under the bell button or `M`.
- Wire protocol: crew types for V1, per ADR-016: the fixed stations, `Ticket`, report cards,
  `talk` / `assign` / `stop` / `approve` / `send-back` commands addressed to the head chef
  only (with a `parseCrewCommand` validator) and their typed `ack` / `error` replies, peek
  data, and `crew.run.*`, `crew.message.delta`, `crew.budget.exceeded`, `crew.card.*` and
  `crew.peek` events, plus optional `station` and `crewState` on sessions and subagents.
  Types only; nothing uses them yet.
- Server: crew persistence in `~/.orderup/orderup.db` with `node:sqlite` (no new dependency):
  versioned migrations, `runs` and `usage` tables and a per-day usage total for the budget cap.
  Not used by the running server yet.
- Server: GitHub ticket source that polls `gh issue list` for each brigade repo, keeps the
  last good list when `gh` is missing, logged out or failing, and reports its status in a new
  `crew.tickets` message. Not started by the server yet.
- CLI: brigade config with `orderup crew status` and `orderup crew set` (`--repo`, `--model`,
  `--station-cap`, `--global-cap`, `--budget`), saved in a new `brigade_config` table; station
  definitions as data with their `--agents` JSON and hash; opt-in
  `orderup crew install-agents` / `uninstall-agents` for `.claude/agents/` fallback files (diff
  and confirmation first); a `--crew` start flag (stored only, no runner yet); and crew checks in
  `orderup --doctor` (Claude Code 2.1.217+, login, station files).
- Server: authenticated crew command channel. With `--crew`, a fresh per-start token is
  written to `~/.orderup/command-token` (`0600`) and injected into the kitchen page; every
  crew command must pass the Host/Origin checks, the token and `parseCrewCommand`, within 10
  per second per connection (else a new `rate_limited` error code), before it reaches a
  `CrewController`. The stub controller answers
  `crew_disabled` until the runner lands; without `--crew` every crew command gets
  `crew_disabled`.
- Server: crew runner core. With `--crew` the server can run the head chef as your own
  `claude -p` (stream-json, stations via `--agents`, max 30 turns) in a per-task git worktree
  under `~/.orderup/worktrees`, with a push guard that refuses the default branch for the chef
  only, at most 3 chef processes, the daily usage cap enforced before and during a run, and no
  child left behind on close. Run usage and owned sessions are saved (new `owned_sessions`
  table). Not reachable from the kitchen yet (#20).
- Server: crew commands reach the head chef. With `--crew`, `talk` starts a chef run that
  continues the last talk's conversation, `assign` starts one on a GitHub issue (the chef reads
  it with `gh issue view`) and acks its card id, and `stop` kills the latest run. The chef gets
  its instructions with `--append-system-prompt`: stations only, the caps, merging station
  branches, no push to the default branch, and one report block per task.
- Repo: `scripts/probe-claude-cli.mjs` probes your real `claude` CLI with the head chef's
  arguments in throwaway repos (uses your subscription or API key). Findings for Claude Code
  2.1.301 are recorded in the Follow-ups of ADR-016.
- Docs: a "Working from an issue" section in `AGENTS.md` for coding agents: dependencies to
  check first, branch and PR body shape, CHANGELOG and conflict rules, one sqlite migration per
  open PR, `gh api` for GitHub, and the checks to run before pushing.
- Kitchen (web): a "Needs you" list of waiting cooks, longest wait first. Click one, or press
  `N`, to fly to it and open its panel, which copies its directory or the command that resumes
  the session.
- A session stopped by a rate limit, a login, billing or server error now shows it: smoke at
  the station and the reason in the "Needs you" list. Run `orderup --install-hooks` again to
  add the new hook.
- Context gauge: a pot on each cook's station fills up with the session's context and turns
  red past 80%. The panel shows the figures and the model.
- Kitchen (web): the pots on the stoves are now real 3D models, shipped in the package. The
  kitchen can load more of them.
- Kitchen (web): text selected in the cook panel stays selected while it updates. Press `L`
  for a plain list of the cooks, which screen readers can read too.
- Kitchen (web): a new page on a ticket rail, from phone to wide screen. Counts per state at
  the top, a red ticket for cooks who need you, name tags that never cover each other,
  `Ctrl+K` to go to any cook, board or setting, and every shortcut on `?`.
- Kitchen (web): cooks really use their kitchen. They hold the knife, the tongs and the
  rolling pin, open the oven and the fridge, toss the pan, put the plate on the pass, ring the
  bell by hand and catch their ticket. They wave when you click them and walk around you.
- Service report: press `R` for a receipt of your day, with time cooking, time spent waiting
  for you, tools and tokens. Save it as an image; repo names are hidden unless you ask.
- Claude Code plugin: get the hooks with `/plugin install`, with no change to `settings.json`.
  `/orderup:open` opens the kitchen, and `orderup --doctor` knows about both ways to install.
- One kitchen per repo: the page first asks which repo to cook in, then shows only its cooks,
  worktrees included. The bell still rings for every repo, and the kitchen's name tells how
  many cooks wait elsewhere. `K` goes back to the list.
- Issue board: with `--crew`, the open GitHub issues of the crew's repo hang on the kitchen
  wall. Click the board, press `I`, or press `F` in front of it for the whole list, with
  links.
- Pull request board: with `--crew`, the open pull requests of the crew's repo hang next to
  the issues, with their checks, review and branch. Click it or press `P` for the list, with
  links.
- Cook panel: a live terminal and the changes of each cook, commis included. With `--crew`,
  press `C` or the Chef button to talk to the head chef, follow the work and stop it.
- Report board: with `--crew`, the head chef's reports hang on the wall. Press `O` to read
  one, approve it or send it back with a comment. A new report rings "Order up!" and can show
  a notification.
- List of cooks on the right (`L`): who does what and how many tokens they used. With
  `--crew`, also what the crew spent today and in all, and how much of your Claude plan is
  left.
- Hand an issue to the head chef from the issues board (`--crew`), then follow the work there
  and open the report.
- ADR-017: one kitchen per repo, picked on arrival from local checkouts, with a HUD (cooks,
  cost, tokens, spend, plan limits), a cook panel with a live terminal and a Changes tab, and
  Issues, Pull requests and reports boards on the walls. Prompt text may show in the terminal
  only over the authenticated crew channel, from memory.
- Server: the kitchen page can ask what a cook changed (`cook.changes`): files and a git diff
  capped at 200 KB, for an observed session, the head chef's task or a station's worktree. No
  panel shows it yet.
- Server: live log of a cook (`cook.log.open`): Claude's text, tool calls, results and edits,
  the last 500 kept in memory and sent only to the page that opens it. Prompts show with
  `--crew` only. No panel shows it yet.
- Server: report cards. With `--crew`, each task handed to the head chef gets a card that
  survives a restart: cooking, ready, read, approved or sent back with a comment. The board
  that shows them comes later.
- Server: after a crash, `orderup --crew` marks the interrupted runs as failed, gives their
  cards back to you, and removes crew worktrees that hold no work. It names the ones it keeps
  because their changes are nowhere else.
- Server: with `--crew`, the kitchen knows how much of your Claude plan's 5-hour and weekly
  limits is used, and starts no new chef run from 90% of the 5-hour limit on. The gauge that
  shows it comes later.

### Fixed

- Stale and throwaway cooks leave the kitchen: an idle cook walks out after 10 minutes,
  sessions already stale when OrderUp starts never appear, and sessions under the temp dir
  are ignored.
- Kitchen (web): readable in small windows and on phones. The overview starts with every cook
  in view, labels stay inside the window, the help no longer covers the status, and a tap on a
  cook opens its panel.
- Server: the crew runner, finished. The head chef and its stations show up in the kitchen
  as crew cooks. Writing stations can edit and commit without a prompt they cannot answer
  (never push), denied tool calls and station branches are reported, a chef run keeps going
  past its first result while stations work in the background, tokens now include the
  stations, a run the CLI stops on its budget counts as reaching the daily cap, a run no
  longer starts with less than $0.10 of the cap left, and `assign` refuses a ticket repo that
  is not `owner/name`.
- Subagents running in the background stay next to their chef until they really finish, and
  show their own work instead of the chef's. Run `orderup --install-hooks` once to add the two
  hooks this needs; `orderup --doctor` tells you if they are missing.
- The bell stops when you press Esc or deny a permission, and after 2 hours for a session nobody
  answers, such as a closed terminal. It works with the hooks you have; on Claude Code 2.1.335
  and later, `orderup --install-hooks` adds the one made for this.
- OrderUp frees the memory it kept for sessions that left the kitchen.
- Repo: the PR title check runs again. GitHub now blocks its `pull_request_target` trigger by
  default, which left every pull request unmergeable; it uses `pull_request` instead.

### Changed

- Repo tooling: actions pinned by SHA, PR titles and secrets checked in CI, Dependabot,
  issue forms and labels as code.
- Dependabot no longer proposes major TypeScript upgrades; those need a deliberate migration.
- Kitchen (web): much lighter to leave open. About 75 draw calls instead of 450 with 5 cooks,
  and fewer frames when nobody moves or the kitchen is empty.
- Live demo: try the kitchen in the browser at https://enzo-thuilliez.github.io/orderup/
  before installing anything.
- Tooling: `npm run shot` takes before/after pictures of the kitchen, and `.mcp.json` gives
  coding agents Chrome DevTools and library docs.
- CI: `npm run test:visual` fails when the 3D scene changes without its reference pictures, or
  when draw calls climb.
- New look (web): served on blue. Kitchens use blue tape because no food is blue: here blue is
  OrderUp, and each cook state is a food colour, the same everywhere.
- The kitchen is served on an enamel tray, on a checked cloth, among giant cutlery. The cloth
  lights up in a cook's colour when they need you or finish, a coaster under each cook shows
  their state, and the graphics quality adapts to your computer.
- A kitchen modelled by hand: a wood-fired bread oven, ranges, a charcoal grill, a salad bar,
  a pastry bench, a sink full of dishes, a long pass with stools, and a terrace. Each station
  can be told apart at a glance.
- Opening the page prints an order ticket with the real steps, then a cloche lifts on the
  kitchen. When something is wrong (OrderUp not running, connection lost, no 3D, empty
  kitchen), a screen says what happened, what still works and what to do.
- Small order tickets tell you what just happened: a cook needs you, finished or stopped and
  why, with a button that takes you there. Similar ones are grouped, and they wait while you
  read them.
- New cooks, modelled by hand: each session gets its own face, hair, hat and apron. They have
  expressions, chop, stir and plate, carry the dish to the pass, take a ticket, chat on their
  break, look dizzy when a turn fails, and wave when you click.

## [0.1.0] - 2026-09-27

First release on npm: `npx orderup-cli`.

### Added

- Package: `orderup-cli` ships as one self-contained package (the CLI, server and built
  kitchen bundled together, with `ws` and `jsonc-parser` as its only dependencies), checked
  on Linux, macOS and Windows with Node 22.13 and 24.
- Releases are published from GitHub Actions with npm provenance.
- Monorepo scaffold: `shared`, `server`, `cli` and `web` workspaces building with stub code.
- Wire protocol types for observed and crew cooks, with a reserved command channel.
- Tooling: TypeScript, ESLint, Prettier, Vitest, lint-staged, commitlint, GitHub Actions CI.
- Docs: architecture, decisions log, roadmap, contributing guide, security policy.
- Server: `POST /hook` intake, session reducer and timers, transcript tail with token usage,
  WebSocket `/ws` with snapshot and diffs, Host/Origin checks, static serving of the web app.
- Kitchen (web): procedural low-poly kitchen with stations, the pass and its bell, a ticket rail
  and a patio out back; one cook per session placed and animated by state, commis for
  subagents, speech bubbles with the current file or command, token tickets.
- Kitchen (web): orbit overview and first-person walk (Tab), wave (E), cook panel (F or click)
  with live activity, and a crew chat placeholder.
- Kitchen (web): reconnecting WebSocket client and a `?demo` mode that runs without a server.
- CLI: `orderup` serves the built kitchen on `127.0.0.1:7717` and opens it in the browser,
  including the Windows browser from WSL. Flags: `--port`, `--no-open`, `--demo`,
  `--install-hooks`, `--uninstall-hooks`, `--help`, `--version`. A second `orderup` opens
  the running kitchen instead of failing.
- CLI: Claude Code hook installer. Shows the diff of `settings.json` and asks first, keeps a
  `settings.json.orderup-bak` backup, merges with your hooks, is idempotent, and uninstall
  removes only OrderUp's entries. Offered on start when hooks are missing, never automatic.
- CLI: hooks never slow Claude Code down. A tiny Node forwarder always exits 0, gives up
  after 1.5 s, stays silent when OrderUp is down, and runs in the background on Claude Code
  2.1.119+.
- CLI: hooks run Node by absolute path, so they work without your shell's PATH (nvm, fnm,
  volta). The installer warns when that Node belongs to a version manager, and `orderup`
  warns at start if it's gone.
- CLI: `orderup --doctor` checks hook entries, their Node, the server, recent events, and
  sends a live test event through the installed hook.
- Server: `GET /health` reports `lastHookAt`.
- Kitchen (web): per-state cook animations. Working cooks chop, stir or taste with steam over
  the station; waiting cooks ring the bell and bounce under a "!"; done cooks carry the plate to
  the pass and pop an "Order up!"; idle cooks sip, stretch and look around, each on their own
  rhythm. Poses blend instead of snapping.
- Kitchen (web): commis pop in beside their chef, help while the chef works, and wave goodbye
  before they leave.
- Kitchen (web): honours `prefers-reduced-motion`: cooks go straight to their spot and hold
  still poses, with no hops, pops, steam or bubble animations.
- Kitchen (web): `?demo=N` runs the demo with up to 40 cooks, and `?fps` shows frame rate,
  frame and animation time and draw calls. Cook figures are 7 meshes instead of ~23.
- Dev: `npm run cli:sandbox` runs the CLI with a temporary `HOME`; tests always get one, and a
  guard fails any test that escapes it.
- Kitchen (web): `?demo` renders the same frames on every run (ticket sway no longer
  random), so it can be recorded.
- README: demo GIF of the `?demo` kitchen, recorded with `npm run demo:record`
  (Playwright on a fake clock, 15 s seamless loop).

### Fixed

- CLI: installing or removing hooks keeps `settings.json` as it was: key order, indentation,
  one-line arrays and line endings. The diff shows only OrderUp's entries.
- CLI: `npm run dev` no longer offers to install hooks into your real `settings.json`.
