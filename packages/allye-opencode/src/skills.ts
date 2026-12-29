/** Reads skills for OpenCode 2, which takes each skill as text and scans no folder for a plugin. */
import { closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { currentUid, isOwn, skillsPaths, type SkillsPathsOptions } from "./skills-paths.ts"

/** `path` is the SKILL.md file, as in OpenCode's own parser: OpenCode looks for the skill's other files beside it. */
export type SkillText = { id: string; name: string; description?: string; autoinvoke?: boolean; path: string; content: string }

const MAX_BYTES = 1024 * 1024
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

/** A `>` or `|` at the end of a line, before a comment. */
const BLOCK = /(?:^|\s)([>|])[+-]?\d?[+-]?(?:\s+#.*)?$/

/** One field of the frontmatter: plain, quoted, or a `>` or `|` block. No YAML library: the package has no dependency. Throws when a quoted text cannot be read. */
function field(frontmatter: string, key: string): string | undefined {
  const lines = frontmatter.split("\n")
  const start = new RegExp(`^(["']?)${key}\\1[ \\t]*:`)
  const at = lines.findIndex((line) => start.test(line))
  if (at < 0) return undefined
  const value = lines[at].replace(start, "").trim()
  const more: string[] = []
  for (const line of lines.slice(at + 1)) {
    if (line.trim() && !/^\s/.test(line)) break
    more.push(line.trim())
  }
  const block = value.match(BLOCK)
  if (block?.index === 0) return more.join(block[1] === "|" ? "\n" : " ").trim() || undefined
  const parts = [value, ...more]
  while (parts.length > 0 && /^(?:#|$)/.test(parts[0])) parts.shift()
  const text = parts.join(" ").trim()
  if (!/^["']/.test(text)) return text.replace(/\s#.*$/, "").trim() || undefined
  const quoted = text.match(/^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*')(?:\s+#.*)?$/)?.[1]
  try {
    if (quoted) return quoted.startsWith("'") ? quoted.slice(1, -1).replaceAll("''", "'") : JSON.parse(quoted)
  } catch {
    // JSON does not know every escape of YAML
  }
  throw new Error(`${key}: the value cannot be read`)
}

/** The lines without the text of `>` and `|` blocks. */
function withoutBlocks(lines: string[]): string[] {
  let block = -1
  return lines.filter((line) => {
    const indent = line.search(/\S/)
    if (block >= 0 && (indent < 0 || indent > block)) return false
    block = BLOCK.test(line) ? indent : -1
    return true
  })
}

/** A yes or no as OpenCode reads it. Throws when the key is there and its value is not one plain word: nobody may guess a limit. */
function flag(text: string, key: string, before: string): boolean | undefined {
  const found = [...text.matchAll(new RegExp(`${before}(["']?)${key}\\1[ \\t]*:([^,}\\n]*)`, "gm"))]
  if (found.length === 0) return undefined
  const word = found[0][2].replace(/\s#.*$/, "").trim().replace(/^(["'])(.*)\1$/, "$2").trim().toLowerCase()
  if (found.length === 1 && ["true", "yes", "on", "1"].includes(word)) return true
  if (found.length === 1 && ["false", "no", "off", "0"].includes(word)) return false
  throw new Error(`${key}: the value cannot be read`)
}

/** May the model start the skill by itself? The two keys of OpenCode 2.6.7 (packages/core/src/config/plugin/skill-file.ts). Throws when one stands where it is not found, such as behind an alias, or may come from a merge (`<<`). */
function autoinvoke(text: string): boolean | undefined {
  // Without the comment lines: they may stand in any column and end no block. YAML also ends a line at a lone \r.
  const lines = text.split(/[\r\n]/).filter((line) => !/^\s*#/.test(line))
  const frontmatter = lines.join("\n")
  const metadata = frontmatter.match(/^(["']?)metadata\1[ \t]*:.*(?:\n(?:[ \t].*)?)*/m)?.[0] ?? ""
  const disabled = flag(frontmatter, "disable-model-invocation", "^")
  const auto = flag(metadata, "opencode/autoinvoke", "(?:^[ \\t]+|[{,][ \\t]*)")
  if (auto === undefined && frontmatter.includes("opencode/autoinvoke")) throw new Error("opencode/autoinvoke: the value cannot be read")
  const keys = withoutBlocks(lines)
  if (keys.some((line) => /^(["']?)<<\1[ \t]*:/.test(line)) || (disabled === undefined && keys.some((line) => line.includes("disable-model-invocation")))) {
    throw new Error("disable-model-invocation: the value cannot be read")
  }
  return auto ?? (disabled ? false : undefined)
}

/** The skill in the `SKILL.md` of a folder. Throws when the text is not a skill. */
export function parseSkill(id: string, folder: string, text: string): SkillText {
  const match = text.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n").match(/^---\n([\s\S]*?)\n---(?:\n([\s\S]*))?$/)
  const name = match && field(match[1], "name")
  if (!match || !name) throw new Error(`${folder}: SKILL.md has no frontmatter with a name`)
  const description = field(match[1], "description")
  const auto = autoinvoke(match[1])
  return { id, name, ...(description ? { description } : {}), ...(auto === undefined ? {} : { autoinvoke: auto }), path: join(folder, "SKILL.md"), content: (match[2] ?? "").trim() }
}

/** The Bridge skill of this package. Without it the plugin is broken, so a failure is not hidden. */
export const bridgeSkill = (skillsDir: string): SkillText =>
  parseSkill("bridge", join(skillsDir, "bridge"), readFileSync(join(skillsDir, "bridge", "SKILL.md"), "utf8"))

function readOwn(file: string, uid: number | null): string {
  // Checked on the open file, so it cannot be exchanged between the check and the read. O_NONBLOCK: a pipe must not hang.
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const stat = fstatSync(fd)
    if (!stat.isFile() || !isOwn(stat, uid) || stat.size > MAX_BYTES) throw new Error(`${file}: not an own regular file of at most 1 MB`)
    return readFileSync(fd, "utf8")
  } finally {
    closeSync(fd)
  }
}

/** The valid skills in the organization's folder. A skill that fails a check is left out and the rest loads. */
export function organizationSkills(options: Omit<SkillsPathsOptions, "lstat"> = {}): SkillText[] {
  const [, dir] = skillsPaths("", options)
  if (!dir) return []
  const uid = options.uid === undefined ? currentUid() : options.uid
  const skills: SkillText[] = []
  let ids: string[] = []
  try {
    ids = readdirSync(dir).sort()
  } catch {
    // the folder cannot be listed: no skill of the organization, the rest of the plugin loads
  }
  for (const id of ids) {
    const folder = join(dir, id)
    try {
      const stat = lstatSync(folder)
      if (!ID.test(id) || !stat.isDirectory() || !isOwn(stat, uid)) continue
      const skill = parseSkill(id, folder, readOwn(join(folder, "SKILL.md"), uid))
      if ([skill.id, skill.name].some((name) => name.toLowerCase() === "bridge")) continue
      skills.push(skill)
    } catch {
      // unreadable, damaged or foreign: this one is left out
    }
  }
  return skills
}
