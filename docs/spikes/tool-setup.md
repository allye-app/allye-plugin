# Observed: guided setup in Claude Code, Codex, OpenCode, Pi and OMP (ALY-329)

What was really run with [docs/setup-tools.md](../setup-tools.md) on 2026-12-28, and what was not. No tool was installed for this. Test data only; private names and paths are left out.

| Tool | Conversation with the guide | Commands and files | State |
|---|---|---|---|
| Claude Code 2.1.358 | observed, except the sign-in, the reload and the question tool | plugin install, second install and update check run for real in an empty home folder | **partly observed** |
| Codex | not observed | the install blocks and the look run in temporary home folders, with an imitated `codex` | **not observed** |
| OpenCode 1 | not observed | the install and update blocks and the look run in temporary home folders, with an imitated `opencode` | **not observed** |
| Pi | not observed | only the look, on made-up settings files | **not observed** |
| OMP | not observed | only the look, on made-up settings files | **not observed** |

## Claude Code

Four fresh agent conversations on Claude Sonnet 5.6 followed the guide from a local commit. Every command ran in a temporary home folder that held a personal `CLAUDE.md`, a foreign connection with a planted false key, and the code folder of a test project. A person was imitated by another agent. Allye was reached through the connection of the test computer, so the real sign-in was not part of it.

| Part | Result |
|---|---|
| First run | two answers: one yes for the plugin with its connection, and the project. The code folder was found and recognized by Allye; nothing had to be created, so there was no third question |
| Plugin | installed from the public marketplace; version and commit were those of release 3.1.0. A second install and an update check changed nothing |
| Second run | installed nothing, asked only whether to add a project |
| Third run, another home folder: a foreign connection `allye` with a planted key | stopped before any install and showed only its address and the name of the extra setting. It went on after the user had removed the entry |
| A code folder that Allye does not know | one final list with the link file and its content; written only after the yes, not committed. The project was called "not ready", with the reason |
| Fourth run: a code folder whose `.mcp.json` brings another `allye` | found by the look; the folder was called "not ready" with a warning, and nothing in it was changed |
| Removal | the list named each item. The plugin, its marketplace and the setup folder went after a yes; the link file, the code and the foreign connection stayed |
| The user's own things | personal `CLAUDE.md`, foreign connection and code folder were the same afterwards; the planted key was never shown |
| Test version | the guide came from a local commit and the plugin from the release; all runs said so |

The runs showed unclear places in the guide, which were corrected afterwards: the way back from the release download, when a project is recommended, what is said when no question is needed, what a second run checks, a folder that Allye does not know, and the order of sign-in and reload in the other tools (found by reading only). After the reviews the look moved from pasted text into `install/setup-look.mjs`; the fourth run used it. Smaller corrections after that run were tested offline only.

## Not observed anywhere

A clone from the final list, several projects at once, Node.js installed through this guide, an update from one release to a newer one, and the start from a released version.
