/**
 * The waits with a fake clock, a fake answer script and an imitated OpenCode. Its permissions follow
 * packages/core/src/permission.ts at v2.6.7: a reply is announced first and settles once; "reject" settles every request of the
 * same step; "always" saves the patterns and settles what they now allow; an interrupted request leaves without a signal.
 */
import { test, type TestContext } from "node:test"
import assert from "node:assert/strict"
import type { Form, Permission, Reply } from "./answers.ts"
import { memory, waits, type Host, type Memory, type Request } from "./waits.ts"

type Any = any
const flush = async () => {
  for (let n = 0; n < 5; n++) await new Promise((resolve) => setImmediate(resolve))
}
const form = (id = "frm_1", session = "main"): Form => ({
  id, sessionID: session, metadata: { kind: "question", tool: { messageID: "msg", id: "call_q" } },
  fields: [{ key: "q0", title: "Color", description: "Which color?", type: "string", custom: true, options: [{ value: "Red", label: "Red" }, { value: "Blue", label: "Blue" }] }],
})

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const pending = new Map<string, { request: Permission; agent: string; result?: string }>()
  const forms = new Map<string, Form>()
  const saved: { action: string; resource: string }[] = []
  const settled: Record<string, string> = {}
  const answers: Any[] = []
  const gone: Request[] = []
  const scripts: Any[] = []
  const state = { credential: "one" as string | undefined, base: "/work" as string | undefined, failing: false, beforeReply: async () => {}, afterRead: async () => {}, replies: 0 }
  /** The rule of the plugin's `evaluate` hook: no saved pattern opens a tool outside the role. */
  const allowed = (agent: string, request: Permission) => !(agent === "bridge-scout" && request.action === "subagent") && request.resources.every((one) => saved.some((rule) => rule.action === request.action && (rule.resource === "*" || rule.resource === one)))
  let current: ReturnType<typeof waits>
  const finish = (id: string, result: string) => {
    current.closed(id)
    settled[id] = result
    pending.delete(id)
  }
  const reply = ({ requestID, sessionID, reply, message }: Reply) => {
    const found = pending.get(requestID)
    if (!found || found.request.sessionID !== sessionID) throw new Error(`Permission request not found: ${requestID}`)
    finish(requestID, message ? `${reply}: ${message}` : reply)
    if (reply === "always") for (const resource of found.request.save ?? []) saved.push({ action: found.request.action, resource })
    for (const [id, other] of pending) {
      if (reply === "reject" && other.request.sessionID === sessionID && other.request.source?.messageID === found.request.source?.messageID) finish(id, "reject")
      if (reply === "always" && other.request.metadata?.required !== true && allowed(other.agent, other.request)) finish(id, "always")
    }
  }
  const host: Host = {
    folder: "/work", project: "prj_1",
    servers: async () => ["allye"],
    permissions: async (session) => {
      if (state.failing) throw new Error("not now")
      const list = [...pending.values()].map((one) => one.request).filter((one) => one.sessionID === session)
      await state.afterRead()
      return structuredClone(list)
    },
    forms: async (session) => structuredClone([...forms.values()].filter((one) => one.sessionID === session)),
    reply: async (input) => {
      state.replies++
      await state.beforeReply()
      reply(input)
    },
    answer: async ({ sessionID, formID, answer }) => {
      if (forms.get(formID)?.sessionID !== sessionID) throw new Error("Form already settled")
      forms.delete(formID)
      answers.push({ formID, answer })
      current.closed(formID)
    },
    credential: () => state.credential,
    base: async () => state.base,
    gone: (request) => void gone.push(request),
    start: (payload) => {
      let give: Any
      const script = { payload, id: payload.opencode.request, stopped: 0, confirmed: undefined as boolean | undefined, line: new Promise<Any>((resolve) => (give = resolve)), confirm: (applied: boolean) => void (script.confirmed ??= applied), stop: async () => void (script.stopped++, give(undefined)), give: async (line: Any) => (give(line === undefined ? undefined : JSON.stringify(line)), await flush()) }
      scripts.push(script)
      return script
    },
  }
  const load = (kept: Memory = memory()) => (current = waits(host, kept))
  load()
  const ask = (id: string, { action = "shell", resources = ["ls"], session = "main", agent = "build", message = "msg", call = `call_${id}`, ...more }: Any = {}) => {
    const request: Permission = { id, sessionID: session, action, resources, source: { type: "tool", messageID: message, id: call }, ...more }
    pending.set(id, { request, agent })
    current.asked({ request: id, session, top: "main", form: false })
  }
  return {
    state, scripts, settled, saved, gone, answers, pending, forms, host, load, ask, reply,
    now: () => current,
    question: (id = "frm_1") => {
      forms.set(id, form(id))
      current.asked({ request: id, session: "main", top: "main", form: true })
    },
    call: (id: string, tool: string, input: Any, more: Any = {}) => current.before({ sessionID: "main", messageID: "msg", id, tool, input, ...more }),
    pass: async (ms: number) => {
      await flush()
      for (let left = ms; left > 0; left -= 100) {
        t.mock.timers.tick(Math.min(left, 100))
        await flush()
      }
    },
  }
}

test("AC-21, D-15: a request that is still open after 1 second is opened once, for the top session", async (t) => {
  const s = setup(t)
  s.ask("per_1", { session: "child", agent: "bridge-scout" })
  s.ask("per_2")
  s.now().asked({ request: "per_1", session: "child", top: "main", form: false })
  await s.pass(500)
  s.reply({ sessionID: "main", requestID: "per_2", reply: "once" })
  await s.pass(400)
  assert.equal(s.scripts.length, 0)
  await s.pass(200)
  assert.deepEqual(s.scripts.map((one) => [one.id, one.payload.session_id, one.payload.tool_name]), [["per_1", "main", "Bash"]])
  await s.pass(200_000)
  assert.equal(s.scripts.length, 1)
})

test("AC-12: the chosen option settles exactly this request, and is confirmed only after OpenCode took it", async (t) => {
  const s = setup(t)
  let take = () => {}
  s.state.beforeReply = () => new Promise<void>((resolve) => (take = resolve))
  s.ask("per_1")
  s.ask("per_2", { message: "msg_2" })
  await s.pass(1000)
  await s.scripts[0].give({ option: "deny", text: "Use the other one" })
  assert.deepEqual([s.state.replies, s.scripts[0].confirmed, s.settled], [1, undefined, {}])
  take()
  await flush()
  assert.deepEqual([s.scripts[0].confirmed, s.scripts[0].stopped, s.settled], [true, 0, { per_1: "reject: Use the other one" }])
  assert.deepEqual([s.scripts[1].confirmed, s.scripts[1].stopped], [undefined, 0])
})

test("AC-12: `reject` ends the waits of the same step, `always` those that the saved pattern allows", async (t) => {
  const s = setup(t)
  for (const n of [1, 2]) s.ask(`per_${n}`)
  s.ask("per_3", { message: "msg_2" })
  await s.pass(1000)
  await s.scripts[0].give({ option: "deny" })
  assert.deepEqual([s.settled, s.scripts.map((one) => one.stopped)], [{ per_1: "reject", per_2: "reject" }, [0, 1, 0]])

  const skill = { action: "skill", resources: ["bridge"], save: ["bridge"], message: "msg" }
  s.call("call_per_4", "skill", { id: "bridge" })
  s.ask("per_4", skill)
  s.ask("per_5", { ...skill, session: "child" })
  s.ask("per_6", { ...skill, metadata: { required: true } })
  await s.pass(1000)
  assert.deepEqual(s.scripts[3].payload.opencode.options, ["allow_once", "allow_always", "deny"])
  await s.scripts[3].give({ option: "allow_always" })
  assert.deepEqual([s.settled.per_4, s.settled.per_5, s.settled.per_6, s.saved], ["always", "always", undefined, [{ action: "skill", resource: "bridge" }]])
  assert.deepEqual(s.scripts.slice(3).map((one) => [one.confirmed, one.stopped]), [[true, 0], [undefined, 1], [undefined, 0]])
})

test("AC-18: the answer for one helper settles its request only, and a saved `always` opens no tool outside a role", async (t) => {
  const s = setup(t)
  const helper = { action: "subagent", resources: ["explore"], save: ["explore"] }
  s.call("call_per_1", "subagent", { agent: "explore", prompt: "x" })
  s.ask("per_1", helper)
  s.ask("per_2", { ...helper, session: "child_a", agent: "bridge-scout" })
  s.ask("per_3", { session: "child_a", agent: "bridge-engineer", message: "msg_a" })
  s.ask("per_4", { session: "child_b", agent: "bridge-engineer", message: "msg_a" })
  await s.pass(1000)
  await s.scripts[2].give({ option: "deny" })
  assert.deepEqual(s.settled, { per_3: "reject" })
  await s.scripts[0].give({ option: "allow_always" })
  assert.deepEqual(s.settled, { per_3: "reject", per_1: "always" })
  assert.deepEqual([...s.pending.keys()], ["per_2", "per_4"])
  assert.deepEqual([s.scripts[1].stopped, s.scripts[3].stopped], [0, 0])
})

test("AC-13: an answered question fills the form with OpenCode's values; one that OpenCode settled first is not applied", async (t) => {
  const s = setup(t)
  s.call("call_q", "question", { questions: [] })
  s.question()
  await s.pass(1000)
  assert.equal(s.scripts[0].payload.tool_name, "AskUserQuestion")
  await s.scripts[0].give({ answers: [{ q: 0, picks: [1] }] })
  assert.deepEqual([s.answers, s.scripts[0].confirmed], [[{ formID: "frm_1", answer: { q0: "Blue" } }], true])
  s.question("frm_2")
  await s.pass(1000)
  s.forms.delete("frm_2")
  await s.scripts[1].give({ answers: [{ q: 0, picks: [1] }] })
  assert.deepEqual([s.answers.length, s.scripts[1].confirmed], [1, false])
})

test("AC-16: a form whose question call was not seen is not opened", async (t) => {
  const s = setup(t)
  s.question()
  await s.pass(5000)
  assert.equal(s.scripts.length, 0)
})

test("AC-14: settled in OpenCode first, the wait ends at once and a later answer changes nothing", async (t) => {
  const s = setup(t)
  s.ask("per_1")
  await s.pass(1000)
  s.reply({ sessionID: "main", requestID: "per_1", reply: "once" })
  assert.equal(s.scripts[0].stopped, 1)
  await s.scripts[0].give({ option: "deny" })
  assert.deepEqual([s.settled, s.state.replies], [{ per_1: "once" }, 0])
})

test("AC-14: a request that OpenCode dropped without a signal ends within 2 seconds and is told to the reporter", async (t) => {
  const s = setup(t)
  s.ask("per_1")
  await s.pass(3100)
  s.pending.delete("per_1")
  await s.pass(2000)
  assert.deepEqual([s.scripts[0].stopped, s.gone.map((one) => one.request)], [1, ["per_1"]])
  s.ask("per_2")
  await s.pass(1000)
  s.pending.delete("per_2")
  s.now().look()
  await flush()
  assert.equal(s.scripts[1].stopped, 1, "at once after a turn that was stopped")
})

test("BR-06: while OpenCode cannot be read, nothing is opened, dropped or applied", async (t) => {
  const s = setup(t)
  s.ask("per_1")
  await s.pass(1000)
  s.state.failing = true
  s.ask("per_2")
  await s.pass(4000)
  assert.deepEqual([s.scripts.length, s.scripts[0].stopped, s.gone], [1, 0, []])
  await s.scripts[0].give({ option: "allow_once" })
  assert.deepEqual([s.state.replies, s.scripts[0].confirmed], [0, false])
})

test("AC-17: a reply seen while the request is read again wins, and a refusal by OpenCode is not tried again", async (t) => {
  const s = setup(t)
  s.ask("per_1")
  await s.pass(1000)
  // The list still holds the request; the reply is announced before it arrives.
  s.state.afterRead = async () => {
    s.state.afterRead = async () => {}
    s.reply({ sessionID: "main", requestID: "per_1", reply: "reject" })
  }
  await s.scripts[0].give({ option: "allow_once" })
  assert.deepEqual([s.state.replies, s.settled], [0, { per_1: "reject" }])

  s.ask("per_2")
  await s.pass(1000)
  s.state.beforeReply = async () => {
    s.pending.delete("per_2")
  }
  await s.scripts[1].give({ option: "allow_once" })
  await s.pass(10_000)
  assert.deepEqual([s.state.replies, s.scripts[1].confirmed, s.scripts.length], [1, false, 2])
})

test("AC-17: malformed, not offered, ended, switched off or of another pairing: nothing is settled and nothing opened again", async (t) => {
  const s = setup(t)
  const cases: [string, Any, (() => void)?][] = [
    ["not offered", { option: "allow_always" }],
    ["another kind", { answers: [{ q: 0, picks: [0] }] }],
    ["malformed", { option: 7 }],
    ["killed", undefined],
    ...["not_opened", "failed", "timeout", "expired", "malformed", "switched_off"].map((ended) => [ended, { ended }] as [string, Any]),
    ["switched off since", { option: "allow_once" }, () => (s.state.credential = undefined)],
    ["another pairing since", { option: "allow_once" }, () => (s.state.credential = "two")],
    ["changed since", { option: "allow_once" }, () => (s.pending.get(`per_${s.scripts.length - 1}`)!.request.resources = ["rm"])],
  ]
  for (const [index, [name, line, change]] of cases.entries()) {
    s.state.credential = "one"
    s.ask(`per_${index}`)
    await s.pass(1000)
    change?.()
    await s.scripts[index].give(line)
    assert.equal(s.scripts[index].confirmed, false, name)
  }
  await s.pass(10_000)
  assert.deepEqual([s.state.replies, s.settled, s.scripts.length], [0, {}, cases.length])
})

test("AC-16, AC-17: with Live or the texts off nothing is opened, and switched off elsewhere an open wait ends", async (t) => {
  const s = setup(t)
  s.ask("per_1")
  await s.pass(1000)
  s.state.credential = undefined
  s.ask("per_2")
  await s.pass(3000)
  assert.deepEqual([s.scripts.length, s.scripts[0].stopped], [1, 1])
  s.state.credential = "two"
  await s.pass(10_000)
  assert.equal(s.scripts.length, 1)
})

test("a wait that Allye ended is opened once more while OpenCode still asks, never a third time", async (t) => {
  const s = setup(t)
  s.ask("per_1")
  s.ask("per_2", { message: "msg_2" })
  await s.pass(1000)
  const ended = { ended: "terminal", reason: "sub_stop" }
  await s.scripts[1].give(ended)
  s.reply({ sessionID: "main", requestID: "per_2", reply: "once" })
  await s.scripts[0].give(ended)
  await s.pass(1000)
  assert.deepEqual(s.scripts.map((one) => one.id), ["per_1", "per_2", "per_1"])
  await s.scripts[2].give(ended)
  await s.pass(10_000)
  assert.equal(s.scripts.length, 3)
})

test("loaded again, the old wait ends first; what OpenCode still holds is opened once more, never a third time", async (t) => {
  const s = setup(t)
  const kept = memory()
  s.load(kept)
  s.ask("per_1")
  await s.pass(1000)
  let ended = () => {}
  s.scripts[0].stop = () => new Promise<void>((resolve) => (ended = resolve))
  for (const count of [1, 2, 2]) {
    s.now().dispose()
    s.load(kept)
    s.now().asked({ request: "per_1", session: "main", top: "main", form: false })
    await s.pass(3000)
    assert.equal(s.scripts.length, count)
    ended()
    await s.pass(100)
  }
  await s.scripts[0].give({ option: "allow_once" })
  assert.equal(s.state.replies, 0)
})

test("AC-17: `quiet` ends the waits first and opens or applies nothing until its work is done", async (t) => {
  const s = setup(t)
  s.ask("per_1")
  await s.pass(500)
  s.ask("per_2", { message: "msg_2" })
  await s.pass(600)
  const order: string[] = []
  const { stop } = s.scripts[0]
  s.scripts[0].stop = async () => {
    await stop()
    order.push("ended")
  }
  let done = () => {}
  const work = s.now().quiet(() => new Promise<string>((resolve) => (order.push("work"), (done = () => resolve("ok")))))
  await flush()
  assert.deepEqual(order, ["ended", "work"])
  s.ask("per_3")
  await s.pass(2000)
  done()
  assert.equal(await work, "ok")
  await s.pass(5000)
  assert.deepEqual([s.scripts.length, s.state.replies], [1, 0])
})

test("D-12: the call that asks gives path and risk; contents are not kept, and a finished call is forgotten", async (t) => {
  const s = setup(t)
  const kept = memory()
  s.load(kept)
  s.call("call_1", "write", { path: "src/a.ts", content: "MARKER" })
  assert.doesNotMatch(JSON.stringify(kept.calls), /MARKER/)
  const edit = { action: "edit", resources: ["src/a.ts"], call: "call_1" }
  s.ask("per_1", edit)
  await s.pass(1000)
  assert.deepEqual([s.scripts[0].payload.tool_input, s.scripts[0].payload.opencode.high], [{ file_path: "/work/src/a.ts" }, false])
  s.state.base = undefined
  s.ask("per_2", edit)
  await s.pass(1000)
  assert.deepEqual([s.scripts[1].payload.tool_input, s.scripts[1].payload.opencode.high], [{}, true])
  s.now().after({ sessionID: "main", messageID: "msg", id: "call_1", tool: "write", codemode: false })
  assert.deepEqual(kept.calls, [])
  for (let n = 0; n < 300; n++) s.call(`c${n}`, "read", {})
  assert.equal(kept.calls.length, 200)
})

test("D-13: inside Code Mode the call is not known; when only tools of others run there, nothing is opened", async (t) => {
  const s = setup(t)
  // OpenCode names the outer call as the source, and gives each inner call an id of its own.
  s.call("call_x", "execute", { code: "MARKER" })
  s.call("call_in", "plugin_tool", {}, { codemode: true })
  s.ask("per_1", { call: "call_x" })
  await s.pass(1000)
  assert.equal(s.scripts.length, 0)
  s.call("call_in2", "shell", { command: "ls" }, { codemode: true })
  s.ask("per_2", { call: "call_x" })
  await s.pass(1000)
  assert.deepEqual([s.scripts[0].id, s.scripts[0].payload.tool_input, s.scripts[0].payload.opencode.high], ["per_2", {}, true])
  s.call("call_p", "plugin_tool", {})
  s.ask("per_3", { call: "call_p" })
  await s.pass(1000)
  assert.equal(s.scripts.length, 1, "a tool of another plugin, called directly")
})
