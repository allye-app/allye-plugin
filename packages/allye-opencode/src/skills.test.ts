import { test, type TestContext } from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { organizationSkills, parseSkill } from "./skills.ts"

function home(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "allye-skills-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const dir = join(root, "opencode", "allye-skills")
  mkdirSync(dir, { recursive: true, mode: 0o755 })
  const add = (id: string, text = `---\nname: ${id}\ndescription: d\n---\nbody of ${id}\n`) => {
    mkdirSync(join(dir, id), { mode: 0o755 })
    writeFileSync(join(dir, id, "SKILL.md"), text, { mode: 0o644 })
    return join(dir, id)
  }
  const ids = (uid?: number | null) => organizationSkills({ env: { XDG_CONFIG_HOME: root }, ...(uid === undefined ? {} : { uid }) }).map((s) => s.id)
  return { root, dir, add, ids, read: () => organizationSkills({ env: { XDG_CONFIG_HOME: root } }) }
}

test("a valid skill is read with the path of its SKILL.md and its text without the frontmatter", (t) => {
  const h = home(t)
  const folder = h.add("deploy", '---\nname: "Deploy: now"\ndescription: >-\n  Ships it,\n  carefully.\nlicense: x\n---\n\n# Deploy\n\nrun\n')
  assert.deepEqual(h.read(), [{ id: "deploy", name: "Deploy: now", description: "Ships it, carefully.", path: join(folder, "SKILL.md"), content: "# Deploy\n\nrun" }])
})

test("frontmatter: plain, quoted, several lines, Windows line ends; no name or no frontmatter is no skill", () => {
  const description = (value: string) => parseSkill("a", "/a", `---\nname: a\ndescription: ${value}\nother: x\n---\nb`).description
  assert.equal(description("Use for `/a <mode>`: it's fine"), "Use for `/a <mode>`: it's fine")
  assert.equal(description("'it''s'"), "it's")
  assert.equal(description('"say \\"hi\\""'), 'say "hi"')
  assert.equal(description("|\n  one\n  two"), "one\ntwo")
  assert.equal(description("one\n  two"), "one two")
  assert.equal(parseSkill("a", "/a", "---\r\nname: a\r\n---\r\nb\r\n").content, "b")
  for (const text of ["", "# a", "---\nname: a\n", "---\ndescription: a\n---\nb", "---\nname:\n---\nb"]) assert.throws(() => parseSkill("a", "/a", text), /frontmatter/, JSON.stringify(text))
})

test("frontmatter: quoted keys, spaces before the colon and comments are read as YAML does", () => {
  const read = (lines: string) => {
    const { name, description } = parseSkill("a", "/a", `---\n${lines}\n---\nb`)
    return [name, description]
  }
  const cases: Record<string, (string | undefined)[]> = {
    '"name": deploy': ["deploy", undefined],
    "'name' : deploy": ["deploy", undefined],
    "name : deploy": ["deploy", undefined],
    "name: deploy # internal": ["deploy", undefined],
    "name: a#b": ["a#b", undefined],
    'name: d\ndescription: "a" # c': ["d", "a"],
    "name: d\ndescription: 'a # b' # c": ["d", "a # b"],
    'name: d\ndescription: "a\n  # b"': ["d", "a # b"],
    "name: d\ndescription: > # c\n  text # stays": ["d", "text # stays"],
    "name: d\ndescription: |- # c\n  one\n  two": ["d", "one\ntwo"],
    "name: d\ndescription: # c\n  text": ["d", "text"],
    "name: d\ndescription: # c": ["d", undefined],
  }
  for (const [lines, want] of Object.entries(cases)) assert.deepEqual(read(lines), want, lines)
  for (const value of ['"a \\x41"', '"a', '"a" b', "'a' b"]) assert.throws(() => read(`name: d\ndescription: ${value}`), /description: the value cannot be read/, value)
})

test("a SKILL.md that starts with a byte order mark is read", (t) => {
  const h = home(t)
  h.add("deploy", "\uFEFF---\nname: deploy\n---\nb")
  assert.deepEqual(h.read().map(({ name, content }) => [name, content]), [["deploy", "b"]])
})

test("a skill that the model may not start by itself stays so, and one whose setting cannot be read is no skill", (t) => {
  const parse = (lines: string) => parseSkill("a", "/a", `---\nname: a\n${lines}\n---\nb`)
  const off = ["disable-model-invocation: true", "disable-model-invocation: 'Yes' # by hand", '"disable-model-invocation" : on', "metadata:\n  opencode/autoinvoke: false", 'metadata: { "opencode/autoinvoke": "off", x: 1 }', "disable-model-invocation: false\nmetadata:\n  x: 1\n  opencode/autoinvoke: 0"]
  for (const lines of off) assert.equal(parse(lines).autoinvoke, false, lines)
  assert.equal(parse("disable-model-invocation: true\nmetadata:\n  opencode/autoinvoke: true").autoinvoke, true, "OpenCode's own key wins")
  for (const lines of ["license: x", "disable-model-invocation: false", "# disable-model-invocation: true", "description: |\n  disable-model-invocation: true"]) assert.ok(!("autoinvoke" in parse(lines)), lines)
  const h = home(t)
  h.add("good")
  for (const [i, value] of ["maybe", "", "\n  true", "[true]", "&x true", "true\ndisable-model-invocation: false"].entries()) h.add(`bad-${i}`, `---\nname: bad-${i}\ndisable-model-invocation: ${value}\n---\nb`)
  h.add("bad-metadata", "---\nname: bad-metadata\nmetadata:\n  opencode/autoinvoke: maybe\n---\nb")
  assert.deepEqual(h.ids(), ["good"])
})

test("a comment hides no limit, and a limit that stands where it cannot be read makes the skill no skill", (t) => {
  const parse = (lines: string) => parseSkill("a", "/a", `---\nname: a\n${lines}\n---\nb`)
  const off = [
    "metadata:\n  x: 1\n# a comment\n  opencode/autoinvoke: false",
    "metadata:\n# opencode/autoinvoke: true\n\n  # {opencode/autoinvoke: true}\n  opencode/autoinvoke: false",
    "metadata: {\n# a comment\n  x: 1, opencode/autoinvoke: false }",
  ]
  for (const lines of off) assert.equal(parse(lines).autoinvoke, false, lines)
  for (const lines of ["# opencode/autoinvoke: false", "metadata:\n  x: 1\n  # opencode/autoinvoke: false"]) assert.ok(!("autoinvoke" in parse(lines)), lines)
  const unreadable = {
    alias: "base: &base\n  opencode/autoinvoke: false\nmetadata: *base",
    merge: "base: &base { opencode/autoinvoke: false }\nmetadata:\n  <<: *base",
    "flow-map": "metadata: {\nopencode/autoinvoke: false }",
    "flow-set": "metadata: { opencode/autoinvoke }",
    "long-key": "metadata:\n  ? opencode/autoinvoke\n  : false",
    "old-line-end": "# a comment\r  opencode/autoinvoke: false",
    limited: "disable-model-invocation: false\nbase: &base\n  opencode/autoinvoke: false\nmetadata: *base",
  }
  const h = home(t)
  h.add("good")
  for (const [id, lines] of Object.entries(unreadable)) {
    assert.throws(() => parse(lines), /opencode\/autoinvoke: the value cannot be read/, id)
    h.add(id, `---\nname: ${id}\n${lines}\n---\nb`)
  }
  assert.deepEqual(h.ids(), ["good"])
})

test("disable-model-invocation that is not found as a key of its own makes the skill no skill", (t) => {
  const h = home(t)
  h.add("good")
  const unreadable = {
    merge: "<<: {disable-model-invocation: true}",
    "merge-alias": 'base: &base\n  x: 1\n"<<" : *base',
    "long-key": "? disable-model-invocation\n: true",
    nested: "base: &base { disable-model-invocation: true }",
    "after-block": "license: |\n  text\nbase:\n  disable-model-invocation: true",
  }
  for (const [id, lines] of Object.entries(unreadable)) {
    const text = `---\nname: ${id}\n${lines}\n---\nb`
    assert.throws(() => parseSkill(id, "/a", text), /disable-model-invocation: the value cannot be read/, id)
    h.add(id, text)
  }
  assert.deepEqual(h.ids(), ["good"])
  for (const block of ["description: > # c\n  one\n\n  disable-model-invocation: true", "metadata:\n  note: |-\n    <<: x\n    disable-model-invocation: true\n  x: 1"]) {
    assert.ok(!("autoinvoke" in parseSkill("a", "/a", `---\nname: a\n${block}\n---\nb`)), block)
  }
})

test("an organization folder that cannot be listed gives no skill", { skip: process.getuid!() === 0 }, (t) => {
  const h = home(t)
  h.add("good")
  chmodSync(h.dir, 0o300)
  try {
    assert.deepEqual(h.ids(), [])
  } finally {
    chmodSync(h.dir, 0o755) // else it could not be deleted
  }
})

test("a skill that fails a check is left out and the rest loads", (t) => {
  const h = home(t)
  h.add("good")
  h.add("no-frontmatter", "text")
  h.add("bridge")
  h.add("other-name", "---\nname: Bridge\n---\nx")
  h.add(".allye-backup.good.1", "---\nname: old\n---\nx")
  h.add("limit", `---\nname: limit\n---\n${"x".repeat(1024 * 1024 - 25)}`)
  h.add("too-big", `---\nname: too-big\n---\n${"x".repeat(1024 * 1024)}`)
  chmodSync(h.add("open-folder"), 0o775)
  chmodSync(join(h.add("open-file"), "SKILL.md"), 0o666)
  mkdirSync(join(h.dir, "empty"))
  mkdirSync(join(h.dir, "folder-as-file", "SKILL.md"), { recursive: true })
  writeFileSync(join(h.dir, "file"), "x")
  const outside = join(h.root, "outside")
  mkdirSync(outside)
  writeFileSync(join(outside, "SKILL.md"), "---\nname: linked\n---\nx")
  symlinkSync(outside, join(h.dir, "linked"))
  mkdirSync(join(h.dir, "linked-file"))
  symlinkSync(join(outside, "SKILL.md"), join(h.dir, "linked-file", "SKILL.md"))
  mkdirSync(join(h.dir, "pipe"))
  execFileSync("mkfifo", ["-m", "600", join(h.dir, "pipe", "SKILL.md")])
  assert.deepEqual(h.ids(), ["good", "limit"])
})

test("a folder of another user, or a system without user ids, gives no skill", (t) => {
  const h = home(t)
  h.add("good")
  assert.deepEqual(h.ids(process.getuid!()), ["good"])
  assert.deepEqual(h.ids(process.getuid!() + 1), [])
  assert.deepEqual(h.ids(null), [])
  chmodSync(h.dir, 0o777)
  assert.deepEqual(h.ids(), [])
  rmSync(h.dir, { recursive: true })
  assert.deepEqual(h.ids(), [])
})
