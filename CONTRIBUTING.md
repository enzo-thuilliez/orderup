# Contributing to OrderUp

Thanks for helping out in the kitchen! By participating you agree to our
[Code of Conduct](CODE_OF_CONDUCT.md).

## Setup

You need Node 24 (see `.nvmrc`; Node 22.13+ works) and npm.

```sh
git clone git@github.com:enzo-thuilliez/orderup.git
cd orderup
nvm use          # optional
npm install      # also installs the git hooks
npm run dev      # server on http://127.0.0.1:7717, kitchen on http://localhost:5173
```

## Scripts

| Command                | What it does                               |
| ---------------------- | ------------------------------------------ |
| `npm run dev`          | Server (watch mode) and Vite dev server    |
| `npm run lint`         | ESLint                                     |
| `npm run format`       | Prettier, writes changes                   |
| `npm run format:check` | Prettier, check only                       |
| `npm run typecheck`    | `tsc -b` for Node packages, `tsc` for web  |
| `npm test`             | Vitest                                     |
| `npm run build`        | Compile Node packages, bundle the web app  |
| `npm run smoke`        | Pack `orderup-cli`, install it, run it     |
| `npm run demo:record`  | Record `docs/assets/demo.gif` from `?demo` |
| `npm run shot`         | Screenshots of `?demo`, for before/after   |

CI runs `lint`, `format:check`, `typecheck`, `test`, `build` and `smoke` on Node 22.13 and 24, on every push to `main` and every PR, then smoke-tests the packed CLI on macOS and Windows. The `ci-pass` check is green only if all of it is.

## Workflow

1. Pick or open an issue. Feature issues are "order tickets".
2. Branch from `main` as `<type>/<issue>-<short-slug>`, e.g. `feat/57-hud-tickets`.
3. Commit with [Conventional Commits](https://www.conventionalcommits.org/):
   `type(scope): summary`, e.g. `feat(web): add coffee break animation`.
   Scopes: `shared`, `server`, `cli`, `web`, `docs`, `ci`, `deps`, `repo`.
   The `commit-msg` hook runs commitlint; `pre-commit` runs ESLint and Prettier on staged files.
4. Open a PR against `main` using the template. CI must be green.
5. Nobody pushes to `main` directly.

## Using Claude Code

The repo ships project permissions in `.claude/settings.json`. Claude Code ignores their
allow rules until you trust the workspace: run `claude` once in the repo and accept the
trust dialog. Deny rules (no force pushes, no pushes to `main`) apply either way.

### Seeing the kitchen

`npm run shot -- --out <folder>` saves four pictures of the demo (overview, cook panel, phone,
20 cooks) and prints their draw calls, in under a minute. Time is faked, so the same code gives
the same pictures: run it before and after a change. It needs Chromium
(`npx playwright install --only-shell chromium`); Claude Code cloud sessions have one.

`npm run test:visual` (after a build) compares the 3D scene with the pictures in `test/visual`,
checks the layout and caps draw calls. CI runs it. Meant to change the picture? Run
`npm run test:visual -- --update`, look at the new pictures and commit them. Do that last, after
merging `main`: two branches that change the scene conflict on these files.

`.mcp.json` gives coding agents two MCP servers. Claude Code asks before it starts them:

| Server            | For                                                | Notes                                         |
| ----------------- | -------------------------------------------------- | --------------------------------------------- |
| `chrome-devtools` | Open the kitchen, read the console, trace, measure | Headless, usage statistics off. Needs Chrome. |
| `context7`        | Current docs of three.js and the other libraries   | Sends the question to `context7.com`.         |

To look at the scene, an agent runs `npm run dev:web`, then opens
`http://localhost:5173/?demo&fps`: the corner shows frame rate and draw calls. On Windows,
`context7` needs `cmd /c npx …`: override it in your own config.

Versions are pinned by hand, in `.mcp.json` and `scripts/mcp-chrome-devtools.mjs`: Dependabot
doesn't read either.

### Your own servers for 3D and sound

These need an app, an account or credits, so they are yours to add, never to the repo. Install
them with `--scope user` or `--scope local`, and keep their keys out of the checkout.

| Server                                                 | For                      | Needs                         |
| ------------------------------------------------------ | ------------------------ | ----------------------------- |
| [Blender Lab](https://www.blender.org/lab/mcp-server/) | Model and clean up props | Blender open on your computer |
| [Meshy](https://docs.meshy.ai/en/api/remote-mcp)       | Generate and rig models  | Meshy account, paid credits   |
| ElevenLabs (`https://api.elevenlabs.io/v1/mcp`)        | Kitchen sounds           | ElevenLabs account, credits   |

Check the licence of anything generated before it goes in the repo.

## Docs to keep in sync

- [docs/architecture.md](docs/architecture.md) when behaviour or the protocol changes.
- [DECISIONS.md](DECISIONS.md) for decisions with trade-offs (add an ADR).
- [CHANGELOG.md](CHANGELOG.md) under `Unreleased` for user-visible changes, plus a changeset
  (`npx changeset`) if `orderup-cli` needs a release for it. See
  [docs/releasing.md](docs/releasing.md).

## Testing hooks safely

Never test the hook installer against your real `~/.claude/settings.json`. Run the CLI
from source in a sandbox instead: a temporary `HOME`, no `CLAUDE_CONFIG_DIR`.

```sh
npm run cli:sandbox -- --install-hooks --port 7799
ORDERUP_SANDBOX_HOME=/tmp/… npm run cli:sandbox -- --doctor --port 7799   # same sandbox again
```

Use a spare port so a kitchen already running on 7717 keeps working.

- Tests get a temporary `HOME` automatically (`test/setup.ts`). A guard fails any test that
  runs with `HOME` or `CLAUDE_CONFIG_DIR` outside the system temp directory.
- `npm run dev` never offers to install hooks.
- When a coding agent is working in your checkout, `dist/` may hold half-finished code.
  Review and try its branches in a separate worktree
  (`git worktree add ../orderup-review <branch>`), not in the checkout it is editing.

## Probing the claude CLI

Crew runs the user's own `claude` CLI, whose flags and stream-json output change between
versions. `scripts/probe-claude-cli.mjs` runs the head chef's arguments (`buildChefArgs`
from the built server, with `--model haiku --max-turns 6`) against your logged-in CLI and
reports what it saw. It needs Claude Code 2.1.217 or later.

```sh
npm run build
node scripts/probe-claude-cli.mjs                  # every case
node scripts/probe-claude-cli.mjs agents budget    # some: agents, worktree-branch,
                                                   # settings-merge, append-system-prompt,
                                                   # budget, flags, station-policy
```

- It makes real runs with your login: on a subscription they use your usage, with an API key
  they cost money. Cases use haiku, except the two `settings-merge` runs that check your own
  model setting and so run on your default model: about $0.55 API-equivalent for every case
  when your default model is Opus, most of it those two runs. `flags` alone costs nothing.
- Each case runs in a throwaway git repo under the temp dir, never in this checkout. Set
  `ORDERUP_PROBE_KEEP=1` to keep those repos for a look.
- It never writes `~/.claude/settings.json`; your settings, hooks and connectors still load,
  like for any `claude` run.
- Raw stream-json goes to `scripts/.probe-out/` (gitignored) and may hold file contents and
  paths of the throwaway repos; the summary goes to stdout and `summary.json`.
- Record what changed in the Follow-ups of ADR-016 in [DECISIONS.md](DECISIONS.md).
