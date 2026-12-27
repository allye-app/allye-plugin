#!/usr/bin/env node
// crew-models: one model and effort per Bridge role, from the models the user already has.
// Order per role: the user, then the project file, then the table's recommendation, then the current model.
// It never changes company or route by itself. It reads only the files it is given and opens no connection.
// Exit: 0 answer, 2 wrong usage or a user file that is broken or refused.
import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const USAGE = "usage: crew-models.mjs --harness <id> --current <route/company/model> [--available <file|->] [--project <file|->] [--user <file>] [--set <role>=<model>[:<effort>]]... [--remapped-aliases] [--classic]";
const load = (name) => { try { return JSON.parse(readFileSync(new URL(`../crew/${name}.json`, import.meta.url), "utf8")); } catch { return {}; } };
const TABLE = load("models"), { harnesses: HARNESSES = {}, askRule } = load("harnesses");
const EFFORTS = ["low", "medium", "high", "xhigh", "max"], STRENGTHS = ["fast", "balanced", "strong"];
const ID = /^(?=.{1,200}$)~?[A-Za-z0-9][A-Za-z0-9._:@-]*(\/~?[A-Za-z0-9][A-Za-z0-9._:@-]*)*$/;
const PROJECT_ID = /^~?[A-Za-z0-9][A-Za-z0-9._/:@-]{0,199}$/; // the only project text that is ever printed
const ROLES = Object.keys({ ...TABLE.roles, ...TABLE.classic });
const rowOf = (role) => (Object.hasOwn(TABLE.classic, role) ? TABLE.classic[role] : role);
const isObject = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const onlyKeys = (x, keys) => Object.keys(x).every((k) => keys.includes(k));
const fail = (say) => { throw Object.assign(new Error(), { say }); };

// --- model ids ---------------------------------------------------------------

/** "openrouter/anthropic/claude-opus-5.6:free": route "openrouter", company "anthropic", suffix "free".
 * The company comes from the exact segment before the model, from the model name only when there is none.
 * The route is every segment before the company; a direct id's provider is its route; a bare id has none. */
function parse(id) {
  const segments = id.split("/"), [name, ...rest] = segments.pop().split(":"), segment = segments.pop()?.toLowerCase();
  const companies = Object.entries(TABLE.companies), lower = name.toLowerCase();
  const found = segment === undefined
    ? companies.find(([, c]) => STRENGTHS.some((s) => c[s].some((m) => m.direct === lower || m.openrouter === lower)))
    : companies.find(([, c]) => c.names.includes(segment));
  const route = segment === undefined ? null : segments.length ? segments.join("/").toLowerCase() : segment;
  return { key: id.toLowerCase(), company: found?.[0] ?? null, route, name: lower, suffix: rest.join(":").toLowerCase() };
}
const field = (p) => (p.route === "openrouter" ? "openrouter" : "direct");
/** The table's entry for a model and its highest strength, or null: such a model cannot be ranked. */
function ranked(p) {
  if (!p.company) return null;
  for (const strength of [...STRENGTHS].reverse()) {
    const entry = TABLE.companies[p.company][strength].find((m) => m[field(p)] === p.name);
    if (entry) return { strength, efforts: entry.efforts };
  }
  return null;
}
const weaker = (scale, a, b) => scale.indexOf(a) < scale.indexOf(b);
/** Unknown never equals unknown. */
const same = (a, b) => a.company !== null && a.company === b.company && a.route !== null && a.route === b.route;

// --- what this harness can do with a model -------------------------------------

function context({ harness, current, available, remapped }) {
  const h = HARNESSES[harness], cur = parse(current);
  // Claude Code also names a model by itself, such as an older version that the table does not hold.
  if (h.families && !cur.company && !current.includes("/") && h.families.some((f) => cur.name.startsWith("claude-") && cur.name.split("-").includes(f))) cur.company = "anthropic";
  const listed = new Map((available ?? []).map((s) => s.trim()).filter((s) => ID.test(s)).map((s) => [s.toLowerCase(), s]));
  const family = h.families && cur.company === "anthropic" ? h.families.find((f) => cur.name.split("-").includes(f)) : undefined;
  // A documented family alias stays on the session's route, unless the settings change what it means.
  const aliasOk = !!h.aliases && !remapped && cur.company === "anthropic" && [null, "anthropic"].includes(cur.route) && !cur.suffix;
  const ownRoute = !!h.barePrefix && `${cur.route}/` === h.barePrefix;
  const perCall = h.way === "per-call" && !h.userOnly;
  const prefix = current.slice(0, current.lastIndexOf("/") + 1);
  const currentPass = h.aliases ? family ?? null : perCall ? current : null;
  /** The id of a table name on the current route, with the current suffix. */
  const here = (name) => `${prefix}${name}${cur.suffix ? `:${cur.suffix}` : ""}`;
  /** The alias that means exactly this id, if any. */
  const aliasOf = (p) => (aliasOk && p.company === "anthropic" && !p.suffix && (p.route === null || p.route === cur.route)
    // The alias of the current family runs the current version, so it stands for no other one.
    ? STRENGTHS.filter((s) => TABLE.companies.anthropic[s].some((m) => m[field(cur)] === p.name)).map((s) => h.aliases[s]).find((a) => a !== family || p.name === cur.name) : undefined);
  const why = h.userOnly ? "this harness takes a model only when the user asks"
    : h.way !== "per-call" ? "this harness takes no model per dispatch" : "this harness cannot pass that model here";
  return { h, cur, current, listed, family, aliasOk, ownRoute, perCall, currentPass, here, aliasOf, cannot: why };
}

/** How a model that the user did not name reaches a subagent: the value to pass, or why it cannot. */
function reach(c, id) {
  const p = parse(id);
  if (p.key === c.cur.key) return { model: c.current, pass: c.currentPass };
  const alias = c.aliasOf(p);
  if (alias) return { model: id, pass: alias };
  if (c.perCall && !c.h.aliases) return { model: id, pass: id };
  return { why: c.cannot };
}

/** The table's model of one strength, within the current company and route. */
function recommend(c, strength) {
  const keep = (why, extra) => ({ model: c.current, pass: c.currentPass, from: "current", why: `${why}; keeping the current model`, ...extra });
  if (!c.cur.company) return keep("company or model not in the table");
  const names = TABLE.companies[c.cur.company][strength].map((m) => m[field(c.cur)]).filter(Boolean);
  if (c.aliasOk) {
    const alias = c.h.aliases[strength];
    // The alias of the current family runs the current version.
    return { model: c.family === alias ? c.current : c.here(names[0]), pass: alias, from: "recommended" };
  }
  // In the table's order: the current model is known, another only when listed.
  const id = names.map((n) => c.here(n).toLowerCase()).map((k) => (k === c.cur.key ? c.current : c.h.aliases || c.cur.route === null ? undefined : c.listed.get(k))).find(Boolean);
  if (id === c.current) return { model: id, pass: c.currentPass, from: "recommended" };
  if (c.h.aliases) return keep(c.cur.company === "anthropic" ? "the family aliases are remapped, on another route or not for this model" : "the family aliases cannot name a model of this company");
  if (c.cur.route === null) return keep("the current id names no route");
  if (!id) return keep(c.listed.size ? `no ${strength} model of this company and route is known to be available` : "the list of models is unknown");
  const to = reach(c, id);
  return to.why ? keep(to.why, { suggest: id }) : { ...to, from: "recommended" };
}

// --- choices -------------------------------------------------------------------

/** A project entry, or why it is ignored. A repository file can suggest, never redirect or weaken review. */
function projectChoice(c, role, entry) {
  const e = typeof entry === "string" ? { model: entry } : entry;
  const printable = isObject(e) && typeof e.model === "string" && PROJECT_ID.test(e.model);
  const ignore = (why) => ({ warning: `project choice ${printable ? `${e.model} ` : ""}ignored: ${why}` });
  if (!isObject(e)) return ignore("not a model id or an object");
  if (!onlyKeys(e, ["model", "strength", "effort"])) return ignore("an unknown key");
  if (e.effort !== undefined && !EFFORTS.includes(e.effort)) return ignore("an unknown effort");
  if (e.strength !== undefined && !STRENGTHS.includes(e.strength)) return ignore("an unknown strength");
  if (["xhigh", "max"].includes(e.effort)) return ignore("xhigh or max effort is not accepted from a project file");
  let p, to;
  if (e.model !== undefined) {
    if (!printable) return ignore("not a plain model id");
    p = parse(e.model);
    if (!p.company || !c.cur.company) return ignore("unknown company");
    if (p.route === null) return ignore("it names no route");
    if (!same(p, c.cur)) return ignore("another company or route");
    if (p.suffix !== c.cur.suffix) return ignore("another suffix");
    if (p.key !== c.cur.key && !c.listed.has(p.key) && !c.aliasOf(p)) return ignore("not known to be available");
    to = reach(c, e.model);
    if (to.why && c.h.aliases) return ignore(to.why);
  }
  if (TABLE.protected.includes(role) || TABLE.protected.includes(rowOf(role))) {
    const row = TABLE.roles[rowOf(role)];
    if (p && !ranked(p)) return ignore("the table cannot rank that model for a protected role");
    if ([p && ranked(p).strength, e.strength].some((s) => s && weaker(STRENGTHS, s, row.strength))) return ignore("weaker than recommended for a protected role");
    if (e.effort && weaker(EFFORTS, e.effort, row.effort)) return ignore("less effort than recommended for a protected role");
  }
  return { entry: e, to };
}

/** A model the user named is used as written. */
function userModel(c, model, fileNote) {
  const p = parse(model), isAlias = !!c.h.families?.includes(model);
  const isCurrent = p.key === c.cur.key || (p.route === null && p.name === c.cur.name && p.suffix === c.cur.suffix);
  const warnings = [];
  if (isAlias && !c.aliasOk) warnings.push(`this alias may run another model, company or route here${fileNote}`);
  if (!isAlias && !isCurrent) {
    const listedKey = c.h.barePrefix && p.route === null ? `${c.h.barePrefix}${p.key}` : p.key;
    if (c.listed.size && !c.listed.has(listedKey)) warnings.push("not in the list of available models");
    const sameCompany = p.company !== null && p.company === c.cur.company && (p.route === null || p.route === c.cur.route);
    if (!sameCompany) warnings.push(`another company or route than the current one${fileNote}`);
  }
  // A bare name is safe only for Claude Code's session and for a harness on its own provider's route.
  const unrouted = p.route === null && !c.h.aliases && !c.ownRoute;
  if (unrouted && !isCurrent) warnings.push(`it names no route${fileNote}`);
  let pass;
  if (c.h.barePrefix && !c.ownRoute && p.key.startsWith(c.h.barePrefix)) pass = "ask"; // its bare name would lose the route
  else if (unrouted && isCurrent) pass = c.currentPass;
  else if (c.h.aliases) pass = isAlias ? model : isCurrent ? c.currentPass : c.aliasOf(p) ?? "ask";
  else if (c.h.way === "per-call") pass = model;
  else pass = isCurrent ? null : "ask";
  return { model, pass, from: "user", warnings };
}

/** One role: its output and the causes of its warnings. The coordinator is the main conversation: never dispatched. */
function role(c, name, user, project, fileNote) {
  const row = TABLE.roles[rowOf(name)], fixed = user.model !== undefined || user.strength !== undefined, warnings = [];
  let chosen, projectEffort;
  if (user.model !== undefined) {
    chosen = userModel(c, user.model, user.fromFile ? fileNote : "");
    warnings.push(...chosen.warnings);
  } else {
    let p = {};
    if (!fixed && project !== undefined) {
      p = projectChoice(c, name, project);
      if (p.warning) warnings.push(p.warning);
    }
    const e = p.entry;
    projectEffort = e?.effort;
    if (p.to && !p.to.why) chosen = { ...p.to, from: "project" };
    else {
      // A project model that this harness cannot pass is only a suggestion.
      if (p.to) chosen = { model: c.current, pass: c.currentPass, from: "current", suggest: e.model, why: `${p.to.why}; keeping the current model` };
      else {
        chosen = recommend(c, user.strength ?? e?.strength ?? row.strength);
        if (chosen.from === "recommended") chosen.from = user.strength ? "user" : e?.strength ? "project" : chosen.from;
      }
      if (chosen.why) warnings.push(chosen.why);
    }
  }

  // Effort: what the model offers, then what the harness can set.
  const general = !!c.h.aliases && chosen.pass === null && name !== "coordinator";
  let effort = user.effort ?? projectEffort ?? row.effort;
  if (!general && c.h.effort === "user-only" && user.effort === undefined && effort !== row.effort) {
    warnings.push(`effort ${effort} from the project file is not passed here`);
    effort = row.effort;
  }
  const runs = parse(chosen.model), offered = ranked(runs)?.efforts;
  if (general && user.effort === undefined) { effort = null; warnings.push("a general subagent has no agent file, so the effort is left out"); }
  else if (c.h.effort === "none") { effort = null; warnings.push("this harness sets no effort"); }
  else if (offered && !offered.includes(effort)) { warnings.push(`effort ${effort} is not offered by this model and is left out`); effort = null; }
  const perCallEffort = (value) => {
    if (!value || !(c.h.effort === "per-call" || c.h.effort === "user-only")) return null;
    if ((c.h.effort === "user-only" || c.h.userOnly) && user.effort === undefined) return null;
    return c.h.effortNames ? c.h.effortNames[value] ?? null : value;
  };
  const passEffort = perCallEffort(effort);
  if (effort && !passEffort && c.h.effortNames) warnings.push(`effort ${effort} cannot be passed per call here`);

  // The stronger model, for the condition of "Move up when".
  let up;
  const movable = !["—", "Already at the top"].includes(row.up);
  if (!movable) up = undefined;
  else if (fixed) up = { why: "the user fixed the model" };
  else if (ranked(runs)?.strength === "strong") up = { why: "already at the top" };
  else {
    const strong = recommend(c, "strong");
    if (strong.from !== "recommended") up = { why: strong.why };
    else {
      const its = ranked(parse(strong.model))?.efforts, e = effort && (!its || its.includes(effort)) ? effort : null;
      up = present({ model: strong.model, pass: bare(c, strong.pass), effort: e, passEffort: perCallEffort(e) });
    }
  }
  return [present({
    model: chosen.model, effort, from: chosen.from, warning: warnings.join("; ") || undefined,
    pass: bare(c, chosen.pass), passEffort, agent: c.h.aliases ? (general ? "general" : "crew") : undefined,
    suggest: chosen.suggest, up, upWhen: movable ? row.up : undefined,
  }), warnings];
}

/** Without the empty fields: absent says the same. `effort` always stays. */
const present = (o) => Object.fromEntries(Object.entries(o).filter(([k, v]) => k === "effort" || (v !== null && v !== undefined)));
/** The name the harness expects, where it names its own provider's models without it. */
const bare = (c, id) => (c.ownRoute && id?.startsWith(c.h.barePrefix) ? id.slice(c.h.barePrefix.length) : id);

/** AC-09: the main conversation keeps its model; another recommendation is only mentioned. */
function mainConversation(c, [v, all]) {
  const causes = all.filter((w) => !w.startsWith("effort ")); // the plugin sets no effort there
  const wanted = v.suggest ?? v.model;
  const same = wanted.toLowerCase() === c.current.toLowerCase() || wanted === c.family;
  const out = present({ model: c.current, effort: same ? v.effort : null, from: same ? v.from : "current", warning: causes.join("; ") || undefined, suggest: same ? undefined : wanted });
  const line = same ? undefined : `main conversation: ${c.current}; the Coordinator recommendation is ${wanted}${v.effort ? ` (${v.effort})` : ""}. Nothing is changed.`;
  return [out, causes, line];
}

/** One line per model, with sources, and each cause of a warning once. A classic name shows only when it differs from its row. */
function readyLines(resolved) {
  const mark = ([v, causes]) => JSON.stringify([v.model, v.effort, v.from, v.suggest, causes]);
  const shown = Object.entries(resolved).filter(([name, r]) => !r[2] && (rowOf(name) === name || mark(r) !== mark(resolved[rowOf(name)])));
  const group = (entries, keys) => entries.reduce((map, [name, r]) => {
    for (const key of [keys(r)].flat()) if (key !== undefined) map.set(key, [...(map.get(key) ?? []), name]);
    return map;
  }, new Map());
  const lines = [...group(shown, ([v]) => v.model)].map(([model, names]) => {
    const entries = shown.filter(([n]) => names.includes(n));
    const sources = [...group(entries, ([v]) => v.from)];
    return [
      `${model}: ${entries.map(([n, [v]]) => (v.effort ? `${n} (${v.effort})` : n)).join(", ")}`,
      sources.length === 1 ? sources[0][0] : sources.map(([from, who]) => `${from}: ${who.join(", ")}`).join("; "),
      ...[...group(entries, ([v]) => v.suggest)].map(([s, who]) => `suggested: ${s} (${who.join(", ")})`),
    ].join(" · ");
  });
  const main = Object.values(resolved).map((r) => r[2]).filter(Boolean);
  const causes = [...group(Object.entries(resolved).filter(([n, r]) => r[2] || shown.some(([s]) => s === n)), (r) => r[1])];
  return [...main, ...lines, ...causes.map(([cause, who]) => `warning: ${cause} (${who.join(", ")})`)];
}

// --- input ---------------------------------------------------------------------

function inRepository(path) {
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    if (lstatSync(join(dir, ".git"), { throwIfNoEntry: false })) return true;
    if (dir === dirname(dir)) return false;
  }
}

/** The user file, from outside every repository, by the path as given and by its real path. No file is no choice. */
function readUser(path) {
  const given = resolve(path), unreadable = `cannot read the user file ${given}. Which choices should I use?`;
  let real, text;
  try { real = realpathSync.native(path); } catch (e) { if (e.code === "ENOENT") return {}; fail(unreadable); }
  if (inRepository(given) || inRepository(real))
    fail(`the user file is refused: it is inside a repository, where a change under review could write it: ${given}. Move it outside, or tell me here which model each role uses?`);
  try {
    const fd = openSync(real, constants.O_RDONLY | constants.O_NONBLOCK);
    try { if (fstatSync(fd).isFile()) text = readFileSync(fd, "utf8"); } finally { closeSync(fd); }
  } catch { fail(unreadable); }
  if (text === undefined) fail(unreadable);
  // Names and values of this file are never printed, only which entry is wrong.
  const broken = (what) => fail(`the user file ${given}: ${what}. Fix it, or tell me the choice here?`);
  let data;
  try { data = JSON.parse(text); } catch { broken("is not valid JSON"); }
  if (!isObject(data)) broken("is not an object");
  if (!onlyKeys(data, ["version", "models"])) broken("an unknown key");
  if (data.version !== undefined && data.version !== 1) broken("version must be 1");
  const models = data.models ?? {}, roles = models.roles ?? {};
  if (!isObject(models) || !onlyKeys(models, ["roles"]) || !isObject(roles)) broken("models.roles has another shape");
  return Object.fromEntries(Object.entries(roles).map(([name, entry], i) => {
    if (!ROLES.includes(name)) broken(`entry ${i + 1} of models.roles: an unknown role`);
    const at = `models.roles.${name}`, e = typeof entry === "string" ? { model: entry } : entry;
    if (!isObject(e)) broken(`${at} must be a model id or an object`);
    if (!onlyKeys(e, ["model", "strength", "effort"])) broken(`${at}: an unknown key`);
    if (e.model !== undefined && !(typeof e.model === "string" && ID.test(e.model))) broken(`${at}.model is not a model id`);
    if (e.strength !== undefined && !STRENGTHS.includes(e.strength)) broken(`${at}.strength is not strong, balanced or fast`);
    if (e.effort !== undefined && !EFFORTS.includes(e.effort)) broken(`${at}.effort is not ${EFFORTS.join(", ")}`);
    return [name, { ...e, fromFile: e.model !== undefined }];
  }));
}

/** The project file's roles. Anything odd is ignored with a fixed warning. */
function readProject(text) {
  const warnings = [], none = (why) => ({ roles: {}, warnings: [...warnings, `the project file ${why} and is ignored`] });
  if (text === undefined) return { roles: {}, warnings };
  let data;
  try { data = JSON.parse(text); } catch { return none("is not valid JSON"); }
  if (!isObject(data)) return none("is not an object");
  if (data.version !== 1) return none("does not have version 1");
  if (!onlyKeys(data, ["version", "protectedPaths", "models"])) warnings.push("the project file has an unknown key");
  const models = data.models ?? {}, roles = isObject(models) ? models.roles ?? {} : undefined;
  if (!isObject(roles) || !onlyKeys(models, ["roles"])) return none("has a models part of another shape");
  if (!onlyKeys(roles, ROLES)) warnings.push("the project file names an unknown role");
  return { roles, warnings };
}

/** `said` holds the choices from the conversation, as "<role>=<model>[:<effort>]"; they win over the user file. */
function choicesSaid(said) {
  return Object.fromEntries(said.map((text) => {
    const at = text.indexOf("="), name = text.slice(0, at);
    if (at < 1) fail(USAGE);
    if (!ROLES.includes(name)) fail("--set names an unknown role");
    let model = text.slice(at + 1), effort;
    const colon = model.lastIndexOf(":");
    if (colon >= 0 && EFFORTS.includes(model.slice(colon + 1))) [model, effort] = [model.slice(0, colon), model.slice(colon + 1)];
    if (model ? !ID.test(model) : !effort) fail(`--set ${name}: not a plain model id`);
    return [name, { ...(model && { model, fromFile: false }), ...(effort && { effort }) }];
  }));
}

function main(argv) {
  const opt = {}, set = [];
  let remapped = false, classic = false;
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === "--remapped-aliases") { remapped = true; continue; }
    if (flag === "--classic") { classic = true; continue; }
    const value = argv[++i], key = flag.slice(2);
    if (!/^--(harness|current|available|project|user|set)$/.test(flag) || value === undefined || Object.hasOwn(opt, key)) fail(USAGE);
    if (key === "set") set.push(value); else opt[key] = value;
  }
  if (!opt.harness || !opt.current || (opt.available === "-" && opt.project === "-")) fail(USAGE);
  if (TABLE.plugin !== "allye") fail("the tables beside this script are not Allye's");
  if (!Object.hasOwn(HARNESSES, opt.harness)) fail(`unknown harness; one of ${Object.keys(HARNESSES).join(", ")}`);
  opt.current = opt.current.replace(/\[\d+[km]\]$/i, ""); // a context size marker is not part of the id
  if (!ID.test(opt.current)) fail("--current is not a plain model id");
  const read = (from, what) => {
    if (from === undefined) return undefined;
    try { return readFileSync(from === "-" ? 0 : from, "utf8"); } catch { return fail(`cannot read the ${what}`); }
  };
  const c = context({ harness: opt.harness, current: opt.current, available: read(opt.available, "list of models")?.split("\n"), remapped });
  const file = opt.user === undefined ? {} : readUser(opt.user), said = choicesSaid(set);
  const project = readProject(read(opt.project, "project file"));
  const note = opt.user === undefined ? "" : ` (chosen in ${resolve(opt.user)})`;

  // A classic name without a choice of its own uses the one of its row; the conversation is resolved before the file.
  const pick = (from, name) => (Object.hasOwn(from, name) ? from[name] : Object.hasOwn(from, rowOf(name)) ? from[rowOf(name)] : undefined);
  // The seven rows, and a classic name when asked for or named by a choice.
  const names = ROLES.filter((n) => classic || rowOf(n) === n || Object.hasOwn(file, n) || Object.hasOwn(said, n) || Object.hasOwn(project.roles, n));
  const resolved = Object.fromEntries(names.map((name) => {
    const one = role(c, name, { ...pick(file, name), ...pick(said, name) }, pick(project.roles, name), note);
    return [name, name === "coordinator" ? mainConversation(c, one) : one];
  }));
  const roles = Object.fromEntries(Object.entries(resolved).map(([name, [v]]) => [name, v]));
  const questions = Object.entries(roles).filter(([, v]) => v.pass === "ask")
    .map(([name, v]) => `${name}: this harness cannot pass your choice ${v.model} in a dispatch. Which model should it use, or will you set it in the harness?`);
  const checks = [
    c.h.check,
    "A choice the user says in the conversation goes in as --set <role>=<model>[:<effort>]; --available takes the list of models as a file, one id per line.",
    ...(Object.values(roles).some((v) => v.agent === "general") ? [c.h.generalCheck] : []),
    ...(c.h.aliases ? [] : [askRule]),
    ...(c.h.list && !c.listed.size ? [`List the models with \`${c.h.list}\` and resolve again with --available <file>.`] : []),
  ];
  const change = opt.user === undefined ? [] : [`To change a model, say which role uses which, or write it in ${resolve(opt.user)}.`];
  const result = {
    harness: opt.harness, current: opt.current,
    lines: [...readyLines(resolved), ...project.warnings.map((w) => `warning: ${w}`), ...change],
    roles, ...(questions.length && { questions }), checks, ...(project.warnings.length && { warnings: project.warnings }),
  };
  const block = (key, value) => (key === "roles"
    ? `{\n${Object.entries(value).map(([n, v]) => `  ${JSON.stringify(n)}: ${JSON.stringify(v)}`).join(",\n")}\n }`
    : JSON.stringify(value, null, 1));
  console.log(`{\n${Object.entries(result).map(([k, v]) => ` ${JSON.stringify(k)}: ${block(k, v)}`).join(",\n")}\n}`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); }
  catch (e) { console.error(`crew-models: ${e.say ?? "cannot resolve"}`); process.exitCode = 2; }
}
