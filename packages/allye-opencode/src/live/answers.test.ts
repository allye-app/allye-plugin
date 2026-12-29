/**
 * What may be answered from Allye, and what an answer means in OpenCode. The requests have the shapes and patterns of
 * OpenCode 2.6.7. The risk itself and the cleaning belong to hooks/live-answer.sh: hooks/test-live-report.sh, "opencode answer".
 */
import { test } from "node:test"
import assert from "node:assert/strict"
import { answerOf, askForm, askPermission, readResult, replyOf, type Call, type Context, type Form, type Permission } from "./answers.ts"

type Any = any
const FOLDER = "/work/app"
const request = (action: string, resources: string[], save?: string[], more: Any = {}): Permission => ({
  id: "per_1", sessionID: "ses_child", action, resources, ...(save ? { save } : {}), source: { type: "tool", messageID: "msg_1", id: "call_1" }, ...more,
})
const context = (call?: Call, more: Partial<Context> = {}): Context => ({ session: "ses_main", folder: FOLDER, base: FOLDER, project: "prj_1", servers: ["allye", "my.server"], call, ...more })
const ask = (held: Permission, tool?: string, input: Any = {}, more?: Partial<Context>) => askPermission(held, context(tool ? { tool, input } : undefined, more))
const told = (held: Permission, tool?: string, input?: Any, more?: Partial<Context>) => {
  const payload = ask(held, tool, input, more)?.payload
  return payload && { name: payload.tool_name, input: payload.tool_input, high: payload.opencode.high }
}
const offers = (...given: Parameters<typeof ask>) => {
  const block = ask(...given)!.payload.opencode
  return `${block.options.includes("allow_always") ? "always" : "once"}${block.more ? ", more in OpenCode" : ""}`
}

test("AC-21, D-12: a permission of a helper goes out for the top session, as the closed block of the answer script", () => {
  const held = request("read", ["src/a.ts"], ["*"], { message: "MARKER", metadata: { diff: "MARKER" } })
  assert.deepEqual(ask(held, "read", { path: "src/a.ts", other: "MARKER" })!.payload, {
    hook_event_name: "PermissionRequest",
    session_id: "ses_main",
    tool_name: "Read",
    tool_input: { file_path: "/work/app/src/a.ts" },
    opencode: { request: "per_1", options: ["allow_once", "deny"], more: true, high: false, folder: FOLDER },
  })
})

test("AC-20, BR-10: the risk may be normal only when resource, call and base name one path on this computer", () => {
  const read = (resources: string[], path?: string, more?: Partial<Context>) => told(request("read", resources), "read", { path }, more)
  const a = { name: "Read", input: { file_path: "/work/app/src/a.ts" } }
  assert.deepEqual(read(["src/a.ts"], "/work/app/src/a.ts"), { ...a, high: false })
  assert.deepEqual(read(["src/a.ts"], "src/b.ts"), { ...a, high: true })
  assert.deepEqual(read(["src/a.ts"], undefined), { ...a, high: true })
  const nothing = { name: "Read", input: {}, high: true }
  assert.deepEqual(read(["src/a.ts"], "src/a.ts", { base: undefined }), nothing)
  assert.deepEqual(read(["src/a.ts", "src/b.ts"], "src/a.ts"), nothing)
  assert.deepEqual(read(["server:/etc/passwd"], "server:/etc/passwd"), nothing)
  assert.deepEqual(told(request("read", ["src/a.ts"])), nothing, "a call that nobody saw")
  assert.deepEqual(told(request("read", ["src/a.ts"]), undefined, {}, { call: { tool: "read", input: { path: "src/a.ts" }, codemode: true } }), nothing, "Code Mode has its own folder")
  assert.equal(told(request("edit", ["a.ts"]), "write", { path: "a.ts" })!.high, false)
  assert.equal(told(request("edit", ["a.ts"]), "patch", { patchText: "..." })!.high, true)

  const search = (action: string, pattern: string, input: Any) => told(request(action, [pattern], ["*"]), action, input)
  assert.deepEqual(search("glob", "*.ts", { pattern: "*.ts", path: "src" }), { name: "Glob", input: { path: "/work/app/src", pattern: "*.ts" }, high: false })
  assert.deepEqual(search("grep", "MARKER", { pattern: "MARKER" }), { name: "Grep", input: { path: FOLDER }, high: false })
  for (const input of [{ pattern: "other" }, { pattern: "*.ts", path: "server:/srv" }, { pattern: "*.ts", path: "~/x" }, { pattern: "*.ts", path: 7 }]) {
    assert.deepEqual(search("glob", "*.ts", input), { name: "Glob", input: {}, high: true }, JSON.stringify(input))
  }
  assert.equal(search("glob", "*/../../x", { pattern: "*/../../x" })!.high, true)
  for (const pattern of ["{..,src}/*.ts", "src/{a,../..}/x", "{/etc,src}/*", "{{a},/etc}/*", "{a,{b,c}}/x", "x..y/*", "{.,x}./a", "\\.\\./a"]) {
    assert.equal(search("glob", pattern, { pattern })!.high, true, pattern)
  }
  const unplaced = ["{,src}/etc/*", "{src,}/etc/*", ".{,x}./a", "{,x}/etc/*", "[.][.]/x"]
  assert.deepEqual(unplaced.filter((pattern) => !search("glob", pattern, { pattern })!.high), [])
  assert.equal(search("glob", "./.{x}", { pattern: "./.{x}" })!.high, false)
  assert.equal(search("glob", "*.{ts,js}", { pattern: "*.{ts,js}" })!.high, false)
  assert.equal(search("glob", "src/{a,b}/*.{ts,js}", { pattern: "src/{a,b}/*.{ts,js}" })!.high, false)
})

test("AC-20, D-13: every other action is high, with a name that Allye knows and only what its phrase needs", () => {
  assert.deepEqual(told(request("shell", ["curl MARKER"]), "shell", { command: "curl MARKER", description: "Fetch the page" }), { name: "Bash", input: { description: "Fetch the page" }, high: true })
  assert.deepEqual(told(request("external_directory", ["/srv/MARKER/*"], ["/srv/MARKER/*"]), "read", { path: "/srv/MARKER/a" }), { name: "external_directory", input: {}, high: true })
  assert.deepEqual(told(request("webfetch", ["https://a.test/MARKER"]), "webfetch", { url: "https://a.test/MARKER" }), { name: "WebFetch", input: {}, high: true })
  assert.deepEqual(told(request("allye_tasks", ["*"], ["*"]), "allye_tasks", { action: "task_start", task: "ALY-1.2", notes: "MARKER" }), { name: "mcp__allye__tasks", input: { action: "task_start", task: "ALY-1.2" }, high: true })
  assert.deepEqual(told(request("my_server_send", ["*"], ["*"]), "my_server_send", { text: "MARKER" }), { name: "mcp__other__tool", input: {}, high: true })
})

test("AC-16: an unknown action, another plugin's tool or a request without a tool is not opened", () => {
  const cases: [Permission, string?, Any?][] = [
    [request("artifact_publish", ["here:public"]), "artifact_publish"],
    [request("machine_forward", ["a:1 b:2"]), "machine_forward"],
    [request("todowrite", ["*"], ["*"]), "todowrite"],
    [request("plugin_tool", ["*"], ["*"]), "plugin_tool"],
    [request("read", ["src/a.ts"]), "plugin_tool"],
    [request("read", ["src/a.ts"], undefined, { source: undefined }), "read"],
    [request("read", ["src/a.ts"], undefined, { id: "x" }), "read"],
  ]
  for (const [held, tool, input] of cases) assert.equal(ask(held, tool, input), undefined, `${held.action} by ${tool}`)
})

test("AC-15: always is offered only for one site, web search, one skill or one helper type; else OpenCode may offer more", () => {
  const url = "https://docs.a.test/page?x=1"
  const web = (save: string[] | undefined, more?: Any, change?: Partial<Context>) => offers(request("webfetch", [url], save, more), "webfetch", { url: `${url}#top` }, change)
  assert.equal(web(["https://docs.a.test/*"]), "always")
  assert.equal(offers(request("websearch", ["cats"], ["*"]), "websearch", { query: "cats" }), "always")
  assert.equal(offers(request("skill", ["bridge"], ["bridge"]), "skill", { id: "bridge" }), "always")
  assert.equal(offers(request("subagent", ["explore"], ["explore"]), "subagent", { agent: "explore" }), "always")

  const more = "once, more in OpenCode"
  // OpenCode 2.6.7 itself saves two patterns for a site; the spec leaves out several patterns.
  for (const save of [["https://docs.a.test", "https://docs.a.test/*"], ["https://*.a.test/*"], ["https://other.test/*"], ["http://docs.a.test/*"], ["https://docs.a.test/page*"], ["*"], [url]]) assert.equal(web(save), more, save.join(" "))
  assert.equal(offers(request("websearch", ["cats"], ["cats"]), "websearch", { query: "cats" }), more)
  assert.equal(offers(request("skill", ["x", "x@2"], ["x@2"]), "skill", { id: "x" }), more, "a skill of an MCP server")
  assert.equal(offers(request("skill", ["*"], ["*"]), "skill", { id: "*" }), more)
  assert.equal(offers(request("subagent", ["explore"], ["general"]), "subagent", { agent: "explore" }), more)

  const site = ["https://docs.a.test/*"]
  assert.equal(web(undefined), "once", "nothing to save")
  assert.equal(web([]), "once")
  assert.equal(web(site, { metadata: { required: true } }), more, "a policy wants it asked every time")
  assert.equal(web(site, {}, { project: "global" }), more)
  assert.equal(web(site, {}, { project: undefined }), more)
  assert.equal(offers(request("webfetch", [url], site)), more, "a call that nobody saw")
  assert.equal(web(site, {}, { call: { tool: "webfetch", input: { url }, codemode: true } }), more)
  assert.equal(offers(request("webfetch", [url], site), undefined, {}, { call: { tool: "execute", input: {} } }), more, "not asked by the web reader")
})

test("AC-15: always is never offered for a shell command, a file, a search, a folder or an MCP tool", () => {
  for (const command of ["ls", "git status", "npm test", "echo hi > a", "*"]) {
    for (const save of [[command], [`${command} *`], ["*"]]) assert.equal(offers(request("shell", [command], save), "shell", { command }), "once, more in OpenCode", command)
  }
  const others: [string, string, Any][] = [["read", "a.ts", { path: "a.ts" }], ["edit", "a.ts", { path: "a.ts" }], ["glob", "*", { pattern: "*" }], ["grep", "x", { pattern: "x" }], ["external_directory", "/srv/*", {}], ["allye_tasks", "*", {}], ["my_server_send", "*", {}]]
  for (const [action, resource, input] of others) {
    for (const save of [[resource], ["*"]]) assert.equal(offers(request(action, [resource], save), action === "external_directory" ? "read" : action, input), "once, more in OpenCode", action)
  }
})

test("AC-12, AC-17: an option settles exactly the held request; anything else settles nothing", () => {
  const held = request("subagent", ["explore"], ["explore"])
  const open = ask(held, "subagent", { agent: "explore" })!
  const reply = (line: string, now: Permission | undefined = structuredClone(held)) => replyOf(open, readResult(line), now)
  const target = { sessionID: "ses_child", requestID: "per_1" }
  assert.deepEqual(reply('{"option":"allow_once"}'), { ...target, reply: "once" })
  assert.deepEqual(reply('{"option":"allow_always"}'), { ...target, reply: "always" })
  assert.deepEqual(reply('{"option":"deny","text":"Use the other one"}'), { ...target, reply: "reject", message: "Use the other one" })
  assert.deepEqual(reply('{"option":"deny"}'), { ...target, reply: "reject" })

  for (const line of ["", "x", "[]", "null", "{}", '{"option":"allow_session"}', '{"option":["deny"]}', '{"option":"allow_once","text":"x"}', '{"option":"allow_once","save":["*"]}', '{"option":"allow_once"}\n{"option":"deny"}',
    `{"option":"deny","text":"${"x".repeat(201)}"}`, '{"answers":[{"q":0,"picks":[0]}]}', '{"ended":"terminal","reason":"cmd_end"}']) assert.equal(reply(line), undefined, line)
  assert.equal(replyOf(open, readResult('{"option":"allow_once"}'), undefined), undefined, "no longer open")
  for (const change of [{ id: "per_2" }, { sessionID: "ses_main" }, { resources: ["general"] }, { save: ["*"] }, { action: "skill" }, { metadata: { required: true } }]) {
    assert.equal(reply('{"option":"allow_always"}', { ...held, ...change }), undefined, JSON.stringify(change))
  }
  const shell = request("shell", ["ls"], ["ls *"])
  assert.equal(replyOf(ask(shell, "shell", { command: "ls" })!, readResult('{"option":"allow_always"}'), shell), undefined, "always was not offered")
})

const options = (...labels: string[]) => labels.map((label) => ({ value: label, label, description: `About ${label}` }))
const form = (fields: Any[] = [
  { key: "q0", title: "Color", description: "Which color?", type: "string", options: options("Red", "Blue"), custom: true },
  { key: "q1", title: "Checks", description: "Which checks?", type: "multiselect", options: options("Lint", "Types", "Unit"), custom: true },
], metadata: Any = { kind: "question", tool: { messageID: "msg_1", id: "call_1" } }): Form => ({ id: "frm_1", sessionID: "ses_child", metadata, fields })
const asking = (held: Form, tool: string | undefined = "question") => askForm(held, context(tool ? { tool, input: {} } : undefined))

test("AC-13, AC-21: a question goes out in Claude Code's shape; the answer fills the form with OpenCode's own values", () => {
  const held = form()
  const open = asking(held)!
  assert.deepEqual(open.payload, {
    hook_event_name: "PermissionRequest",
    session_id: "ses_main",
    tool_name: "AskUserQuestion",
    tool_input: { questions: [
      { question: "Which color?", header: "Color", multiSelect: false, options: [{ label: "Red", description: "About Red" }, { label: "Blue", description: "About Blue" }] },
      { question: "Which checks?", header: "Checks", multiSelect: true, options: [{ label: "Lint", description: "About Lint" }, { label: "Types", description: "About Types" }, { label: "Unit", description: "About Unit" }] },
    ] },
    opencode: { request: "frm_1", options: [], more: false, high: true },
  })
  const answer = (answers: Any, now: Form | undefined = structuredClone(held)) => answerOf(open, readResult(JSON.stringify({ answers })), now)
  assert.deepEqual(answer([{ q: 1, picks: [0, 2], other: "e2e" }, { q: 0, picks: [1] }]), { q0: "Blue", q1: ["Lint", "Unit", "e2e"] })
  assert.deepEqual(answer([{ q: 0, picks: [], other: "Green" }, { q: 1, picks: [1] }]), { q0: "Green", q1: ["Types"] })

  const good = { q: 1, picks: [0] }
  for (const bad of [[good], [good, good], [{ q: 0, picks: [] }, good], [{ q: 0, picks: [0, 1] }, good], [{ q: 0, picks: [0], other: "x" }, good], [{ q: 0, picks: [2] }, good], [{ q: 0, picks: ["0"] }, good],
    [{ q: 0, picks: [-1] }, good], [{ q: 2, picks: [0] }, good], [{ q: 0, picks: [0] }, { q: 1, picks: [0, 0] }], [{ q: 0, picks: [0], label: "x" }, good], [{ q: 0, picks: [], other: "" }, good]]) {
    assert.equal(answer(bad), undefined, JSON.stringify(bad))
  }
  assert.equal(answerOf(open, readResult('{"option":"allow_once"}'), held), undefined)
  const answers = [{ q: 0, picks: [0] }, good]
  assert.equal(answerOf(open, { type: "answers", answers }, undefined), undefined, "no longer open")
  assert.equal(answer(answers, { ...held, id: "frm_2" }), undefined)
  assert.equal(answer(answers, form([{ ...held.fields[0], options: options("Blue", "Red") }, held.fields[1]])), undefined, "the options changed")
})

test("AC-16: a form that the question tool did not make, or beyond 4 questions or 4 options, is not opened", () => {
  const [one] = form().fields
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ ...one, key: `q${i}` }))
  assert.ok(asking(form(many(4))))
  assert.ok(asking(form([{ ...one, options: options("a", "b", "c", "d") }])))
  const refused: [string, Form, string?][] = [
    ["five questions", form(many(5))],
    ["no question", form([])],
    ["five options", form([{ ...one, options: options("a", "b", "c", "d", "e") }])],
    ["no options", form([{ ...one, options: [] }])],
    ["two equal options", form([{ ...one, options: options("a", "a") }])],
    ["another field", form([{ key: "q0", type: "boolean", description: "Sure?" }])],
    ["a link", form([{ key: "q0", type: "external", url: "https://a.test" }])],
    ["a condition", form([{ ...one, when: [{ key: "q0", op: "eq", value: "x" }] }])],
    ["a form of an MCP server", form(undefined, { kind: "mcp" })],
    ["a form without a mark", form(undefined, {})],
    ["the mark of the question tool on another tool's form", form(), "plugin_tool"],
  ]
  for (const [name, held, tool] of refused) assert.equal(asking(held, tool), undefined, name)
  assert.equal(askForm(form(), context()), undefined, "a call that nobody saw")
})
