/**
 * Runs the packaged hook scripts for OpenCode: hooks/live-report.sh for each payload of events.ts, one after another per
 * session, and hooks/session-preferences.sh once per new or compacted session. OpenCode never waits for the reporter and
 * never sees an error of it. The credential file is only looked at from outside (does it exist, is it still the same one);
 * its content is the scripts' business.
 */
import { spawn, type ChildProcess } from "node:child_process"
import { lstatSync } from "node:fs"
import { homedir } from "node:os"
import { isAbsolute, join } from "node:path"
import { setTimeout as pause } from "node:timers/promises"
import { apply, empty, fromEvent, limit, remember, unknownSession, type Live, type Payload, type Signal } from "./events.ts"

type Env = Record<string, string | undefined>
type SessionInfo = Parameters<typeof remember>[1]
export type RunnerOptions = {
  /** The folder of the packaged scripts. */
  hooksDir: string
  /** The folder of this plugin instance. */
  directory: string
  /** OpenCode's `session.get`. */
  session: (id: string) => Promise<SessionInfo & { parentID?: string }>
  env?: Env
  home?: string
  /** Milliseconds; shorter in tests. */
  limits?: Partial<typeof LIMITS>
}
/** What a script printed, and what it said on its error output. */
export type Output = { ok: boolean; text: string; error: string }
export type Runner = ReturnType<typeof runner>

const LIMITS = { report: 20_000, preferences: 5_000, session: 5_000, command: 60_000 }
const MAX_QUEUE = 200
const MAX_OUTPUT = 1_000_000
const KEY = /^[A-Z][A-Z0-9]{1,9}-[0-9]+(\.[0-9]+)?$/

/** Paths go into a command that the agent runs: absolute, and nothing that a shell reads inside quotes. */
export const safePath = (path: string) => isAbsolute(path) && !/['"\\`$\p{Cc}]/u.test(path)

/** The private folder of this tool, never the one that the environment names for Claude Code. Undefined when its path is not safe. */
export function dataFolder(env: Env, home: string): string | undefined {
  const folder = join(env.XDG_DATA_HOME || join(home, ".local", "share"), "allye", "opencode")
  return safePath(folder) ? folder : undefined
}

/** What must outlive a reload of the plugin after a settings change, or sessions would start twice and preferences be read again. */
type Store = { credential?: string; live: Live; queues: Map<string, Payload[]>; preferences: Map<string, { credential?: string; text: Promise<string> }> }
const STORES = Symbol.for("allye-opencode.live.1")
function storeOf(key: string): Store {
  const all = ((globalThis as Record<symbol, unknown>)[STORES] ??= new Map()) as Map<string, Store>
  const store = all.get(key) ?? { live: empty(), queues: new Map(), preferences: new Map() }
  all.set(key, store)
  return store
}

const within = <T>(ms: number, work: Promise<T>) =>
  new Promise<T | undefined>((resolve) => {
    const timer = setTimeout(resolve, ms, undefined)
    work.then(resolve, () => resolve(undefined)).finally(() => clearTimeout(timer))
  })

export function runner(options: RunnerOptions) {
  const env = options.env ?? process.env
  const home = options.home ?? (env.HOME || homedir())
  const limits = { ...LIMITS, ...options.limits }
  const data = dataFolder(env, home)
  const store = storeOf(`${data}\n${options.directory}`)
  const stop = new AbortController()
  const children = new Set<ChildProcess>()
  const busy = new Set<string>()

  /** Tells one credential from the next without opening it. Undefined: not paired. */
  const credential = () => {
    try {
      const file = data && lstatSync(join(data, "hook-credential.json"))
      return file && file.isFile() ? `${file.dev} ${file.ino} ${file.size} ${file.mtimeMs}` : undefined
    } catch {
      return undefined
    }
  }
  /** Paired and on. Without that no reporter starts, and what was known is forgotten: a later pairing or `live on` begins with the start of each session. */
  const reporting = () => {
    const now = credential()
    let on = now !== undefined
    try {
      if (on) on = lstatSync(join(data!, "live", "off"), { throwIfNoEntry: false }) === undefined
    } catch {
      on = false
    }
    if (!on || now !== store.credential) {
      store.live = empty()
      for (const queue of store.queues.values()) queue.length = 0
      store.credential = on ? now : undefined
    }
    return on
  }

  /** The whole group: a script that hangs usually hangs in a program it started. */
  const kill = (child: ChildProcess) => {
    const send = (signal: NodeJS.Signals) => {
      try {
        process.kill(-child.pid!, signal)
      } catch {} // gone already
    }
    if (child.pid === undefined) return
    send("SIGTERM")
    setTimeout(() => child.exitCode === null && child.signalCode === null && send("SIGKILL"), 1000).unref()
  }

  /** `bash <path>`: the executable bit can get lost on the way to npm. The environment is closed: nothing else is inherited. */
  const run = (script: string, args: readonly string[], { input = "", ms, output = false, more = {} }: { input?: string; ms: number; output?: boolean; more?: Env }) =>
    new Promise<Output | undefined>((resolve) => {
      if (!data || stop.signal.aborted) return resolve(undefined)
      const given: Env = { PATH: env.PATH, HOME: home, CLAUDE_PLUGIN_DATA: data, ...more }
      for (const name of ["ALLYE_SPEC", "ALLYE_TASK"]) if (KEY.test(env[name] ?? "")) given[name] = env[name]
      const child = spawn("bash", [join(options.hooksDir, script), ...args], {
        cwd: "/",
        detached: true,
        env: Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined)) as NodeJS.ProcessEnv,
        stdio: ["pipe", output ? "pipe" : "ignore", output ? "pipe" : "ignore"],
      })
      children.add(child)
      const said = { text: "", error: "" }
      child.stdout?.setEncoding("utf8").on("data", (part: string) => void (said.text = (said.text + part).slice(0, MAX_OUTPUT)))
      child.stderr?.setEncoding("utf8").on("data", (part: string) => void (said.error = (said.error + part).slice(0, MAX_OUTPUT)))
      const done = (result?: Output) => {
        clearTimeout(timer)
        children.delete(child)
        resolve(result)
      }
      const timer = setTimeout(() => {
        kill(child)
        done()
      }, ms)
      child.on("error", () => done())
      child.on(output ? "close" : "exit", (code) => done({ ok: code === 0, ...said }))
      child.stdin!.on("error", () => {}) // it ended without reading
      child.stdin!.end(input)
    }).catch(() => undefined)

  const pump = async (id: string) => {
    const queue = store.queues.get(id)
    if (!queue || busy.has(id)) return
    busy.add(id)
    while (!stop.signal.aborted && queue.length > 0) {
      if (!reporting()) break
      const payload = queue.shift()
      if (payload) await run("live-report.sh", [], { input: JSON.stringify(payload), ms: limits.report })
    }
    busy.delete(id)
    if (queue.length === 0) store.queues.delete(id)
  }
  const send = (payload: Payload) => {
    const queue = store.queues.get(payload.session_id) ?? []
    store.queues.set(payload.session_id, queue)
    queue.push(payload)
    limit(queue, MAX_QUEUE)
    void pump(payload.session_id)
  }

  const handle = async (signal: Signal) => {
    if (signal.type !== "created") {
      for (let id = unknownSession(store.live, signal.id); id; id = unknownSession(store.live, signal.id)) {
        const info = await within(limits.session, options.session(id))
        if (info?.id !== id) return // nobody knows whether it is a helper: nothing is said of it
        remember(store.live, info)
      }
    }
    if (stop.signal.aborted || !reporting()) return
    for (const payload of apply(store.live, signal)) send(payload)
  }
  /** One after another, so that a session that must be read first does not let a later signal pass. */
  let last = Promise.resolve()
  const signal = (make: () => Signal | undefined) => {
    try {
      if (stop.signal.aborted || !reporting()) return
      const next = make()
      if (next) last = last.then(() => handle(next)).catch(() => {})
    } catch {} // BR-06: never the caller's problem
  }

  const readPreferences = async (id: string) => {
    const until = Date.now() + limits.preferences
    const info = await options.session(id)
    if (info.parentID) return ""
    const ms = until - Date.now()
    const result = ms > 0 ? await run("session-preferences.sh", [], { ms, output: true }) : undefined
    if (!result?.ok || !result.text) return ""
    const text: unknown = JSON.parse(result.text)?.hookSpecificOutput?.additionalContext
    return typeof text === "string" ? text : ""
  }

  for (const id of store.queues.keys()) void pump(id)
  return {
    data,
    script: join(options.hooksDir, "allye-hooks.sh"),
    paired: () => credential() !== undefined,
    signal,
    /** The user's pinned preferences for a request of this session, or "". Read once, until `compacted`. */
    async preferences(id: string): Promise<string> {
      const now = credential()
      let known = store.preferences.get(id)
      if (!known) {
        known = { credential: now, text: now === undefined ? Promise.resolve("") : within(limits.preferences, readPreferences(id)).then((text) => text ?? "") }
        store.preferences.set(id, known)
      }
      const text = await known.text
      return known.credential !== undefined && known.credential === credential() ? text : ""
    },
    compacted: (id: string) => void store.preferences.delete(id),
    /** hooks/allye-hooks.sh, for the command of the user. Undefined: it did not run, or not to its end. */
    hooks: (args: readonly string[], more: Env = {}) => run("allye-hooks.sh", args, { ms: limits.command, output: true, more }),
    /** Follows OpenCode's events until `dispose`. A stream that ends is opened again. */
    async listen(subscribe: (signal: AbortSignal) => AsyncIterable<{ type: string; data?: unknown }>) {
      while (!stop.signal.aborted) {
        try {
          for await (const event of subscribe(stop.signal)) {
            if (event.type === "session.deleted" || event.type === "session.archived") store.preferences.delete((event.data as { sessionID: string }).sessionID)
            signal(() => fromEvent(event))
          }
        } catch {}
        await pause(1000, undefined, { signal: stop.signal, ref: false }).catch(() => {})
      }
    },
    dispose() {
      stop.abort()
      for (const child of children) kill(child)
    },
  }
}
