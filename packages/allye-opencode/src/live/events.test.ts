/**
 * The mapping alone: signals in the shapes of @opencode/schema 2.6.7, the payloads for hooks/live-report.sh out.
 * What the reporter makes of them is tested in runner.test.ts and hooks/test-live-report.sh.
 */
import { test } from "node:test"
import assert from "node:assert/strict"
import { apply, empty, fromAfter, fromBefore, fromEvent, fromPrompt, limit, remember, unknownSession, type Payload, type Signal } from "./events.ts"

type Any = any
const MAIN = { id: "ses_main", title: "Fix the login page", location: { directory: "/work/app" } }
const CHILD = { id: "ses_child", parentID: "ses_main", agent: "bridge-engineer", title: "Child session - 2026-12-29T10:00:00.000Z", location: { directory: "/work/app" } }

function play(...infos: Any[]) {
  const live = empty()
  for (const info of infos.length ? infos : [MAIN, CHILD]) remember(live, info)
  const all: Payload[] = []
  const give = (signal: Signal | undefined) => {
    const out = signal ? apply(live, signal) : []
    all.push(...out)
    return out
  }
  const event = (type: string, data: Any) => give(fromEvent({ type, data }))
  const call = (sessionID: string, tool: string, input: Any = {}, id = "call_1") => ({ sessionID, tool, input, id, agent: "build", codemode: false, messageID: "msg_1" })
  return {
    live, all, give, event,
    run: (what: string, sessionID = "ses_main", more = {}) => event(`session.execution.${what}`, { sessionID, ...more }),
    before: (sessionID: string, tool: string, input?: Any, id?: string) => give(fromBefore(call(sessionID, tool, input, id))),
    after: (sessionID: string, tool: string, id?: string, status = "completed") => give(fromAfter({ ...call(sessionID, tool, { secret: "MARKER" }, id), status, result: "MARKER", error: "MARKER" } as Any)),
    ask: (id: string, sessionID = "ses_main") => event("permission.asked", { id, sessionID, action: "shell", resources: ["MARKER"], save: ["MARKER"], message: "MARKER", metadata: { diff: "MARKER" } }),
    answer: (requestID: string, sessionID = "ses_main") => event("permission.replied", { requestID, sessionID, reply: "once" }),
  }
}
/** One word per payload, so that an order can be read. */
const short = (list: Payload[]) => list.map((p) => [p.hook_event_name, p.agent_id, p.tool_name].filter(Boolean).join(" "))
const allyeCall = (input: Any) => play().before("ses_main", "allye_tasks", input).at(-1)!.tool_input

test("AC-01: the signals of a session become the reporter's events, in order", () => {
  const p = play()
  p.run("started")
  p.before("ses_main", "read", { path: "/work/app/src/a.ts" })
  p.after("ses_main", "read")
  p.before("ses_main", "shell", { command: "npm test" }, "call_2")
  p.after("ses_main", "shell", "call_2", "error")
  p.run("succeeded")
  p.run("started")
  p.run("interrupted", "ses_main", { reason: "user" })
  p.run("started")
  p.run("failed", "ses_main", { error: { type: "x", message: "MARKER", status: 429 } })
  p.event("session.archived", { sessionID: "ses_main" })
  const session_id = "ses_main"
  const session_title = "Fix the login page"
  assert.deepEqual(p.all, [
    { hook_event_name: "SessionStart", session_id, source: "startup", cwd: "/work/app", session_title },
    { hook_event_name: "UserPromptSubmit", session_id, session_title },
    { hook_event_name: "PreToolUse", session_id, tool_name: "Read", tool_use_id: "call_1", tool_input: { file_path: "a.ts" } },
    { hook_event_name: "PostToolUse", session_id, tool_name: "Read", tool_use_id: "call_1" },
    { hook_event_name: "PreToolUse", session_id, tool_name: "Bash", tool_use_id: "call_2", tool_input: { command: "npm test" } },
    { hook_event_name: "PostToolUseFailure", session_id, tool_name: "Bash", tool_use_id: "call_2" },
    { hook_event_name: "Stop", session_id, session_title },
    { hook_event_name: "UserPromptSubmit", session_id, session_title },
    { hook_event_name: "Stop", session_id, session_title },
    { hook_event_name: "UserPromptSubmit", session_id, session_title },
    { hook_event_name: "StopFailure", session_id, error: "rate_limit" },
    { hook_event_name: "SessionEnd", session_id, reason: "other" },
  ])
})

test("AC-01: a session is started once, whatever is seen of it first; one that works says so", () => {
  const cases: [string, (p: ReturnType<typeof play>) => unknown, string[]][] = [
    ["a tool call", (p) => p.before("ses_main", "grep"), ["SessionStart", "UserPromptSubmit", "PreToolUse Grep"]],
    ["the end of a turn", (p) => p.run("succeeded"), ["SessionStart", "Stop"]],
    ["a permission", (p) => p.ask("per_1"), ["SessionStart", "PermissionRequest"]],
    ["a helper", (p) => p.run("started", "ses_child"), ["SessionStart", "SubagentStart ses_child"]],
    ["only a title", (p) => p.event("session.renamed", { sessionID: "ses_main", title: "x y z" }), []],
    ["the end of a call nobody saw begin", (p) => p.after("ses_main", "read"), []],
    ["its deletion", (p) => p.event("session.deleted", { sessionID: "ses_main" }), []],
  ]
  for (const [name, first, want] of cases) {
    const p = play()
    first(p)
    assert.deepEqual(short(p.all), want, name)
    remember(p.live, MAIN)
    p.run("started")
    assert.equal(p.all.filter((x) => x.hook_event_name === "SessionStart").length, 1, name)
  }
})

test("a failure carries only a known reason", () => {
  for (const [status, error] of [[429, "rate_limit"], [401, "authentication_failed"], [403, "authentication_failed"], [402, "billing_error"], [400, "invalid_request"], [503, "server_error"], [undefined, undefined], [418, undefined]] as const) {
    const out = play().run("failed", "ses_main", { error: { type: "MARKER", message: "MARKER", status } })
    assert.deepEqual(out.at(-1), { hook_event_name: "StopFailure", session_id: "ses_main", ...(error ? { error } : {}) })
  }
})

test("AC-02: no text of a signal reaches the reporter: prompt, answer, reasoning, input, result, form, path", () => {
  const p = play()
  const M = "MARKER"
  p.give(fromPrompt({ sessionID: "ses_main", prompt: { text: `please use ${M}`, files: [{ uri: `file:///${M}` }] } } as Any))
  p.run("started")
  for (const type of ["session.text.ended", "session.reasoning.ended"]) p.event(type, { sessionID: "ses_main", assistantMessageID: "m", ordinal: 0, text: `status: ${M}\nsummary: ${M}` })
  p.event("session.synthetic", { sessionID: "ses_main", text: M })
  const inputs: Record<string, Any> = {
    read: { path: `/home/${M}/a.ts`, offset: 1 }, grep: { pattern: M, path: M }, glob: { pattern: `${M}/**/*.ts`, path: M },
    edit: { path: `/${M}/a.ts`, oldString: M, newString: M }, write: { path: `/${M}/a.ts`, content: M }, patch: { patchText: M },
    webfetch: { url: `https://${M}` }, websearch: { query: M }, skill: { id: M }, subagent: { agent: "bridge-scout", description: "Look at the tests", prompt: M },
    execute: { code: M }, question: { questions: [{ question: M }] }, session_prompt: { text: M },
    allye_tasks: { action: "task_get", task: M, comment: M }, allye_kb: { action: `${M} x`, content: M }, [`${M}_send`]: { text: M }, [M]: { x: M },
  }
  for (const [tool, input] of Object.entries(inputs)) {
    p.before("ses_main", tool, input, tool)
    p.after("ses_main", tool, tool)
  }
  p.ask("per_1")
  p.answer("per_1")
  p.event("form.created", { form: { id: "frm_1", sessionID: "ses_main", title: M, metadata: { kind: "question", [M]: M }, fields: [{ key: "q0", type: "string", title: M }] } })
  p.event("form.replied", { id: "frm_1", sessionID: "ses_main", answer: { q0: M } })
  p.run("failed", "ses_main", { error: { type: M, message: M, response: { body: M } } })
  assert.equal(p.all.length > 30, true)
  assert.deepEqual(p.before("ses_main", "read", {}, "call_9").at(-1)!.tool_use_id, "call_9")
  assert.doesNotMatch(JSON.stringify(p.all), /MARKER/)
})

test("BR-02: the one field of a call that a phrase needs, in every tool of OpenCode", () => {
  const rows: [string, Any, string, Any][] = [
    ["read", { path: "/a/b.ts" }, "Read", { file_path: "b.ts" }],
    ["read", { filePath: "/a/b.ts" }, "Read", { file_path: "b.ts" }],
    ["read", { path: 7 }, "Read", {}],
    ["edit", { path: "b.ts", oldString: "x" }, "Edit", { file_path: "b.ts" }],
    ["write", { path: "b.ts", content: "x" }, "Write", { file_path: "b.ts" }],
    ["patch", { patchText: "x" }, "Edit", {}],
    ["grep", { pattern: "x" }, "Grep", {}],
    ["glob", { pattern: "src/**/*.ts" }, "Glob", { pattern: "*.ts" }],
    ["glob", { pattern: "src/secret" }, "Glob", {}],
    ["shell", { command: "npm test", description: "Run the tests now" }, "Bash", { description: "Run the tests now" }],
    ["shell", { command: "npm test", description: "" }, "Bash", { command: "npm test" }],
    ["shell", { command: "x".repeat(5000) }, "Bash", {}],
    ["webfetch", { url: "x" }, "WebFetch", {}],
    ["websearch", { query: "x" }, "WebSearch", {}],
    ["skill", { id: "bridge" }, "Skill", { skill: "bridge" }],
    ["skill", { id: "my-skill" }, "Skill", {}],
    ["subagent", { agent: "bridge-scout", description: "Look at it", prompt: "x" }, "Agent", { subagent_type: "bridge-scout", description: "Look at it" }],
    ["subagent", { agent: "a name / with a path" }, "Agent", { subagent_type: "general" }],
    ["execute", { code: "x" }, "execute", {}],
    ["read", undefined, "Read", {}],
  ]
  for (const [tool, input, tool_name, tool_input] of rows) {
    const out = play().before("ses_main", tool, input).at(-1)!
    assert.deepEqual([out.tool_name, out.tool_input], [tool_name, tool_input], `${tool} ${JSON.stringify(input)?.slice(0, 60)}`)
  }
})

test("BR-02: Allye's own tools keep their name, every other tool has none", () => {
  const name = (tool: string) => play().before("ses_main", tool, { action: "spec_get" }).at(-1)!
  assert.deepEqual([name("allye_specs").tool_name, name("allye_specs").tool_input], ["mcp__allye__specs", { action: "spec_get" }])
  for (const tool of ["allye_other_specs", "allye_mail", "allyespecs", "my_allye_specs", "github_search", "Read", "constructor", "read_file"]) {
    assert.deepEqual([name(tool).tool_name, name(tool).tool_input], ["mcp__other__tool", {}], tool)
  }
  assert.deepEqual(allyeCall({ action: "task_start", task: "ALY-7.3", spec: "ALY-7", comment: "x" }), { action: "task_start", spec: "ALY-7", task: "ALY-7.3" })
  assert.deepEqual(allyeCall({ action: "Task Start", task: "ALY-7.3 and more", spec: "aly-7" }), {})
})

test("R-14: a call that was never reported has no end, and an end is reported once", () => {
  const p = play()
  p.before("ses_main", "read")
  assert.deepEqual(short([...p.after("ses_main", "shell"), ...p.after("ses_main", "read", "call_9"), ...p.after("ses_child", "read")]), [])
  assert.deepEqual(short(p.after("ses_main", "read")), ["PostToolUse Read"])
  assert.deepEqual(short(p.after("ses_main", "read")), [])
})

test("AC-07, BR-05: a child session is a helper of the session at the top, never a session of its own", () => {
  const grandchild = { id: "ses_deep", parentID: "ses_child", agent: "general", location: { directory: "/elsewhere" } }
  const p = play(MAIN, CHILD, grandchild)
  p.run("started")
  p.before("ses_main", "subagent", { agent: "bridge-engineer", description: "Build the task ALY-7.3", prompt: "x" })
  p.run("started", "ses_child")
  p.before("ses_child", "read", { path: "a.ts" }, "c1")
  p.after("ses_child", "read", "c1")
  p.run("started", "ses_deep")
  p.run("succeeded", "ses_deep")
  p.run("succeeded", "ses_child")
  assert.deepEqual(new Set(p.all.map((x) => x.session_id)), new Set(["ses_main"]))
  assert.deepEqual(p.all.slice(2).map((x) => [x.hook_event_name, x.agent_id, x.agent_type]), [
    ["PreToolUse", undefined, undefined],
    ["SubagentStart", "ses_child", "bridge-engineer"],
    ["PreToolUse", "ses_child", "bridge-engineer"],
    ["PostToolUse", "ses_child", "bridge-engineer"],
    ["SubagentStart", "ses_deep", "general"],
    ["SubagentStop", "ses_deep", "general"],
    ["SubagentStop", "ses_child", "bridge-engineer"],
  ])
  assert.doesNotMatch(JSON.stringify(p.all.slice(3)), /cwd|session_title/, "a helper's title and folder are not the session's")
})

test("AC-07: of a helper's last message only the report lines are handed over", () => {
  const p = play()
  const say = (assistantMessageID: string, text: string) => p.event("session.text.ended", { sessionID: "ses_child", assistantMessageID, ordinal: 0, text })
  p.run("started", "ses_child")
  say("m1", "status: failed\nsummary: An earlier message")
  say("m2", "Here is MARKER\nstatus: approved\r\ntask: ALY-7.3\nsummary: The change is good\n```\nMARKER status: x\n gate: MARKER")
  say("m2", "gate: WATCHER_APPROVED\nchecks: ok=1 run=2\nnotes: MARKER")
  assert.equal(p.run("succeeded", "ses_child")[0].last_assistant_message, "status: approved\ntask: ALY-7.3\nsummary: The change is good\ngate: WATCHER_APPROVED\nchecks: ok=1 run=2")
  p.run("started", "ses_child")
  assert.equal(p.run("succeeded", "ses_child")[0].last_assistant_message, "", "a second run does not repeat the first report")
  p.run("started", "ses_child")
  say("m3", "status: passed")
  assert.equal(p.run("failed", "ses_child", { error: { type: "x", message: "MARKER" } })[0].last_assistant_message, "status: failed")
  p.run("started", "ses_child")
  say("m4", "status: passed")
  assert.equal(p.run("interrupted", "ses_child", { reason: "user" })[0].last_assistant_message, "")
})

test("BR-03: of a prompt only a /bridge start counts, with a known mode and a key in its form", () => {
  const args = (prompt: Any, sessionID = "ses_main") => play().give(fromPrompt({ sessionID, prompt } as Any)).at(-1)?.command_args
  const bridge = [{ id: "bridge" }]
  assert.equal(args({ text: "mission ALY-7", skills: bridge }), "mission ALY-7")
  assert.equal(args({ text: "/bridge mission ALY-7.3 please MARKER" }), "mission ALY-7.3")
  assert.equal(args({ text: "/bridge inspect" }), "inspect")
  assert.equal(args({ text: "launch build me MARKER", skills: bridge }), "launch")
  assert.equal(args({ text: `launch ${"x".repeat(500)}`, skills: bridge }), "launch")
  for (const prompt of [{ text: "mission ALY-7" }, { text: "missionary ALY-7", skills: bridge }, { text: "do it", skills: bridge }, { text: "/bridges mission ALY-7" }, { text: "see /bridge mission ALY-7" }, { text: "", skills: bridge }, { text: "mission", skills: [{ id: "other" }] }]) {
    assert.equal(args(prompt), undefined, JSON.stringify(prompt))
  }
  assert.equal(args({ text: "mission ALY-7", skills: bridge }, "ses_child"), undefined, "a prompt to a helper binds nothing")
  assert.deepEqual(play().give(fromPrompt({ sessionID: "ses_main", prompt: { text: "/bridge mission ALY-7" } } as Any)).at(-1), { hook_event_name: "UserPromptExpansion", session_id: "ses_main", command_name: "bridge", command_args: "mission ALY-7" })
})

test("AC-11: the session's title is sent when there is a real one, and again when it changes", () => {
  const title = (value: Any) => play({ ...MAIN, title: value }).run("started").map((x) => x.session_title)
  assert.deepEqual(title("Fix it"), ["Fix it", "Fix it"])
  for (const none of [undefined, "", "  ", "New session", "Child session", "New session - 2026-12-29T10:00:00.000Z", "x".repeat(1001)]) assert.deepEqual(title(none), [undefined, undefined], String(none).slice(0, 50))
  const p = play({ ...MAIN, title: undefined }, CHILD)
  p.run("started")
  const rename = (sessionID: string, value: string) => p.event("session.renamed", { sessionID, title: value })
  assert.deepEqual(rename("ses_main", "A new title"), [{ hook_event_name: "SessionTitle", session_id: "ses_main", session_title: "A new title" }])
  assert.deepEqual([...rename("ses_main", "New session - 2026-12-29T10:00:00.000Z"), ...rename("ses_child", "Title of a helper")], [])
  const created = play({ id: "other" })
  created.event("session.created", { sessionID: "ses_new", location: { directory: "/w" }, title: "From the start" })
  assert.equal(created.run("started", "ses_new")[0].session_title, "From the start")
})

test("AC-10, BR-11: waiting lasts until the last request of the session and its helpers is closed", () => {
  const p = play()
  p.run("started")
  p.run("started", "ses_child")
  p.before("ses_main", "read", {}, "c0")
  assert.deepEqual(short(p.ask("per_1")), ["PermissionRequest"])
  assert.deepEqual(short(p.ask("per_2", "ses_child")), [], "it waits already")
  const held = [p.after("ses_main", "read", "c0"), p.before("ses_main", "grep", {}, "c1"), p.run("succeeded", "ses_child"), p.run("succeeded"), p.run("started")]
  assert.deepEqual(held.flat(), [], "held back")
  p.live.sessions.get("ses_child")!.agent = "bridge-engineer"
  assert.deepEqual(short([...p.run("started", "ses_child"), ...p.before("ses_child", "read", {}, "c2"), ...p.after("ses_child", "read", "c2")]), ["SubagentStart ses_child", "PreToolUse ses_child Read", "PostToolUse ses_child Read"], "a helper goes on")
  assert.deepEqual(p.answer("per_1"), [])
  assert.deepEqual(p.answer("per_1"), [], "the same answer again closes nothing")
  assert.deepEqual(short(p.answer("per_2", "ses_child")), ["UserPromptSubmit", "PostToolUse Read", "PreToolUse Grep", "SubagentStop ses_child", "Stop", "UserPromptSubmit"])
  assert.deepEqual(p.answer("per_2", "ses_child"), [])
})

test("AC-10: a question and any other form wait too, until answered or cancelled", () => {
  for (const kind of ["question", undefined]) {
    for (const end of ["form.replied", "form.cancelled"]) {
      const p = play()
      p.run("started")
      assert.deepEqual(p.before("ses_main", "question", { questions: [] }), [], "the form says it")
      const form = { id: "frm_1", sessionID: "ses_main", title: "MARKER", fields: [], metadata: kind && { kind } }
      assert.deepEqual(p.event("form.created", { form }), [{ hook_event_name: "PreToolUse", session_id: "ses_main", tool_name: "AskUserQuestion" }])
      assert.deepEqual(short(p.event(end, { id: "frm_1", sessionID: "ses_main", answer: {} })), ["UserPromptSubmit"])
      assert.deepEqual(p.after("ses_main", "question"), [])
    }
  }
  assert.equal(unknownSession(play().live, "global"), "global", "a form of an MCP server without a session belongs to nobody")
})

test("BR-11: after the last answer a session that was idle is idle again", () => {
  const p = play()
  p.run("started")
  p.run("started", "ses_child")
  p.run("succeeded")
  p.ask("per_1", "ses_child")
  assert.deepEqual(short(p.answer("per_1", "ses_child")), ["Stop"])
})

test("BR-11: an error and the end are sent at once, and nothing held back undoes them", () => {
  const failed = play()
  failed.run("started")
  failed.before("ses_main", "read", {}, "c0")
  failed.ask("per_1", "ses_child")
  failed.after("ses_main", "read", "c0")
  assert.deepEqual(short(failed.run("failed", "ses_main", { error: { type: "x", message: "" } })), ["StopFailure"])
  assert.deepEqual(short(failed.answer("per_1", "ses_child")), ["PostToolUse Read"])

  const ended = play()
  ended.run("started")
  ended.ask("per_1", "ses_child")
  ended.run("succeeded")
  assert.deepEqual(short(ended.event("session.deleted", { sessionID: "ses_main" })), ["SessionEnd"])
  assert.deepEqual(ended.answer("per_1", "ses_child"), [])
  assert.equal(unknownSession(ended.live, "ses_main"), "ses_main", "nothing of it is kept")
})

test("BR-11: a session that works again after an error shows that it still waits", () => {
  const p = play()
  p.run("started")
  p.ask("per_1", "ses_child")
  p.run("failed", "ses_main", { error: { type: "x", message: "" } })
  assert.deepEqual(short(p.run("started")), ["PermissionRequest"])
  assert.deepEqual(short(p.answer("per_1", "ses_child")), ["UserPromptSubmit"])
})

test("BR-11: a request of a turn that was stopped is gone, though OpenCode gives no signal for it", () => {
  const p = play()
  p.run("started")
  p.ask("per_1")
  assert.deepEqual(short(p.run("interrupted", "ses_main", { reason: "user" })), ["Stop"])
  const helper = play()
  helper.run("started")
  helper.run("started", "ses_child")
  helper.ask("per_1", "ses_child")
  assert.deepEqual(short(helper.run("interrupted", "ses_child", { reason: "user" })), ["UserPromptSubmit", "SubagentStop ses_child"])
  const both = play()
  both.run("started")
  both.ask("per_1")
  both.ask("per_2", "ses_child")
  assert.deepEqual(both.run("interrupted", "ses_main", { reason: "user" }), [], "the helper's request is still open")
  assert.deepEqual(short(both.answer("per_2", "ses_child")), ["Stop"])
  const background = play()
  background.run("started")
  background.ask("per_1")
  assert.deepEqual(background.run("succeeded"), [], "work in the background can still ask when the turn is over")
})

test("a helper whose session is deleted ends", () => {
  const p = play()
  p.run("started")
  p.run("started", "ses_child")
  p.ask("per_1", "ses_child")
  assert.deepEqual(short(p.event("session.deleted", { sessionID: "ses_child" })), ["UserPromptSubmit", "SubagentStop ses_child"])
  assert.equal(p.live.runs.size, 1)
})

test("a session is only judged when all its parents are known", () => {
  const live = empty()
  remember(live, CHILD)
  assert.equal(unknownSession(live, "ses_child"), "ses_main")
  assert.deepEqual(apply(live, fromEvent({ type: "session.execution.started", data: { sessionID: "ses_child" } })!), [])
  remember(live, { id: "a", parentID: "b" })
  remember(live, { id: "b", parentID: "a" })
  assert.deepEqual(apply(live, fromEvent({ type: "session.execution.started", data: { sessionID: "a" } })!), [], "a circle has no top")
  remember(live, { id: "has a space" })
  assert.deepEqual(apply(live, fromEvent({ type: "session.execution.started", data: { sessionID: "has a space" } })!), [])
})

test("a signal of another shape says nothing", () => {
  for (const data of [undefined, null, 7, {}, { sessionID: 7 }, { form: null }, { form: { id: 7 } }, { sessionID: "s" }]) {
    for (const type of ["permission.asked", "permission.replied", "form.created", "form.replied", "session.renamed", "session.text.ended", "nothing.known"]) assert.equal(fromEvent({ type, data }), undefined, `${type} ${JSON.stringify(data)}`)
  }
})

test("a full list drops tool lines before states", () => {
  const entry = (hook_event_name: string, n: number) => ({ hook_event_name, session_id: String(n) }) as Payload
  const list = [entry("Stop", 1), entry("PreToolUse", 2), entry("SubagentStop", 3), entry("PostToolUse", 4), entry("UserPromptSubmit", 5)]
  limit(list, 3)
  assert.deepEqual(list.map((x) => x.session_id), ["1", "3", "5"])
  limit(list, 2)
  assert.deepEqual(list.map((x) => x.session_id), ["3", "5"])
  const p = play()
  p.run("started")
  p.ask("per_1")
  for (let i = 0; i < 1000; i++) p.before("ses_main", "read", {}, `c${i}`)
  p.run("succeeded")
  const out = p.answer("per_1")
  assert.equal(out.length <= 201, true)
  assert.equal(out.at(-1)!.hook_event_name, "Stop")
})
