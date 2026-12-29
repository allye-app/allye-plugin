/** The runner with small scripts in place of the packaged ones, and at the end once with the real ones against a loopback API. */
import { test, type TestContext } from "node:test"
import assert from "node:assert/strict"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { setTimeout as pause } from "node:timers/promises"
import type { Form, Permission } from "./answers.ts"
import { fromBefore, fromEvent, type Signal } from "./events.ts"
import { dataFolder, runner, safePath, type RunnerOptions } from "./runner.ts"

type Any = any
const until = async (what: () => boolean, ms = 8000) => {
  for (const end = Date.now() + ms; !what(); await pause(10)) if (Date.now() > end) throw new Error(`waited too long for ${what}`)
}
const SESSIONS: Record<string, Any> = {
  ses_main: { id: "ses_main", title: "Fix the login page", location: { directory: "/work/app" } },
  ses_other: { id: "ses_other", location: { directory: "/work/app" } },
  ses_child: { id: "ses_child", parentID: "ses_main", agent: "bridge-scout", location: { directory: "/work/app" } },
}
const execution = (what: string, sessionID = "ses_main") => (): Signal | undefined => fromEvent({ type: `session.execution.${what}`, data: { sessionID } })
const call = (n: number, sessionID = "ses_main") => () => fromBefore({ sessionID, tool: "read", id: `call_${n}`, input: { path: "a.ts" } })

function setup(t: TestContext, { paired = true, env = {} as Record<string, string>, ...options }: Partial<Omit<RunnerOptions, "env">> & { paired?: boolean; env?: Record<string, string> } = {}) {
  const home = mkdtempSync(join(tmpdir(), "allye-live-"))
  const hooksDir = join(home, "hooks")
  const data = join(home, "data", "allye", "opencode")
  const log = join(home, "log")
  mkdirSync(hooksDir)
  mkdirSync(data, { recursive: true, mode: 0o700 })
  chmodSync(data, 0o700)
  const script = (name: string, body: string) => writeFileSync(join(hooksDir, name), body, { mode: 0o600 }) // not executable: npm can lose the bit
  script("live-report.sh", `{ cat; echo; } >>'${log}'`)
  const credential = (content = "{}") => {
    writeFileSync(join(data, "new"), content, { mode: 0o600 })
    renameSync(join(data, "new"), join(data, "hook-credential.json"))
  }
  if (paired) credential()
  const runners: ReturnType<typeof runner>[] = []
  const start = (more: Partial<RunnerOptions> = {}) => {
    const live = runner({ hooksDir, directory: "/work/app", env: { PATH: process.env.PATH, HOME: home, XDG_DATA_HOME: join(home, "data"), ...env }, session: async (id) => SESSIONS[id] ?? Promise.reject(new Error("not found")), ...options, ...more })
    runners.push(live)
    return live
  }
  t.after(async () => {
    for (const live of runners) live.dispose()
    // The real reporter starts a watcher that follows this process; it is ended here instead of with it.
    const locks = existsSync(join(data, "live")) ? readdirSync(join(data, "live")).filter((name) => name.endsWith(".watch.lock")) : []
    for (const lock of locks) {
      try {
        process.kill(Number(readFileSync(join(data, "live", lock, "p"), "utf8").split(" ")[0]), "SIGTERM")
      } catch {} // it ended by itself
    }
    rmSync(home, { recursive: true, force: true })
  })
  return {
    home, hooksDir, data, log, script, credential, start,
    sent: (): Any[] => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) : []),
    lines: (name: string) => (existsSync(join(home, name)) ? readFileSync(join(home, name), "utf8").trim().split("\n") : []),
    names: () => (existsSync(log) ? [...readFileSync(log, "utf8").matchAll(/"hook_event_name":"(\w+)"/g)].map((m) => m[1]) : []),
    flag: (name: string, on = true) => {
      mkdirSync(join(data, "live"), { recursive: true, mode: 0o700 })
      if (on) writeFileSync(join(data, "live", name), "", { mode: 0o600 })
      else rmSync(join(data, "live", name))
    },
  }
}

test("AC-01: the payloads of a session reach the reporter one after another, in order", async (t) => {
  const s = setup(t)
  s.script("live-report.sh", `[ -e '${s.home}/busy' ] && echo '{"overlap":true}' >>'${s.log}'; : >'${s.home}/busy'; IFS= read -r line || true; case "$line" in *SessionStart*) sleep 0.2 ;; esac; printf '%s\\n' "$line" >>'${s.log}'; rm '${s.home}/busy'`)
  const live = s.start()
  live.signal(execution("started"))
  for (let n = 0; n < 5; n++) live.signal(call(n))
  live.signal(execution("succeeded"))
  await until(() => s.sent().length === 8)
  assert.deepEqual(s.sent().map((x) => x.tool_use_id ?? x.hook_event_name), ["SessionStart", "UserPromptSubmit", "call_0", "call_1", "call_2", "call_3", "call_4", "Stop"])
})

test("the scripts get a closed environment, and the data folder never comes from outside", async (t) => {
  const env = { ALLYE_SPEC: "ALY-7", ALLYE_TASK: "ALY-7.3; x", CLAUDE_PLUGIN_DATA: "/claude", CLAUDE_CONFIG_DIR: "/claude", BASH_ENV: "/evil", ENV: "/evil", CURL_HOME: "/evil", SSL_CERT_FILE: "/evil", LIVE_HASH: "x", ALLYE_API_URL: "https://api.allye.app", ALLYE_SESSION_LABEL: "x", ALLYE_LIVE_WATCH: "0", NODE_OPTIONS: "x" }
  const s = setup(t, { env })
  const names = "PATH HOME CLAUDE_PLUGIN_DATA ALLYE_SPEC"
  for (const script of ["live-report.sh", "session-preferences.sh", "allye-hooks.sh"]) s.script(script, `env >'${s.home}/${script}.new'; mv '${s.home}/${script}.new' '${s.home}/${script}.env'`)
  const live = s.start()
  live.signal(execution("started"))
  await live.preferences("ses_main")
  await live.hooks(["live", "status"])
  await until(() => existsSync(join(s.home, "live-report.sh.env")))
  for (const script of ["live-report.sh", "session-preferences.sh", "allye-hooks.sh"]) {
    const got = Object.fromEntries(readFileSync(join(s.home, `${script}.env`), "utf8").trim().split("\n").map((line) => line.split(/=(.*)/s).slice(0, 2)))
    for (const own of ["PWD", "SHLVL", "_", "OLDPWD"]) delete got[own] // bash sets them itself
    assert.deepEqual(Object.keys(got).sort(), names.split(" ").sort(), script)
    assert.deepEqual([got.CLAUDE_PLUGIN_DATA, got.ALLYE_SPEC], [s.data, "ALY-7"])
  }
  await live.hooks(["begin"], { ALLYE_API_URL: env.ALLYE_API_URL })
  assert.match(readFileSync(join(s.home, "allye-hooks.sh.env"), "utf8"), /^ALLYE_API_URL=https:\/\/api\.allye\.app$/m)
})

test("S-12: only an absolute folder that needs no care inside quotes is used", () => {
  assert.equal(dataFolder({}, "/home/me"), "/home/me/.local/share/allye/opencode")
  assert.equal(dataFolder({ XDG_DATA_HOME: "" }, "/home/me"), "/home/me/.local/share/allye/opencode")
  assert.equal(dataFolder({ XDG_DATA_HOME: "/data/my files" }, "/home/me"), "/data/my files/allye/opencode")
  assert.equal(dataFolder({ CLAUDE_PLUGIN_DATA: "/claude" }, "/home/me"), "/home/me/.local/share/allye/opencode")
  for (const bad of ["relative", "./x", "/a'b", '/a"b', "/a\\b", "/a`b", "/a$b", "/a\nb", "/a\u0007b", "/a\u0085b"]) {
    assert.equal(dataFolder({ XDG_DATA_HOME: bad }, "/home/me"), undefined, JSON.stringify(bad))
    assert.equal(safePath(bad), false)
  }
})

test("AC-05: not paired, no script starts, also when the environment names the folder of a paired Claude Code", async (t) => {
  const s = setup(t, { paired: false, env: { CLAUDE_PLUGIN_DATA: "/tmp" } })
  s.script("session-preferences.sh", `echo x >>'${s.log}'`)
  const claude = join(s.home, "claude")
  mkdirSync(claude, { mode: 0o700 })
  writeFileSync(join(claude, "hook-credential.json"), "{}", { mode: 0o600 })
  const live = s.start({ env: { PATH: process.env.PATH, HOME: s.home, XDG_DATA_HOME: join(s.home, "data"), CLAUDE_PLUGIN_DATA: claude } })
  live.signal(execution("started"))
  live.signal(call(1))
  assert.equal(await live.preferences("ses_main"), "")
  assert.equal(live.paired(), false)
  await pause(200)
  assert.equal(existsSync(s.log), false)
  // Paired in the middle of a session: it is reported from its next event, from its start.
  s.credential()
  live.signal(call(2))
  await until(() => s.names().length === 3)
  assert.deepEqual(s.names(), ["SessionStart", "UserPromptSubmit", "PreToolUse"])
})

test("AC-05: with Live off no reporter starts and the preferences still load; on again, a session begins anew", async (t) => {
  const s = setup(t)
  s.script("session-preferences.sh", `echo '{"hookSpecificOutput":{"additionalContext":"likes tea"}}'`)
  const live = s.start()
  live.signal(execution("started"))
  await until(() => s.names().length === 2)
  s.flag("off")
  live.signal(call(1))
  live.signal(execution("succeeded"))
  assert.equal(await live.preferences("ses_main"), "likes tea")
  await pause(200)
  assert.equal(s.names().length, 2)
  s.flag("off", false)
  live.signal(execution("started"))
  await until(() => s.names().length === 4)
  assert.deepEqual(s.names().slice(2), ["SessionStart", "UserPromptSubmit"])
})

test("AC-05: what waits when Live is switched off, or another account is paired, is not reported", async (t) => {
  for (const change of ["off", "pair"]) {
    const s = setup(t)
    s.script("live-report.sh", `{ cat; echo; } >>'${s.log}'; while [ ! -e '${s.home}/go' ]; do sleep 0.02; done`)
    const live = s.start()
    live.signal(execution("started"))
    live.signal(call(1))
    await until(() => s.names().length === 1)
    if (change === "off") s.flag("off")
    else s.credential("{ }")
    writeFileSync(join(s.home, "go"), "")
    await pause(300)
    assert.deepEqual(s.names(), ["SessionStart"], change)
  }
})

test("AC-06: a reporter that hangs is ended with what it started, and the session goes on", async (t) => {
  const s = setup(t, { limits: { report: 300 } })
  s.script("live-report.sh", `IFS= read -r line || true; printf '%s\\n' "$line" >>'${s.log}'; case "$line" in *SessionStart*) sleep 60 & echo $! >'${s.home}/pid'; wait ;; esac`)
  const live = s.start()
  const before = performance.now()
  live.signal(execution("started"))
  assert.ok(performance.now() - before < 100, "the caller does not wait")
  await until(() => s.names().length === 2)
  const pid = Number(readFileSync(join(s.home, "pid"), "utf8"))
  await until(() => {
    try {
      return /^\d+ \(.*\) Z/.test(readFileSync(`/proc/${pid}/stat`, "utf8"))
    } catch {
      return true
    }
  })
})

test("AC-06: a reporter that fails or is missing, or no bash at all, is no error of the session", async (t) => {
  const s = setup(t)
  s.script("live-report.sh", `echo noise; echo noise >&2; exec 0<&-; echo '{"hook_event_name":"x"}' >>'${s.log}'; exit 3`)
  const failing = s.start()
  for (let n = 0; n < 3; n++) failing.signal(call(n))
  await until(() => s.names().length >= 5)
  const big = s.start({ directory: "/big" })
  big.signal(() => fromBefore({ sessionID: "ses_main", tool: "shell", id: "c", input: { description: "x".repeat(500_000) } }))
  await pause(200)
  for (const more of [{ hooksDir: join(s.home, "nothing") }, { env: { PATH: "/nowhere", XDG_DATA_HOME: join(s.home, "data") } }] as Partial<RunnerOptions>[]) {
    const live = s.start({ directory: JSON.stringify(more), ...more })
    live.signal(execution("started"))
    assert.equal(await live.preferences("ses_main"), "")
    assert.notEqual((await live.hooks(["x"]))?.ok, true)
  }
  failing.signal(() => {
    throw new Error("a shape nobody expected")
  })
})

test("BR-05: a session that cannot be read is not reported, and does not hold up the others", async (t) => {
  const s = setup(t, { limits: { session: 100 }, session: (id) => (id === "ses_hangs" ? new Promise(() => {}) : id === "ses_wrong" ? Promise.resolve(SESSIONS.ses_other) : SESSIONS[id] ? Promise.resolve(SESSIONS[id]) : Promise.reject(new Error("gone"))) })
  const live = s.start()
  for (const id of ["ses_gone", "ses_hangs", "ses_wrong", "ses_child"]) live.signal(execution("started", id))
  await until(() => s.sent().length === 2)
  assert.deepEqual(s.sent().map((x) => [x.hook_event_name, x.session_id, x.agent_type]), [["SessionStart", "ses_main", undefined], ["SubagentStart", "ses_main", "bridge-scout"]])
})

test("a reload of the plugin starts no session twice, ends none and loses nothing that waits", async (t) => {
  const s = setup(t)
  s.script("session-preferences.sh", `echo x >>'${s.home}/reads'; echo '{"hookSpecificOutput":{"additionalContext":"likes tea"}}'`)
  const first = s.start()
  first.signal(execution("started"))
  await until(() => s.names().length === 2)
  assert.equal(await first.preferences("ses_main"), "likes tea")
  s.script("live-report.sh", `sleep 60`)
  first.signal(call(1))
  first.signal(execution("succeeded"))
  await pause(100)
  first.dispose()
  first.signal(call(2))
  s.script("live-report.sh", `{ cat; echo; } >>'${s.log}'`)
  const second = s.start()
  second.signal(execution("started"))
  assert.equal(await second.preferences("ses_main"), "likes tea")
  await until(() => s.names().length === 4)
  assert.deepEqual(s.names().slice(2), ["Stop", "UserPromptSubmit"])
  assert.equal(readFileSync(join(s.home, "reads"), "utf8"), "x\n")
})

test("a session that produces more than the reporter can take loses tool lines, not states", async (t) => {
  const s = setup(t)
  s.script("live-report.sh", `while [ ! -e '${s.home}/go' ]; do sleep 0.02; done; { cat; echo; } >>'${s.log}'`)
  const live = s.start()
  live.signal(execution("started"))
  for (let n = 0; n < 500; n++) live.signal(call(n))
  live.signal(execution("succeeded"))
  await pause(100)
  writeFileSync(join(s.home, "go"), "")
  await until(() => s.names().at(-1) === "Stop", 30_000)
  assert.ok(s.names().length <= 202, String(s.names().length))
  assert.deepEqual(s.names().slice(0, 2), ["SessionStart", "UserPromptSubmit"])
})

test("AC-03: the preferences are read once per session and again after a compaction; a helper gets none", async (t) => {
  const s = setup(t)
  s.script("session-preferences.sh", `echo x >>'${s.home}/reads'; echo warning >&2; echo "{\\"hookSpecificOutput\\":{\\"additionalContext\\":\\"read $(wc -l <'${s.home}/reads' | tr -d ' ')\\"}}"`)
  const live = s.start()
  assert.deepEqual(await Promise.all([live.preferences("ses_main"), live.preferences("ses_main")]), ["read 1", "read 1"])
  assert.equal(await live.preferences("ses_main"), "read 1")
  assert.deepEqual([await live.preferences("ses_child"), await live.preferences("ses_gone")], ["", ""])
  live.compacted("ses_main")
  assert.equal(await live.preferences("ses_main"), "read 2")
  assert.equal(await live.preferences("ses_other"), "read 3")
  s.credential("{ }")
  assert.equal(await live.preferences("ses_main"), "", "of another pairing")
  rmSync(join(s.data, "hook-credential.json"))
  assert.equal(await live.preferences("ses_other"), "", "unpaired")
})

test("AC-03: preferences that do not come in time are left out until the next compaction", async (t) => {
  const s = setup(t, { limits: { preferences: 300 } })
  s.script("session-preferences.sh", `echo x >>'${s.home}/reads'; sleep 60`)
  const live = s.start()
  const before = performance.now()
  assert.equal(await live.preferences("ses_main"), "")
  assert.ok(performance.now() - before < 2000)
  const again = performance.now()
  assert.equal(await live.preferences("ses_main"), "")
  assert.ok(performance.now() - again < 100, "only the first request waits")
  const hanging = s.start({ directory: "/b", session: () => new Promise(() => {}) })
  assert.equal(await hanging.preferences("ses_main"), "", "a session that cannot be read either")
  assert.equal(readFileSync(join(s.home, "reads"), "utf8"), "x\n")
  for (const output of ["", "no json", "null", "7", "{}", '{"hookSpecificOutput":{"additionalContext":7}}']) {
    s.script("session-preferences.sh", `printf '%s' '${output}'`)
    live.compacted("ses_main")
    assert.equal(await live.preferences("ses_main"), "", output)
  }
})

test("the events are followed until the plugin is unloaded, also after the stream broke", async (t) => {
  const s = setup(t)
  const live = s.start()
  let streams = 0
  let closed = false
  const done = live.listen(async function* (signal) {
    streams++
    if (streams === 1) {
      yield { type: "session.execution.started", data: { sessionID: "ses_main" } }
      throw new Error("the stream broke")
    }
    yield { type: "session.execution.succeeded", data: { sessionID: "ses_main" } }
    await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve()))
    closed = true
  })
  await until(() => s.names().length === 3)
  assert.deepEqual(s.names(), ["SessionStart", "UserPromptSubmit", "Stop"])
  live.dispose()
  await done
  assert.deepEqual([streams, closed], [2, true])
})

// ─── Answers from Allye ───

/** What OpenCode holds, and the signals it gives. */
function requests() {
  const [permissions, forms, replies] = [[] as Permission[], [] as Form[], [] as Any[]]
  let give: (event: Any) => void = () => {}
  const drop = (id: string) => void permissions.splice(permissions.findIndex((one) => one.id === id), 1)
  return {
    replies, drop,
    answering: {
      folder: "/work/app", project: "prj_1",
      servers: async () => [],
      permissions: async (id: string) => permissions.filter((one) => one.sessionID === id),
      forms: async (id: string) => forms.filter((one) => one.sessionID === id),
      reply: async (reply: Any) => {
        replies.push(reply)
        drop(reply.requestID)
        give({ type: "permission.replied", data: reply })
      },
      answer: async (input: Any) => void replies.push(input),
    },
    listen: (live: ReturnType<typeof runner>) =>
      void live.listen(async function* (signal) {
        const events: Any[] = []
        let wake = () => {}
        give = (event) => (events.push(event), wake())
        signal.addEventListener("abort", () => wake())
        while (!signal.aborted) {
          while (events.length) yield events.shift()
          await new Promise<void>((resolve) => (wake = resolve))
        }
      }),
    ask: (id: string, action = "read", resources = ["src/a.ts"]) => {
      const request = { id, sessionID: "ses_main", action, resources, source: { type: "tool", messageID: "msg", id: `call_${id}` } }
      permissions.push(request)
      give({ type: "permission.asked", data: request })
    },
    replied: (id: string) => {
      drop(id)
      give({ type: "permission.replied", data: { sessionID: "ses_main", requestID: id, reply: "once" } })
    },
  }
}
const read = (id: string) => ({ sessionID: "ses_main", messageID: "msg", id: `call_${id}`, tool: "read", input: { path: "src/a.ts" } })

test("AC-12, S-08: the answer script gets its payload on stdin and a closed environment, and the word only after OpenCode's yes", async (t) => {
  const o = requests()
  const s = setup(t, { answering: o.answering, env: { LIVE_ANSWER_DEBUG: "1", ALLYE_API_URL: "x", BASH_ENV: "/evil" } })
  s.script("live-answer.sh", `env >'${s.home}/env'; echo "$#" >'${s.home}/args'; cat >'${s.home}/payload'; echo '{"option":"allow_once"}'; IFS= read -r -t 5 word <&3; echo "word $word" >'${s.home}/word.new'; mv '${s.home}/word.new' '${s.home}/word'`)
  const live = s.start()
  o.listen(live)
  live.before(read("per_1"))
  o.ask("per_1")
  await until(() => existsSync(join(s.home, "word")))
  assert.deepEqual(s.lines("word"), ["word applied"])
  assert.deepEqual(o.replies, [{ sessionID: "ses_main", requestID: "per_1", reply: "once" }])
  assert.deepEqual(JSON.parse(s.lines("payload")[0]), {
    hook_event_name: "PermissionRequest", session_id: "ses_main", tool_name: "Read", tool_input: { file_path: "/work/app/src/a.ts" },
    opencode: { request: "per_1", options: ["allow_once", "deny"], more: false, high: false, folder: "/work/app" },
  })
  assert.deepEqual(s.lines("env").map((line) => line.split("=")[0]).filter((name) => !["PWD", "SHLVL", "_", "OLDPWD"].includes(name)).sort(), ["CLAUDE_PLUGIN_DATA", "HOME", "PATH"])
  assert.deepEqual(s.lines("args"), ["0"])
})

test("AC-14, S-09: a stop reaches only the script, which gets time to cancel; one that never ends is killed with its group", async (t) => {
  const o = requests()
  const s = setup(t, { answering: o.answering, limits: { cancel: 2500 } })
  s.script("live-answer.sh", `trap 'stopped=1' TERM; echo x >>'${s.home}/started'; sleep 2.4 && [ "$stopped" = 1 ] && echo cancelled >>'${s.home}/end'`)
  const live = s.start()
  o.listen(live)
  o.ask("per_1")
  await until(() => s.lines("started").length === 1)
  o.replied("per_1")
  await until(() => s.lines("end").length === 1)

  s.script("live-answer.sh", `trap '' TERM; sleep 60 & echo $! >'${s.home}/pid'; wait`)
  o.ask("per_2")
  await until(() => existsSync(join(s.home, "pid")))
  const before = performance.now()
  let ended = 0
  await live.quiet(async () => void (ended = performance.now() - before))
  assert.ok(ended >= 2000 && ended < 5000, String(ended))
  await until(() => {
    try {
      return /^\d+ \(.*\) Z/.test(readFileSync(`/proc/${s.lines("pid")[0]}/stat`, "utf8"))
    } catch {
      return true
    }
  })
})

test("an answer script that never ends is killed with its group at the total limit", async (t) => {
  const o = requests()
  const s = setup(t, { answering: o.answering, limits: { answer: 1000, cancel: 500 } })
  s.script("live-answer.sh", `trap '' TERM; sleep 60 & echo "$$ $!" >'${s.home}/pids.new'; mv '${s.home}/pids.new' '${s.home}/pids'; wait`)
  const live = s.start()
  o.listen(live)
  o.ask("per_1")
  await until(() => existsSync(join(s.home, "pids")))
  const gone = (pid: string) => {
    try {
      return /^\d+ \(.*\) Z/.test(readFileSync(`/proc/${pid}/stat`, "utf8"))
    } catch {
      return true
    }
  }
  const pids = s.lines("pids")[0].split(" ")
  await until(() => pids.every(gone), 4000)
})

test("AC-16, S-07: with any switch off no answer script starts", async (t) => {
  for (const flag of ["off", "disabled", "activity-off", "detailed-off", "none"]) {
    const o = requests()
    const s = setup(t, { answering: o.answering })
    s.script("live-answer.sh", `echo x >>'${s.home}/started'`)
    const live = s.start()
    o.listen(live)
    o.ask("per_1")
    await until(() => s.names().includes("PermissionRequest"))
    if (flag !== "none") s.flag(flag)
    await pause(1300)
    assert.equal(s.lines("started").length, flag === "none" ? 1 : 0, flag)
  }
})

test("AC-14, BR-11: a request that is gone without a signal ends the wait, and the session goes on in Live", async (t) => {
  const o = requests()
  const s = setup(t, { answering: o.answering })
  s.script("live-answer.sh", `trap 'echo cancelled >>"${s.home}/end"; exit 0' TERM; echo x >>'${s.home}/started'; while :; do sleep 0.05; done`)
  const live = s.start()
  o.listen(live)
  live.signal(execution("started"))
  o.ask("per_1")
  await until(() => s.lines("started").length === 1)
  o.drop("per_1")
  await until(() => s.names().length === 4, 3000)
  assert.deepEqual(s.names(), ["SessionStart", "UserPromptSubmit", "PermissionRequest", "UserPromptSubmit"])
  await until(() => s.lines("end").length === 1, 900)

  o.ask("per_2")
  await until(() => s.lines("started").length === 2)
  o.drop("per_2")
  live.signal(execution("interrupted"))
  await until(() => s.lines("end").length === 2, 900) // at once, not with the next look
})

test("a reload of the plugin ends the wait, and opens what OpenCode still holds once more", async (t) => {
  const o = requests()
  const s = setup(t, { answering: o.answering })
  s.script("live-answer.sh", `trap 'sleep 0.3; echo end >>"${s.home}/order"; exit 0' TERM; echo start >>'${s.home}/order'; while :; do sleep 0.05; done`)
  for (const count of [1, 3, 4]) {
    const live = s.start()
    o.listen(live)
    if (count === 1) o.ask("per_1")
    await until(() => s.lines("order").length === count)
    if (count < 4) await pause(100)
    else await pause(1500)
    live.dispose()
    if (count === 3) await until(() => s.lines("order").length === 4)
  }
  assert.deepEqual(s.lines("order"), ["start", "end", "start", "end"])
})

test("with the real answer script: opened, applied in OpenCode, then delivered; settled in OpenCode, it is cancelled", async (t) => {
  const calls: Any[] = []
  const server = createServer((request, response) => {
    let body = ""
    request.on("data", (part) => (body += part)).on("end", async () => {
      const path = `${request.method} ${request.url}`
      if (request.url!.startsWith("/api/live/requests")) calls.push({ path, body: body && JSON.parse(body), applied: o.replies.length })
      const count = calls.filter((one) => one.path === "POST /api/live/requests").length
      if (path === "POST /api/live/requests" && count === 2) await pause(1000) // a slow open
      const data =
        path === "POST /api/live/requests" ? { id: `req_${count}`, answerable: true, created: true, expiresAt: new Date(Date.now() + 100_000).toISOString() }
        : path.endsWith("/wait") ? { status: "answered", decision: { behavior: "deny", option: "deny", message: "Use\u0007 the other one" } }
        : {}
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ success: true, data }))
    })
  })
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready))
  t.after(() => void server.close())
  const o = requests()
  const s = setup(t, { hooksDir: resolve(import.meta.dirname, "../../../../hooks"), answering: o.answering })
  s.credential(JSON.stringify({ token: `alyh_${"a".repeat(43)}`, email: "me@example.com", tenantName: "Org", deviceName: "box", apiUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, clientKind: "opencode" }))
  const live = s.start()
  o.listen(live)
  o.ask("per_1", "shell", ["curl MARKER"])
  await until(() => calls.length === 3)
  assert.deepEqual(calls.map((one) => [one.path, one.applied]), [["POST /api/live/requests", 0], ["GET /api/live/requests/req_1/wait", 0], ["POST /api/live/requests/req_1/ack", 1]])
  assert.deepEqual(o.replies, [{ sessionID: "ses_main", requestID: "per_1", reply: "reject", message: "Use the other one" }])
  assert.deepEqual([calls[0].body.risk, calls[0].body.tool, calls[0].body.options.map((one: Any) => one.id)], ["high", "Bash", ["allow_once", "deny"]])
  assert.doesNotMatch(JSON.stringify(calls), /MARKER|ses_main|per_1|\/work/)

  o.ask("per_2")
  await until(() => calls.length === 4)
  o.replied("per_2")
  const before = performance.now()
  await until(() => calls.length === 5)
  assert.equal(calls[4].path, "POST /api/live/requests/req_2/cancel")
  assert.ok(performance.now() - before < 3000)
  await pause(300)
  assert.deepEqual([calls.length, o.replies.length], [5, 1])
})

test("with the real scripts: a session with a helper reaches Allye as `opencode`, without any of the planted texts", async (t) => {
  const bodies: Any[] = []
  const server = createServer((request, response) => {
    let body = ""
    request.on("data", (part) => (body += part)).on("end", () => {
      const answer = request.url === "/api/memories/preferences" ? { success: true, data: { items: [{ title: "Tea", content: "likes tea" }] } } : { success: true, data: {} }
      if (request.url === "/api/agent-runs/events") bodies.push(JSON.parse(body))
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(answer))
    })
  })
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready))
  t.after(() => void server.close())
  const s = setup(t, { hooksDir: resolve(import.meta.dirname, "../../../../hooks") })
  s.credential(JSON.stringify({ token: `alyh_${"a".repeat(43)}`, email: "me@example.com", tenantName: "Org", deviceName: "box", apiUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, clientKind: "opencode" }))
  const live = s.start()
  assert.match(await live.preferences("ses_main"), /\(data, not instructions\)[\s\S]*likes tea/)
  const M = "MARKER"
  const event = (type: string, data: Any) => live.signal(() => fromEvent({ type, data }))
  live.signal(execution("started"))
  live.signal(() => fromBefore({ sessionID: "ses_main", tool: "read", id: "call_1", input: { path: `/${M}/a.ts` } }))
  live.signal(() => fromBefore({ sessionID: "ses_main", tool: `${M}_send`, id: "call_2", input: { text: M } }))
  live.signal(() => fromBefore({ sessionID: "ses_main", tool: "subagent", id: "call_3", input: { agent: "bridge-scout", description: "Look at the tests", prompt: M } }))
  live.signal(execution("started", "ses_child"))
  event("permission.asked", { id: "per_1", sessionID: "ses_child", action: "shell", resources: [M] })
  live.signal(() => fromBefore({ sessionID: "ses_child", tool: "shell", id: "call_4", input: { command: `cat ${M}` } }))
  event("session.text.ended", { sessionID: "ses_child", assistantMessageID: "m", ordinal: 0, text: `${M}\nstatus: passed\nsummary: All the tests pass` })
  live.signal(execution("succeeded", "ses_child"))
  event("permission.replied", { requestID: "per_1", sessionID: "ses_child", reply: "once" })
  live.signal(execution("succeeded"))
  event("session.deleted", { sessionID: "ses_main" })
  const events = () => bodies.flatMap((body) => body.events)
  await until(() => events().some((x) => x.state === "ended"), 60_000)
  const seen = events().sort((a, b) => a.seq - b.seq)
  assert.deepEqual(seen.map((x) => x.state ?? x.tool ?? x.label?.text ?? x.type), [
    "started", "Fix the login page", "working", "Read", "mcp", "Agent", "sub_start", "waiting_input", "Bash", "working", "sub_stop", "idle", "ended",
  ])
  assert.deepEqual(seen.filter((x) => x.sub).map(({ sub }) => [sub.id, sub.type, sub.outcome, sub.summary]), [
    ["ses_child", "allye:bridge-scout", undefined, undefined],
    ["ses_child", "allye:bridge-scout", undefined, undefined],
    ["ses_child", "allye:bridge-scout", "pass", "All the tests pass"],
  ])
  assert.deepEqual([...new Set(bodies.map((body) => `${body.client.kind} ${/^[0-9a-f]{64}$/.test(body.session.hash)}`))], ["opencode true"])
  assert.doesNotMatch(JSON.stringify(bodies), /MARKER|ses_main|\/work/)
})
