# Spike: Allye setup inside OpenBot (ALY-327)

Question: can one bot per project run several specs at the same time inside OpenBot, each in its own thread and code copy, with helpers on the model of their role? Observed on a real OpenBot on 2026-12-27 with one separate test bot, a throwaway repository and invented data. Names, ids and paths of that server are left out on purpose.

## Step 1: the uncertain parts

| Part | Result | Evidence |
|---|---|---|
| A thread opened from the main chat of a bot | works | two threads ran at the same time and reported back to the main chat |
| A thread opened from a thread | not offered | the tool says that only the main chat can start one; not called |
| Models of helpers | works on Claude | general subagents asked for sonnet and opus; the session files name `claude-sonnet-5-6` and `claude-opus-5-6` |
| Skill under its own name | works | the folder was registered as `allye-commander`; a thread loaded it, the files below it were there, and the inner `bridge` folder did not appear as a second skill |
| Standing instructions | works on Claude | both threads knew the version line of the workspace `AGENTS.md` without opening a file |
| A code copy per thread | works | two git worktrees in the workspace of the bot; each branch held only its own file, and the repository's own checkout stayed clean |

What else was learned:

- Registering a skill also installs it for the bot that registers it.
- A new bot inherits the access of the bot that creates it. With full access, a list of folders is no limit.
- Not observed: providers other than Claude, a bot with limited access, and what happens to a workspace when its bot is deleted.
