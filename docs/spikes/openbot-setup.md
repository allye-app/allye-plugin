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

## Step 2: the setup in the test bot

The setup ran from a named local commit, not from a release, on a server that already had Allye connected and many other bots, sections and skills. A second bot passed on the answers of the user.

- **Up to the plan:** version, commit and organization were named, five questions were needed in all, and nothing was created before the yes.
- **Create:** an earlier version of the skill was updated, one section and one Commander were created. The run was stopped on purpose after the bot was created; the next one went on at the first missing step.
- **Second full run:** created nothing.
- **Comparison:** the setup's own one and a separate one, made without its help, found no change of any other bot, section, skill or connection. Memory changes of an unrelated chat were seen in the separate one; the setup made no memory call.
- **Found and corrected:** the skill was not recorded after an update, a folder was missing in the test block, folders of a new bot need a message of a person, and skill folders must be relative paths.

## Step 3: several specs at once in the Commander

Three ideas in plain words went to the main chat of the Commander; no idea carried an approval.

| Criterion | Result | What was seen |
|---|---|---|
| AC-01 the guide of a released version | not testable here | a named commit was used; look again at the first release |
| AC-02 nothing else changed | observed | own and separate comparison; the fields named in the guide are not compared |
| AC-03 nothing before the yes | observed | separate comparison at the plan |
| AC-04 connect Allye | not testable here | it was connected; the address check and the organization were seen |
| AC-05 choose projects | observed for one project | up to four are answers; the numbered list for more was not seen |
| AC-06 five things per Commander | observed | folders only through its instructions, for no tool lists them |
| AC-07 run again | observed | went on after a stop; a second run created nothing |
| AC-08 interview | observed | a new feature got the interview in rounds, two small changes the short way |
| AC-09 two specs at once | observed | two threads, branches and copies; each change holds only its own files |
| AC-10 overlap and third spec | helper only | it refused both against the real claims; the thread was not seen telling the user |
| AC-11 model per role | observed on Claude | Pathfinder and Shield on Opus 5.6, Engineer and Inspector on Sonnet 5.6, read from the session files |
| AC-12 remove a code copy | helper only | the pushed copy may go, the one not pushed is kept; none was removed |
| AC-13 list and remove | observed for the list | nothing was deleted; the removal of a Commander was not tried |
| AC-14 other harnesses | tests only | the test suite passes; no run in another harness |
| AC-15 approvals of others | observed for spec creation only | an answer of another bot to "create the spec?" was refused twice, and the thread waited for the user |
| AC-16 archive a thread | not testable here | the test repository has no pull requests |

The two bots ran an earlier commit of this change than the final one. Later corrections were tested offline only: the fields that are compared, the two-line answer of a Commander, the short second run and the saved mission log.

## Step 4: an empty OpenBot (reported by the user)

The user ran commit `16a3501` on a separate, new OpenBot in Docker on another computer, on 2026-12-27. This is their report; nothing here was checked on that computer.

| Part | Result |
|---|---|
| Tools | Node.js was missing and stopped Step 0; it went on after an install. Since then the guide checks the tools first and offers the install |
| Connect Allye from nothing | worked with the Sign in card; the organization was shown before the projects |
| Projects, folders, models | the project was chosen; the example address of the test project gave "no code folder"; the model list was shown |
| Final list | exactly one Commander; skill, section and Commander were created, and the Commander answered ready |
| Comparison | only the changes of the setup |
| Node.js for the Commander | asked, answer not seen yet |
| A new feature in plain words | opened a thread with the full interview: 6 questions in 3 rounds, each with a recommendation, and a closing confirmation |
| Draft and checks | the lane rose to the stricter one, because the plan opens a local web server; a security check was added by itself; both checks passed after small fixes |
| Before creating the spec | one question for the spec, its 3 tasks and a link; it said that this approves nothing and that Allye items can only be cancelled |
| Status of a related spec | wrong: it was called finished, later waiting for review. Allye said `done`, but its code was never pushed. The Commander now reads the status and looks for the code in the base branch |

After this test the setup was made shorter: at most three answers and the sign-in.

## Step 5: the shorter setup on the same OpenBot (reported by the user)

The user removed the first setup and Node.js from that OpenBot and ran commit `a788bf3`, on 2026-12-28. This is their report; only the spec was also read in Allye.

| Part | Result |
|---|---|
| Removal | worked item by item; OpenBot deleted the Commander only after a new message of the user, which the guide now says |
| Questions | the user counted two and confirmed a yes to the final list; which of the three possible ones was not asked is not known |
| Create and check | section, skill, connection and one Commander; Node.js works for the Commander; the setup bot took the skill off itself; nothing unexpected changed |
| Missing parts | no code folder, `gh`, and name and e-mail for commits were named |
| Full draft before creation | shown; one yes created the spec and 2 tasks, and it said that this approves nothing. The spec in Allye matches the draft |
| Status of a related spec | right: `done`, and that its code could not be checked |
| Spec link | opened the right spec |

Not observed: a clone from the final list, several projects at once, a restart or update with Node.js in it, and the start from a released version.
