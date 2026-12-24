---
description: Open the OrderUp kitchen in the browser
allowed-tools: Bash(npx -y orderup-cli:*)
disable-model-invocation: true
---

Run `npx -y orderup-cli` with the Bash tool, in the background: it is a server and keeps running.
It opens the kitchen in the browser, or the one that is already running.

Then say in one short sentence that the kitchen is open at http://127.0.0.1:7717. Do nothing else.
If the command fails, show its error.
