# Choose the model of each Bridge role

Bridge recommends a strength and an effort for each role, not a brand, and picks a model of your current company and route. The recommendation is only a default. **Your choice always wins.** A weaker choice for a review role is used, with a warning.

| Name | Job | Settings key | Strength | Effort |
|---|---|---|---|---|
| Commander | leads the mission | `commander` or `coordinator` | `balanced` | medium |
| Pathfinder | plans | `pathfinder` or `planner` | `strong` | high |
| Engineer | builds the code | `engineer` or `builder` | `balanced` | medium |
| Inspector | reviews the change | `inspector` or `reviewer` | `balanced` | medium |
| Shield | checks security | `shield` or `security` | `strong` | high |
| Archivist | writes the pages | `archivist` or `navigator` | `balanced` | medium |
| Scout | searches | `scout` or `searches` | `fast` | medium |

The file and the chat accept both keys of a role. Using both for one role in the same place is reported as a clash.

Before the first dispatch Bridge shows which model each role gets, without waiting. The Commander is your own conversation: its model is never changed.

## In the chat

Say it in your own words. It holds for this conversation.

| You say | What happens |
|---|---|
| "use opus for Shield" | one role gets that model |
| "use my current model for everything" | the recommendations are off |
| "always use opus for the Engineer" | Bridge also saves it, for the tool you are using |
| "always, in all my tools: use my current model" | saved for every tool |
| "show my setup" | the models of all roles and what is saved |
| "go back to the recommended model for the Engineer" | your choice for that role is dropped |

Bridge saves a choice only when you ask for it or accept its offer, and shows what changed. A choice for all roles keeps the exceptions you saved for single roles or other tools: Bridge names them and asks before it drops any.

## In your file

`${XDG_CONFIG_HOME:-~/.config}/allye/bridge.json`, outside any repository. Copy what you need.

One role (`opus` is a name that Claude Code knows):

```json
{"version": 1, "models": {"roles": {"engineer": "opus"}}}
```

Your conversation's model for every role, so no recommendations, except a strong one for Shield:

```json
{"version": 1, "models": {"all": "current", "roles": {"shield": "strong"}}}
```

Only the effort, for all roles:

```json
{"version": 1, "models": {"all": {"effort": "high"}}}
```

Different choices per tool:

```json
{"version": 1, "models": {"harnesses": {
  "claude-code": {"roles": {"engineer": {"model": "opus", "effort": "high"}}},
  "codex": {"roles": {"engineer": "openai/gpt-6.3-astra"}}
}}}
```

- A choice is a model name, one of the words below, or an object with `model`, `strength` and `effort` (any of them).
- `current` is your conversation's model. `strong`, `balanced` and `fast` pick by strength. `recommended` drops a more general choice for that role.
- Efforts are `low`, `medium`, `high`, `xhigh` and `max`. Not every model or tool accepts every effort.
- A role wins over `all`, a tool's part wins over the general part, and the chat wins over the file.
- Put model names under `harnesses` when you use more than one tool: a name works only in the tools that know it. The tool names are the ids in [`crew/harnesses.json`](../crew/harnesses.json).
- A broken file, or a key Bridge does not know, is reported with its place. Bridge never guesses.
- Keys of roles that no longer exist (such as `copilot` or `medic`) are ignored, and Bridge says which name to use. They stay in your file until you remove them.

When a tool cannot pass the model you chose, Bridge asks. When it cannot pass the effort, Bridge leaves it out and says so.

## In OpenCode

OpenCode takes the model of a helper only from its own settings, and the place depends on its version. For the Engineer:

| OpenCode | Settings key | Tool that starts a helper |
|---|---|---|
| 1 | `agent.bridge-engineer.model` | `task` |
| 2 | `agents.bridge-engineer.model` | `subagent` |

OpenCode 2 also reads the key of version 1. With both for one helper, only the entry under `agents` counts. A helper id of an older release works in OpenCode 1 only: [Renamed agents](update-opencode.md#renamed-agents).

## For a project

A committed `.allye/bridge.json` can only suggest models of your current company and route. It cannot weaken Pathfinder, Inspector or Shield, or ask for `xhigh` or `max` effort.

## Your data and the limits

- Bridge never changes company or route by itself. The company that made a model is who receives your code only on a direct route. OpenRouter can serve one model through several hosts; you set that in your OpenRouter settings.
- Strengths come from public descriptions and prices, not from a benchmark of this workflow. The same strength is not the same quality between companies.
- Only Claude Code was observed (2.1.358): a model passed per dispatch ran as asked, and a session started with a crew agent ran on the model name in its agent file, or on the `--model` one when given. The effort of an agent file was not observed. The other tools are only documented.
- When no suitable model is known to be available, the current model is kept, with a warning.
- The models per company are in [`crew/models.json`](../crew/models.json).
