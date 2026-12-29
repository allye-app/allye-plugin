# Observed: Live in OpenCode 2 (ALY-356)

One short real run of 2026-12-29: OpenCode 2.6.7 in the terminal on Linux, installed from npm, in temporary folders, with invented data, signed in with a ChatGPT plan, one OpenAI model. The plugin was built from the branch of this change and put into OpenCode's package cache, so no download of a release was part of the run. OpenCode was paired with the Allye test server.

**The run needed changed time limits.** The test server took 3 to 8 seconds for most signed-in requests. With the limits of the plugin as built, the pinned preferences did not load and no request could be answered from Allye. In the test copy only, these limits were made longer: opening a request and confirming an answer from 2 to 20 seconds, cancelling from 1 to 4, reading the preferences from 3 to 4.7. Rows marked **(longer limits)** were seen only that way. Nothing else in the plugin was changed.

A small recorder in front of `curl` wrote down the body of each request of the scripts, except the pairing and never a header. The rows about the sent data come from it.

> After this run: defect 1 (process name `opencode.exe`) and the preferences half of defect 2 (now 4.5 seconds for OpenCode) were corrected and are covered by tests; neither was seen again in a real OpenCode.

## What was seen

| Part | State |
|---|---|
| The Allye connection | seen: OpenCode falls back to the older protocol and lists 14 tools. A first start took about half a minute to show it as connected |
| `/allye-hooks pair` | seen: device, e-mail and organization are shown and asked before the exchange; until the yes there was only the pairing file, no credential. After it `Paired`, credential mode 600, folder 700 |
| The shell permission for the finish command | seen: OpenCode asks for it when shell commands are set to ask |
| Live: started, working, tool phrases, "needs you", ended, kind `opencode` | seen |
| Live after a turn ended | idle is sent; the screen reads "working", as it does for every idle session |
| Session title | seen, cleaned: from "Password and shell command request" only "shell command request" was sent |
| One helper (`bridge-pathfinder`) | seen under its parent as "Pathfinder" with its description, its own tool line and its result; no second session |
| Permission of a helper | seen in the run of the parent, answered from Allye **(longer limits)** |
| Permission answered in OpenCode | seen; the request at Allye was cancelled at once |
| Permission answered from Allye | seen **(longer limits)**: "Yes" to a shell command, after Allye asked for the password again; OpenCode's screen closed and the command ran. "Yes" to reading a file inside the project needed no password |
| Question answered in OpenCode | seen; cancelled at Allye less than 0.1 seconds later |
| Question answered from Allye | seen **(longer limits)**: the open OpenCode screen closed its question by itself and the agent went on with the chosen option |
| No answer in 100 seconds | seen: Live says "expired — answer in the terminal", OpenCode goes on asking |
| The turn is stopped while a permission waits | seen: cancelled at Allye within a second |
| Calls inside Code Mode | seen: OpenCode offers the Allye tools through `execute`. Live gets `execute` and, with an id of its own, the inner call, for example `memory_save` with "Save a memory" |
| First request and pinned preferences | the read starts with the first request of a session. **(longer limits)** The model saw the text once, also in the second turn; one read per session. Read again after a compaction and after a restart; none for the helper |
| Settings changed while OpenCode runs | seen: the plugin is loaded again, the session goes on, none is reported twice |
| `live off`, `unpair`, revoking the device | seen: every session showed as ended; after `unpair` nothing was sent |
| Forced end of the service | **not noticed** with OpenCode from npm, see defect 1. Noticed after 20 seconds when the same program file is named `opencode` |

**Planted text.** Invented marks stood in a prompt, two shell commands (one as a token), a file that the agent read, a written file and an edit. None was in the recorded data, and none on the Live pages that were looked at. Commands, paths and the text of the preference were not in it either.

## Input fields of OpenCode's own tools

Seen in 2.6.7 with this model: `read` path, limit · `glob` pattern, path, limit · `grep` pattern, path, include, limit, caseSensitive · `shell` command, workdir, timeout · `patch` patchText · `skill` id · `subagent` agent, description, prompt · `question` questions · `execute` code.

- `shell` never came with a description, also when the user asked for one. So Live shows a fixed phrase such as "Run a command".
- This model changes files only with `patch`; `edit` and `write` were not seen.

## Defects

1. **High: a forced end is not noticed when OpenCode comes from npm.** The program file there is `opencode.exe`, also on Linux, and the background service runs under that name. The reporter looks for exactly `opencode` (`owner_find` in `hooks/live-report.sh`), finds no owner and starts no watcher. The sessions stayed open in Live after the service was killed.
2. **High on a slow connection: the limits are too short, without a word to the user.** `hooks/live-answer.sh` gives the opening of a request 2 seconds, and after a miss opens none for 60 seconds. `hooks/session-preferences.sh` gives up after 3 seconds, although 5 are planned; the session then has no preferences until the next compaction. How fast the production server answers was not measured.
3. **Medium: after a failed send the last state can stay unsent.** `flush_loop` in `hooks/live-report.sh` stops when a send fails, and nothing tries again before the next event. Seen twice: "needs you" of a helper's permission was missing in Live for 80 seconds, until the permission was answered, and the last "idle" of a session was never sent. The script is shared, so this is probably the same for Claude Code and Codex.
4. **Medium, in the web app: an open Live page can keep an old request.** With a second request in the same session, the page went on showing the first one as expired, or "Sent, waiting for the session" after the answer had been applied. Reloading the page showed the right one. The cause was not looked for; the slow server may play a part.
5. **Low: every change with `patch` is "high" risk**, also inside the project, so Allye asks for the password. `patch` has no path field, and `inputOf` in `packages/allye-opencode/src/live/answers.ts` needs one to be sure.
6. **Low: the result of `live off` can be wrong.** It said that 4 sessions could not be ended, because the answer took longer than its limit of 1 second; Live showed them ended.
7. **Low: a file name ending in `.md` was missing in a request.** "Read planner.md" was sent, the request panel showed "Read". The cause was not looked for.

One effect to know: after a restart OpenCode 2 takes up a turn that was waiting for an answer and asks the question again. It then comes to Allye as a new request, also when the session is from before the pairing.

## Not observed

- Answering from Allye and loading the preferences with the limits as built.
- "No", "No" with a text, "Yes, always allow", a typed answer, several questions or choices from Allye.
- Two helpers that ask at once; a second OpenCode screen; two folders at once; an answer in the same moment from both sides.
- `live activity off`; `live off` or `unpair` while a request is open; a forced end while a request is open.
- A failed turn, an archived or deleted session, a `/bridge` start with a spec key.
- The guided setup itself, the desktop app, macOS and WSL.
