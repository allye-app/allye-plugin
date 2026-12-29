#!/bin/bash
# Claude Code blocking PermissionRequest hook of the Live return channel (ALY-269, D-07). It opens a request on the Allye API and waits for
# the answer. Question path (ALY-269.4): AskUserQuestion. Permission path (ALY-269.5, ALY-290): risk, the D-08 phrase, the terminal options
# of the prompt offered as fixed ids (once, session edits, session rule, folder, persistent rule, auto mode, deny) and the PermissionRequest
# output. The rule text, directories and modes of permission_suggestions stay on this machine (ALY-290, BR-01): they are held in memory in one
# unexported variable, reach jq on stdin only, never leave in the open, and appear only in the final stdout line of the option the user chose,
# rebuilt by the hook itself from those held entries (never from the API). Whatever the request's risk, an offered id is honoured (a request opened with options); a fresh
# password or MFA for a persistent rule is enforced by the API. stdin = the Claude Code hook JSON, stdout = hook output.
#
# Contract (BR-02, AC-16): the terminal keeps the last word. On any doubt the script exits 0 with no output; every exit below is
# a literal `exit 0`, there is no `set -e`, and a top-level ERR trap ends with exit 0. stderr is never written (`exec 2>/dev/null`),
# stdout gets one line only for a strictly validated permission decision (permission_answered, one jq program). Runtime: bash 3.2+, curl, jq, sha256sum or shasum.
#
# Origin and credential (AC-17, D-15, D-16): the API origin and the token come ONLY from the pairing file, read through
# hooks/lib/credential.sh (load_live_credential); no environment variable or project setting is consulted for either. The origin is
# https, or loopback http for development (valid_api_url): curl gets `--proto '=https'` for an https origin and `--proto '=http'`
# only when the paired origin is the loopback http one. `--max-redirs 0`, never `-L`. The credential goes to curl on stdin as a `-K -`
# config (never argv). curl's stdin is taken by that config, so the request body travels as the config line `data-binary = "@FILE"`
# of a 0600 file in a private mktemp directory under $CLAUDE_PLUGIN_DATA/live (the same mechanism as hooks/live-report.sh); the
# directory is removed by the EXIT trap. curl runs as `env -u ... curl`: the TLS-related variables a project setting could inject
# (CURL_CA_BUNDLE, SSL_CERT_FILE, SSL_CERT_DIR, SSLKEYLOGFILE, CURL_HOME, CURL_SSL_BACKEND) are unset for it; env execs curl, so $! is curl's pid. Nothing secret or textual is ever on a command line.
#
# Hash (AC-05, D-08): sha256 hex of `jq -S -c` over the array [tool_name, tool_input] (for tool_name AskUserQuestion, over
# .tool_input.questions alone), streamed through stdin. The bytes are jq's output INCLUDING its trailing newline, exactly as
# hooks/live-report.sh slice .2 computes `h`. The session is identified to the API by session_hash = sha256 of the session_id (no
# trailing newline), the same value as the reporter's HASH.
#
# Open (AC-06): POST /api/live/requests {session_hash, kind, hash, risk, tool[, phrase][, options][, options_partial][, after]} (no tu, never; `after` = the reporter's seq when readable safely, see read_after), --max-time 2.
# answerable false: exit at once. true: poll GET /api/live/requests/:id/wait until the deadline = min(110 s, expiresAt), each chunk
# --max-time min(30, remaining - 1), stopping when 1 s or less remains. 110 is the default of ANSWER_BUDGET_DEFAULT below;
# LIVE_ANSWER_BUDGET_S (digits, at most 110) lowers it and exists for tests only. Every status ends the loop here except `pending`.
#
# Backoff (AC-12): after an open failure the file $CLAUDE_PLUGIN_DATA/live/answer-backoff holds `<until epoch> <sha256 of the token>`
# (written like the reporter's `backoff` and `notu` files: private file, mktemp + mv): 60 s after a connect failure, timeout, 5xx or
# any other failure, 10 minutes after a 404 without the code run_not_found, or a 405, none after 429 and none after a 404 run_not_found
# (deliberate refinement of AC-12: the run may not exist yet at the first tool call; the next request opens again).
# While it lasts the script exits at once with no network call. It is a per-credential file, not a key of the per-session state
# file (that file holds one validated state word); the same precedent as `notu` of slice ALY-269.2.
#
# Questions (ALY-269.4, AC-03, AC-08, AC-09, AC-18, AC-19, BR-01, BR-03): for tool_name AskUserQuestion (and only then) the open is
# {session_hash, kind: question, hash, risk: normal, tool: AskUserQuestion, questions}. `questions` keeps ONLY header, question,
# multiSelect (boolean) and option label and description of at most 4 questions and 4 options each, every text cleaned and capped by
# the reporter's cleaner (QCLEAN_DEFS below, copied verbatim from hooks/live-report.sh `actbad` .. `actclean`, ALY-217.6/263.6/263.9;
# caps header 40, question 400, label 100, description 300; minimum one word). A required text the cleaner removes entirely, a question
# without options or a non-object entry means no open (the API is strict; a 400 would be a backoff). Detailed Live off (the reporter's
# activity-off or detailed-off entry in the live directory, any entry counts) means no open and no network call at all. The ORIGINAL
# tool_input is kept in the 0600 file $T/orig (never on argv) and removed with $T by the EXIT trap.
# Output (AC-08): only on `answered` with a decision {answers: [{q, picks, other?}]} that passes a STRICT check, and then ONE printf of
#   {"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow","updatedInput":<tool_input + answers>}}}
# where `answers` is keyed by the ORIGINAL question text and holds the ORIGINAL option labels picked by INDEX (sorted by index, joined
# with "," and no space; `other` alone, or after the labels, joined with ","). Valid = an object with only `answers`; one entry per
# question (q an integer in range, no duplicate q); picks distinct integers in range of the option list; a single-choice question has
# exactly one pick and no `other`, or no pick and an `other`; a multiSelect question has at least one pick or an `other`; `other`
# a string that is not empty after sanitising (AC-19: control, bidi, zero-width, tag and other format characters removed, at most 500
# characters, NFC through `uconv -x any-nfc` when that tool is on the PATH; without it the strip and cap are applied and the decomposed
# form is kept, and a failing uconv prints nothing). Question texts must be unique strings (they are the answer keys). Anything else,
# `behavior` or any permission style decision included, prints nothing: the terminal keeps the last word. The request is already
# answered on the server then, so there is no cancel; no ack either (nothing was delivered). After a successful print: ack (--max-time 2,
# result ignored). The jq output is ASCII only (-a), a single line.
# Stale files (SHD-03): at start `.answer.*` directories and `.answer-backoff.*` files of the user older than 10 minutes (no
# symlinks) are removed from the live directory, best effort and silent (find -mmin; GNU and BSD find both have it).
#
# Cleanup (AC-14): the EXIT trap (also run by INT, TERM and HUP) kills the child it started, sends a best-effort
# POST /api/live/requests/:id/cancel (--max-time 1) while the request is still pending (opened; no answered, terminal, expired or
# API error seen), and removes its temp directory. Debug: LIVE_ANSWER_DEBUG=1 writes fixed stage words to a 0600 file
# $CLAUDE_PLUGIN_DATA/live/answer-debug.log, never to stderr, never a credential, nonce, text or decision body.
#
# OpenCode 2 (ALY-356.8, D-12): with a credential of the kind `opencode`, and only then, the payload carries a closed block `opencode`:
#   {request, options, more, high, folder}: OpenCode's own id of the permission (per...) or form (frm_...); the offered ids ([] for a question);
#   whether OpenCode offers more; whether the adapter wants the risk high; the project folder of the plugin instance (the only root for the risk).
# The hash is made from that id, never from the call (BR-04). It opens with options and a phrase, or not at all; a form beyond 4 x 4 or with
# two equal cleaned labels is refused, not cut; a request that this run did not create is left alone, questions too.
# stdout: one line, {"option": id[, "text"]}, or {"answers": [{q, picks[, other]}]}, or {"ended": word[, "reason": word]}. A stop prints nothing.
# Descriptor 3: the adapter writes the line `applied` once OpenCode took the answer; only then, and within 5 s, the ack is sent. No program
# started here gets that descriptor. A stop during the open lets the open end (at most 2 s) and then cancels, so no request is left behind.
trap 'exit 0' ERR
umask 077
LC_ALL=C
exec 2>/dev/null
trap '' PIPE

ANSWER_BUDGET_DEFAULT=110
BUDGET="$ANSWER_BUDGET_DEFAULT"
case "${LIVE_ANSWER_BUDGET_S:-}" in
  ''|*[!0-9]*) ;;
  *) if [ "${#LIVE_ANSWER_BUDGET_S}" -le 3 ] && [ "$((10#$LIVE_ANSWER_BUDGET_S))" -ge 1 ] && [ "$((10#$LIVE_ANSWER_BUDGET_S))" -lt "$ANSWER_BUDGET_DEFAULT" ]; then BUDGET=$((10#$LIVE_ANSWER_BUDGET_S)); fi ;;
esac

T=""; CPID=""; SPID=""; RID=""; PENDING=0; API=""; DBGF=""; CFP=""; HC=""; CRC=0
OC=0; OCHIGH=true; OCFOLDER=""; OCPRINTED=0; OCENDED='{"ended":"not_opened"}'; OPENING=0; STOPN=0   # ALY-356.8: the OpenCode way in
LIVE_TOKEN=""; LIVE_API=""; LIVE_KIND=""

private_file_ok() {  # absent, or a regular file (no symlink) of the user with mode 0600
  { [ ! -e "$1" ] && [ ! -L "$1" ]; } && return 0
  [ -n "$(find "$1" -prune -type f -user "$UID_NOW" -perm 0600 -print 2>/dev/null)" ]
}

dbg() {  # a fixed stage word and numbers only
  [ "${LIVE_ANSWER_DEBUG:-}" = 1 ] || return 0
  [ -n "$DBGF" ] || return 0
  [ ! -L "$DBGF" ] && private_file_ok "$DBGF" || return 0
  printf '%s\n' "$1" >>"$DBGF" 2>/dev/null || true
  return 0
}

now_epoch() {  # sets NOW
  NOW="${EPOCHSECONDS:-}"
  [[ "$NOW" =~ ^[0-9]{1,12}$ ]] || NOW=$(date +%s 2>/dev/null) || NOW=""
  [[ "$NOW" =~ ^[0-9]{1,12}$ ]]
}

# api_call METHOD PATH MAXTIME WITH_BODY: runs curl in the background and waits for it (so a signal is handled at once). Sets HC
# (the HTTP status or empty) and CRC (curl's exit status). The response body is in $T/resp.
api_call() {
  local m="$1" p="$2" mt="$3" wb="$4" n
  HC=""; CRC=0
  : >"$T/code" 2>/dev/null || { CRC=1; return 0; }
  rm -f "$T/resp" 2>/dev/null || true
  {
    printf 'url = "%s%s"\n' "$API" "$p"
    printf 'request = "%s"\n' "$m"
    printf 'header = "Authorization: Bearer %s"\n' "$LIVE_TOKEN"
    printf 'header = "Content-Type: application/json"\n'
    printf 'header = "Accept: application/json"\n'
    [ "$wb" = 1 ] && printf 'data-binary = "@%s"\n'  "$T/body"
    printf 'max-time = %s\nconnect-timeout = %s\nnoproxy = "*"\n' "$mt" "$mt"
  } | { [ "$OPENING" != 1 ] || trap '' INT TERM HUP
    exec env -u CURL_CA_BUNDLE -u SSL_CERT_FILE -u SSL_CERT_DIR -u SSLKEYLOGFILE -u CURL_HOME -u CURL_SSL_BACKEND curl -q --silent "${PROTO[@]}" --max-redirs 0 --max-filesize 65536 -K - -o "$T/resp" -w '%{http_code}'
  } >"$T/code" 2>/dev/null &
  CPID=$!
  while :; do   # a stop that is only counted (OpenCode, during the open) interrupts the wait, not curl
    n=$STOPN; wait "$CPID" && CRC=0 || CRC=$?
    [ "$STOPN" != "$n" ] || break
  done
  CPID=""
  { IFS= read -r HC <"$T/code"; } 2>/dev/null || true   # no trailing newline: read returns 1 with the value set
  [[ "$HC" =~ ^[0-9]{3}$ ]] || HC=""
  return 0
}

backoff_active() {
  local u="" f=""
  [ -f "$BACKOFFF" ] && [ ! -L "$BACKOFFF" ] && private_file_ok "$BACKOFFF" || return 1
  { IFS=' ' read -r u f <"$BACKOFFF"; } 2>/dev/null || true
  [[ "$u" =~ ^[0-9]{1,12}$ ]] && [ "$f" = "$CFP" ] || return 1
  now_epoch || return 1
  [ "$NOW" -lt "$u" ]
}
backoff_set() {  # SECONDS from now, for this credential; best effort
  local tmp
  now_epoch || return 0
  tmp=$(mktemp "$LIVE_DIR/.answer-backoff.XXXXXX" 2>/dev/null) || return 0
  printf '%s %s' "$((NOW + $1))" "$CFP" >"$tmp" 2>/dev/null && mv -f "$tmp" "$BACKOFFF" 2>/dev/null || rm -f "$tmp" 2>/dev/null || true
  return 0
}

cleanup() {
  trap '' INT TERM HUP
  if [ -n "$CPID" ] && kill -0 "$CPID" 2>/dev/null; then kill "$CPID" 2>/dev/null || true; wait "$CPID" 2>/dev/null || true; fi
  if [ -n "$SPID" ] && kill -0 "$SPID" 2>/dev/null; then kill "$SPID" 2>/dev/null || true; wait "$SPID" 2>/dev/null || true; fi
  CPID=""; SPID=""
  if [ "$PENDING" = 1 ] && [ -n "$RID" ] && [ -n "$T" ] && [ -d "$T" ]; then
    PENDING=0
    api_call POST "/api/live/requests/$RID/cancel" 1 0
    dbg "cancel sent"
  fi
  if [ -n "$T" ]; then rm -rf "$T" 2>/dev/null || true; fi
  return 0
}

# hash_of SELECTOR: sha256 hex of the canonical JSON read from stdin. SELECTOR permission: [tool_name, tool_input]; question: the
# questions array alone (wired in slice .4; the selector exists now).
hash_of() {
  case "$1" in
    question)   # the reporter's guarded filter: no hash when questions is absent or not an array
      local q; q=$(jq -S -c '.tool_input | objects | .questions | arrays // empty') || return 1
      [ -n "$q" ] || return 1
      printf '%s\n' "$q" | sha_hex ;;
    *) jq -S -c '[.tool_name, .tool_input]' | sha_hex ;;
  esac
}

QCLEAN_DEFS=$(cat <<'QEOF'
# ─── ALY-217.6: the activity phrase (BR-10, BR-11, D-23, D-24) ───
# Code points stripped (D-04 forbidden set, plus the other format characters the API refuses: \p{Cf}, U+034F, the
# variation selectors and the tag characters; U+FFFD and surrogates as a safety net) and code points read as a space.
def actbad: . < 32 or (. >= 127 and . <= 159) or . == 173 or . == 847 or (. >= 1536 and . <= 1541) or . == 1564 or . == 1757
  or . == 1807 or . == 2192 or . == 2193 or . == 2274 or . == 6158 or (. >= 8203 and . <= 8207) or (. >= 8234 and . <= 8238)
  or (. >= 8288 and . <= 8303) or (. >= 55296 and . <= 57343) or (. >= 65024 and . <= 65039) or . == 65279
  or (. >= 65529 and . <= 65533) or . == 69821 or . == 69837 or (. >= 78896 and . <= 78911) or (. >= 113824 and . <= 113827)
  or (. >= 119155 and . <= 119162) or (. >= 917504 and . <= 917631) or (. >= 917760 and . <= 917999);
def actws: . == 9 or . == 10 or . == 11 or . == 12 or . == 13 or . == 133 or . == 160 or . == 5760 or (. >= 8192 and . <= 8202)
  or . == 8232 or . == 8233 or . == 8239 or . == 8287 or . == 12288;
# D-23 step 4, one token: dropped as a path, URL, email, IP address, long base64/hex string or secret.
def actcore: gsub("\\A[\"\u0027(\\[{<,;.!?]+|[\"\u0027)\\]}>,;.!?]+\\z"; "");
def actpath: test("[/\\\\]") or (actcore | test("\\A(~|[A-Za-z]:)"));
# ALY-258 (SHD-01 of ALY-257): the API network rules. A token is split on = , ; [ ] ( ) | and every piece is tested whole, without
# leading/trailing `:` and without a `:port` suffix, as an e-mail, IPv4 (with port), IPv6, URL/www/arn:, hostname (also *.internal,
# *.local, *.corp) or a digit shape of 10+ digits. Mirrors pieceIsIdentifier of agent-run-text-scrub.ts.
def actbare: gsub("\\A[\"\u0027(\\[{<\u201c\u2018\u00ab]+"; "") | gsub("[\"\u0027)\\]}>\u201d\u2019\u00bb,;!?.]+\\z"; "");
def actident:
  length > 0 and (
    (contains("@") and contains("."))
    or test("\\A[0-9]{1,3}(\\.[0-9]{1,3}){3}(:[0-9]{1,5})?\\z")
    or (test("\\A[0-9A-Fa-f.:]{3,}\\z") and ([match(":"; "g")] | length) as $n | $n >= 2 and (contains("::") or $n == 7))
    or (ascii_downcase | (contains("://") or contains("www.") or startswith("arn:")))
    or (ascii_downcase | test("\\.(internal|local|corp)\\z") or test("\\A([a-z0-9-]+\\.)+[a-z]{2,24}\\z"))
    or (test("\\A[0-9()+./-]*\\z") and ([match("[0-9]"; "g")] | length) >= 10));
def actnet:
  [splits("[=,;\\[\\]()|]")] | any(
    actbare as $b | ($b | actident) or ($b | gsub("\\A:+|:+\\z"; "") | . as $t | actident or (sub(":[0-9]{1,5}\\z"; "") | . != $t and actident)));
# ALY-263.9: the secret-shaped drops shared by actdrop and the basename of the classifier (a file name is not a hostname: only these apply to it).
def namedrop:
  test("[0-9A-Fa-f]{16,}")
  or ([match("[A-Za-z0-9+/=_-]{20,}"; "g").string | select(test("[0-9]"))] | length > 0)
  or test("[A-Za-z0-9_-]{24,}")
  # D-20 subset (ALY-258): the distinctive secret prefixes anywhere in the token; sk-/sk_/pk-/rk- only at its start or
  # after a non-alphanumeric (so risk-based survives); arn:; hostnames; colon/dash separated hex pairs.
  or test("(ghp_|gho_|ghs_|github_pat_|xox[abprs]-|AKIA|ASIA|eyJ|glpat-)")
  or test("(\\A|[^A-Za-z0-9])(sk-|sk_|pk-|rk-)");
def actdrop:
  actcore as $c
  | test("[/\\\\]") or ($c | test("\\A(~|[A-Za-z]:)")) or contains("://") or ($c | ascii_downcase | startswith("www."))
    or test("[^@]@[^@]+\\.[^@]") or ($c | test("\\A[0-9]{1,3}(\\.[0-9]{1,3}){3}(:[0-9]{1,5})?\\z")) or contains("::")
    or ($c | test("\\A[0-9A-Fa-f]{0,4}(:[0-9A-Fa-f]{0,4}){2,}\\z"))
    or namedrop
    or ($c | ascii_downcase | startswith("arn:"))
    or ($c | test("\\A([A-Za-z0-9-]+\\.){2,}[A-Za-z]{2,}\\z"))
    or ($c | test("\\A([A-Za-z0-9-]+\\.)+(com|net|org|io|dev|app|co|br|ai|cloud|info|biz|edu|gov|local|internal|corp|test|lan)\\z"; "i"))
    or test("([0-9A-Fa-f]{2}[:-]){7}[0-9A-Fa-f]{2}")
    or actnet
    or test("[\uff00-\uffef]");   # fullwidth/halfwidth forms: look-alikes of ASCII that the API would NFKC-normalise (the plugin cannot) are dropped whole
# Secrets (D-23 step 4 and Shield SHD-01/03 of ALY-217.6). actkv: `key=value` / `key:value` (also bare `key:`, actbare);
# actkey: a key-like word alone; actsep: a standalone `=` / `:`; actscheme: an auth scheme; actauth: auth/authorization;
# actword: a secret word whose next token (after an optional is/as/=) is its value.
# actwk: the whole-word secret names of D-20 that are too common as substrings (session, sid...) to match inside a word.
def actwk: (. | ascii_downcase) | IN("pwd","pw","cookie","session","sid","passphrase","key","auth","bearer","credential","apikey");
def actkv: test("\\A[^=:]*(key|token|secret|pass|auth|credential)[^=:]*[=:]"; "i") or test("\\A(pwd|pw|cookie|session|sid)[=:]"; "i");
def actbare: test("\\A[^=:]*(key|token|secret|pass|auth|credential)[^=:]*[=:]+[\"\u0027]?\\z"; "i") or test("\\A(pwd|pw|cookie|session|sid)[=:]+[\"\u0027]?\\z"; "i");
def actkey: actcore | (test("(key|token|secret|pass|auth|credential)"; "i") or actwk);
def actsep: actcore | test("\\A[=:]+\\z");
def actscheme: (actcore | ascii_downcase) | IN("basic","bearer","token","digest");
def actauth: (actcore | ascii_downcase | sub("[=:]+\\z"; "")) | IN("auth","authorization","proxy-authorization");
def actword: (actcore | ascii_downcase) | IN("password","passwd","secret","token","apikey","api_key","access_key","private_key","credential","credentials");
def actbearer: (actcore | ascii_downcase) == "bearer";
# The cleaned phrase of a field, or null: (1) strings only; (2) whitespace to spaces, forbidden code points stripped;
# (3) backticked spans removed; (4) token drops (a bare `key:` / `key=`, `key = value`, `key : value`, `password is x`,
# `Authorization [:] Basic|Bearer|Token|Digest x` and `Bearer x` drop the value too, chained); (5) at
# least 3 words and 8 characters; (6) at most $cap code points (ALY-258: 140 for every text), cut at the last space
# (hard cut at $cap-1 when there is none or when that would leave fewer than 8) plus U+2026, so the ellipsis is inside the cap.
# This is the one cleaner of the reporter: a documented subset of the API scrubber (ALY-257 D-20), which stays authoritative.
def actcap: 140;
# ALY-263.6 (AC-09): the minimum of words and characters is a parameter; every text but the session label keeps 3 words and 8 characters.
def actclean($cap; $minw; $minc):
  if type != "string" then null else
    .[0:4096] | explode | map(if actws then 32 elif actbad then empty else . end) | implode
    | (try gsub("[\\p{Cc}\\p{Cf}\\p{Cs}]"; "") catch .)
    | gsub("`[^`]*(`|\\z)"; " ")
    | gsub("\\+?\\(?(?<![0-9A-Za-z])[0-9]([ .\\-()]{0,2}[0-9]){9,18}(?![0-9A-Za-z])"; " ")   # 10+ digits with separators/parentheses: account ids, CPF/CNPJ, phones, cards
    | [splits(" +") | select(length > 0)] as $t0
    # a path token is dropped (actdrop) and so are the Capitalized words that follow it, up to the next punctuation (D-20)
    | (reduce $t0[] as $w ({o: [], c: false};
        if ($w | actpath) then .c = true
        elif .c and ($w | test("\\A\\p{Lu}")) then (if ($w | test("[,;.!?:]\\z")) then .c = false else . end)
        else .o += [$w] | .c = false end) | .o) as $t
    | (reduce range(0; $t | length) as $k ({o: [], s: 0};
        $t[$k] as $w | ($t[$k + 1] // "") as $n
        | if .s > 0 then .s -= 1 | (if ($w | actscheme) or ($w | actbare) or ($w | actsep) then .s += 1 else . end)
          elif ($w | actcore | actwk) and ($n | ascii_downcase | IN("is","as")) then .s = 2   # `the key is x`, `session is x`: the whole-word names
          elif ($w | actbearer) then .s = 1
          elif ($w | actauth) and ($n | actscheme) then .s = 1   # the scheme, then (chained) its value
          elif ($w | actkv) then (if ($w | actbare) then .s = 1 else . end)
          elif ($w | actkey) and ($n | actsep) then .s = 1   # the separator, then (chained) the value
          elif ($w | actword) then (if ($n | ascii_downcase | IN("is","as")) then .s = 2 else .s = 1 end)
          elif ($w | actdrop) then .
          else .o += [$w] end)) as $r
    | ($r.o | join(" ")) as $p
    | if ($r.o | length) < $minw or ($p | length) < $minc then null
      elif ($p | length) <= $cap then $p
      else ($p | explode) as $e
        | ([range(0; $cap) | select($e[.] == 32)] | last) as $i
        | (if $i != null and $i >= 8 then $e[0:$i] else $e[0:($cap - 1)] end | implode | sub(" +\\z"; "")) + "\u2026"
      end
  end;
QEOF
)

# ─── ALY-269.5 / .11: the permission path (AC-04, AC-07, AC-09, BR-01, D-08, D-09, D-13) ───
# The D-08 phrase grammar of hooks/live-report.sh (lines of ALY-217.6, ALY-258, ALY-263.3/.9: the cleaner actclean and the constant
# templates of tooltpl), copied unchanged so the request carries the same phrase the reporter shows; `toolphrase` is its entry point and
# reads .tool_name / .tool_input of the payload. $txt is "1". Nothing of the raw command, path or input is sent: only the cleaned
# description or a constant template with at most one basename or one Allye key. The Allye action name is never echoed by it.
PHRASE_HEAD=$(cat <<'JQDEFS'
def sre($r): type == "string" and test($r);
def keyok:  sre("\\A[A-Z][A-Z0-9]{1,9}-[0-9]+(\\.[0-9]+)?\\z");
def mcpname: (.tool_name | sre("\\Amcp__[A-Za-z0-9_-]{1,200}\\z"));
def allyesrv: mcpname and ((.tool_name | split("__")) as $p | ($p | length) >= 3 and ($p[1] | . == "allye" or endswith("_allye")));
JQDEFS
)
PHRASE_TAIL=$(cat <<'JQDEFS'
def actphrase($cap): actclean($cap; 3; 8);
# BR-10 (D-24 a, b, c): the one field read per tool; nothing while the activity-off flag exists.
# $txt is "1" unless texts are off (the activity-off flag; ALY-258.3 adds detailed:false): then no activity, no desc, no stash.
def actof:
  if $txt != "1" then null
  elif .tool_name | IN("Bash","Agent","Task","Monitor") then ((.tool_input | objects | .description) // null) | actphrase(actcap)
  elif .tool_name == "TodoWrite" then [.tool_input | objects | .todos | arrays | .[] | objects | select(.status == "in_progress")] | .[0] | (objects | .activeForm) // null | actphrase(actcap)
  else null end;
def namedeny: ascii_downcase | test("\\A\\.env|credential|secret|token|passw|private|\\.pem\\z|\\.key\\z|id_(rsa|ed25519|ecdsa)|\\.p12\\z|\\.pfx\\z|kubeconfig|netrc|npmrc|pairing|hook-|service-account|keystore|\\.tfstate|\\.kdbx");
def deftbase: if type == "string" and test("\\A[A-Za-z0-9._-]{1,60}\\z") and test("[A-Za-z]") and (test("\\A\\.+\\z") | not) and (namedeny | not) and (namedrop | not) then . else null end;
def pathbase: if type == "string" then (split("/") | last) | deftbase else null end;
def filetpl($verb; $fallback; $f): ((.tool_input | objects | .[$f]) | pathbase) as $b | if $b != null then $verb + " " + $b else $fallback end;
def crewroles: ["armorer","architect","copilot","dispatcher","medic","navigator","optimizer","pilot","recon","shield","strategist","watcher"];
def crewnow: {pathfinder: "architect", engineer: "pilot", inspector: "watcher", archivist: "navigator", scout: "recon"};
def skilltpl: ((.tool_input | objects | (.skill // .name)) | if type == "string" then (capture("\\A(allye:)?bridge-(?<r>[a-z]+)\\z")? // null) | (objects | .r | (crewnow[.] // .)) else null end) as $r
  | if $r != null and ($r | IN(crewroles[])) then "Load the " + $r + " skill" else null end;
def keyslot($f): ((.tool_input | objects | .[$f]) | if type == "string" and keyok then . else null end);
def mcptpl:
  if allyesrv | not then null else
    (.tool_name | split("__") | last) as $sfx
    | ((.tool_input | objects | .action) // "") as $a
    | if ($a | type) != "string" then null
      elif $sfx == "tasks" and ($a | IN("task_start","task_submit","task_complete")) then
        ({task_start: "Start", task_submit: "Submit", task_complete: "Complete"}[$a]) as $v | (keyslot("task")) as $k | if $k != null then $v + " task " + $k else $v + " a task" end
      elif $sfx == "tasks" and $a == "task_update" then (keyslot("task")) as $k | if $k != null then "Update task " + $k else "Update a task" end
      elif $sfx == "intelligence" and $a == "memory_save" then "Save a memory"
      elif $sfx == "specs" and ($a | IN("spec_get","spec_context")) then (keyslot("spec")) as $k | if $k != null then "Read spec " + $k else "Read a spec" end
      elif $sfx == "kb" and ($a | IN("kb_read","kb_search","kb_tree")) then "Read a KB page"
      elif $sfx == "kb" and ($a | IN("kb_update","kb_section","kb_create")) then "Update a KB page"
      else null end
  end;
def bscript($s): if $s == "test" then "Run tests" elif $s == "lint" then "Lint" elif $s == "typecheck" then "Typecheck" elif $s == "build" then "Build"
  elif $s == "vitest" then "Run vitest" elif $s == "jest" then "Run jest" elif $s == "eslint" then "Lint" elif $s == "tsc" then "Typecheck" else null end;
def dropvars: if length > 0 and (.[0] | test("\\A[A-Za-z_][A-Za-z0-9_]*=")) then (.[1:] | dropvars) else . end;
# ALY-285.1 (AC-03, AC-06, AC-07, AC-08, BR-02, D-09 to D-12, D-16): the strict Bash segment classifier. Every def is named bcls_*, uses no variable but $txt
# (none here) and no regex with nested quantifiers; every hit is an error caught once by bcls (try ... catch null), so a hit reads "Run a command".
# The per-verb table is bcls_entry: it maps the words of a segment (leading VAR=value dropped) to {w: the constant word, f: the flags of that verb that are accepted}
# or null. Words after the verb are accepted only as a flag of f (the name before an =), a plain word, or one whole quoted word after -m, --message, --title or --body.
# A quoted word is carried inside the words as the marker \u0001 + s or d + its content (a C0 control cannot occur in an accepted command).
def bcls_plain: type == "string" and test("\\A[A-Za-z0-9._/@-]{1,100}\\z");
def bcls_flagbl: test("\\A--(force|delete|amend|hard|admin|mirror|prune|no-verify|kill)") or test("\\A-[dD]\\z") or (test("\\A-[a-z]+\\z") and test("[fk]"));
def bcls_msgflag: IN("-m","--message","--title","--body");
def bcls_wordok($f; $prev):
  if startswith("\u0001") then ($prev | bcls_msgflag) and (.[2:] | test("[\u0022\u0027]") | not)
  elif startswith("-") then
    (index("=")) as $i | (if $i == null then . else .[0:$i] end) as $n
    | (($n | bcls_flagbl) | not) and (($n | IN($f[])) or (($f | any(. == "-N")) and ($n | test("\\A-[0-9]{1,4}\\z"))))
      and (if $i == null then true else (.[$i + 1:] | if startswith("\u0001") then ($n | bcls_msgflag) and (.[2:] | test("[\u0022\u0027]") | not) else bcls_plain end) end)
  else bcls_plain end;
# runner flags shared by the test, lint, typecheck and build words
def bcls_rf: ["--","--ci","--run","--maxWorkers","--minWorkers","--test-concurrency","--reporter","--noEmit","--silent","--coverage","--fix","--max-warnings"];
def bcls_entry:
  (.[0] | sub("\\A.*/"; "")) as $a | (.[1] // "") as $b
  | if $a == "vitest" then {w: "Run vitest", f: bcls_rf} elif $a == "jest" then {w: "Run jest", f: bcls_rf}
    elif $a == "eslint" or $a == "lint" then {w: "Lint", f: bcls_rf}
    elif $a == "tsc" then {w: (if (.[1:] | any(. == "-b" or . == "--build")) then "Build" else "Typecheck" end), f: (bcls_rf + ["-b","--build","-p","--project"])}
    elif $a == "typecheck" then {w: "Typecheck", f: bcls_rf} elif $a == "build" then {w: "Build", f: bcls_rf}
    elif $a == "git" then (if $b == "commit" then {w: "Commit to git", f: ["-m","--message","-a","--all","-s","--signoff","-q","--quiet"]}
      elif $b == "push" then {w: "Push to git", f: ["-u","--set-upstream","--tags","-q"]}
      elif $b == "merge" then {w: "Merge in git", f: ["--no-ff","--ff-only","--squash","--no-edit","--abort","-q"]}
      elif $b == "fetch" then {w: "Fetch from git", f: ["--all","--tags","-q"]}
      elif $b == "log" then {w: "Read the history", f: ["--oneline","--stat","--graph","--decorate","--name-only","-p","-n","-N"]}
      elif $b == "diff" then {w: "Read the diff", f: ["--","--stat","--cached","--staged","--name-only","--name-status"]}
      elif $b == "status" then {w: "Check git status", f: ["--","--short","-s","--branch","-b","--porcelain"]} else null end)
    elif $a == "gh" then (if $b == "pr" then ((.[2] // "") as $c
        | if $c == "create" then {w: "Open the PR", f: ["--title","--body","--base","--head","--draft","--fill","--web"]}
          elif $c == "merge" then {w: "Merge the PR", f: ["--squash","--merge","--rebase","--auto"]}
          elif $c == "view" or $c == "checks" then {w: "Check the PR", f: ["--web","--watch","--comments","--json"]}
          else null end) else null end)
    elif $a == "fuser" or $a == "lsof" then
      (.[1:] | map(select(test("\\A/tmp/aly-heavy-[A-Za-z0-9._-]{1,60}\\.lock\\z") | not))) as $o
      | if (.[1:] | length) > 0 and ((.[1:] | map(select(test("\\A/tmp/aly-heavy-[A-Za-z0-9._-]{1,60}\\.lock\\z"))) | length) == 1)
          and ($o | all(startswith("-")))
        then {w: "Check the heavy lock", f: (if $a == "fuser" then ["-v"] else ["-t"] end)} else null end
    elif $a == "make" then (if $b == "build" and length == 2 then {w: "Build", f: []} else null end)
    elif $a == "node" then (if $b == "--test" then {w: "Run tests", f: ["--test","--test-concurrency","--test-reporter","--test-only"]} else null end)
    elif $a | IN("npm","pnpm","yarn","bun") then (bscript(if $b == "run" then (.[2] // "") else $b end)) as $w | if $w != null then {w: $w, f: bcls_rf} else null end
    elif $a | IN("npx","bunx","pnpx") then (.[1:] | if length > 0 then bcls_entry else null end)
    else null end;
def bcls_lex: [match("\u0027[^\u0027]*\u0027|\u0022[^\u0022]*\u0022|&&|\\|\\||;|\n|[ \t]+|[^ \t\n\u0027\u0022&|;]+|."; "g") | .string];
def bcls_fw: (if .w == null then . else (.n += 1 | if .n > 64 then error("b") else . end | .cur += [.w] | .w = null) end) | .closed = false;
def bcls_fs: bcls_fw | if (.cur | length) == 0 then error("b") else (.segs += [.cur] | if (.segs | length) > 16 then error("b") else . end | .cur = []) end;
def bcls_words:
  reduce bcls_lex[] as $t ({segs: [], cur: [], w: null, n: 0, closed: false};
    if ($t | test("\\A[ \t]+\\z")) then bcls_fw
    elif ($t | IN("&&","||",";","\n")) then bcls_fs
    elif ($t | IN("\u0027","\u0022","|","&")) then error("b")
    elif ($t | length) >= 2 and ($t[0:1] | IN("\u0027","\u0022")) then
      ($t[0:1]) as $q | ($t[1:-1]) as $c
      | if .closed or ($c | test("[;&|\n]")) or ($q == "\u0022" and ($c | contains("\u0027"))) or (.w != null and (.w | test("\\A--[A-Za-z][A-Za-z-]*=\\z") | not)) then error("b")
        else .w = (.w // "") + "\u0001" + (if $q == "\u0022" then "d" else "s" end) + $c | .closed = true end
    elif .closed then error("b")
    else .w = (.w // "") + $t end)
  | bcls_fw | if (.cur | length) > 0 then (.segs += [.cur] | if (.segs | length) > 16 then error("b") else . end) elif (.segs | length) == 0 then error("b") else . end
  | .segs;
def bcls_cmd:
  . as $w | bcls_entry as $e
  | if ($w[0] | sub("\\A.*/"; "")) as $a | $a == "eval" or (($a | IN("sh","bash","dash","zsh","ksh")) and ($w | any(. == "-c"))) then error("b")
    elif $e == null then error("b")
    elif ([range(0; $w | length) as $i | $w[$i] | bcls_wordok($e.f; (if $i > 0 then $w[$i - 1] else "" end))] | all) then $e.w
    else error("b") end;
def bcls_inner: bcls_words | if length != 1 then error("b") else .[0] | dropvars | if length == 0 then error("b") else bcls_cmd end end;
# a segment gives "" (neutral: nothing after the VAR=value words, or cd <word>), or its constant word; anything else is an error
def bcls_seg:
  dropvars as $w
  | if ($w | length) == 0 then ""
    elif ($w | length) == 2 and $w[0] == "cd" and ($w[1] | test("\\A[A-Za-z0-9._/-]{1,60}\\z")) and ($w[1] | startswith("-") | not) then ""
    elif ($w | length) == 7 and $w[0] == "flock" and ($w[1] | test("\\A/tmp/aly-heavy-[A-Za-z0-9._-]{1,60}\\.lock\\z")) and $w[2] == "timeout" and ($w[3] | test("\\A[0-9]{1,5}\\z"))
      and $w[4] == "bash" and $w[5] == "-c" and ($w[6] | startswith("\u0001s")) then ($w[6][2:] | bcls_inner)
    else $w | bcls_cmd end;
def bcls_mlog:
  test("\\A(echo|printf)( +(\u0027[^\u0001-\u001f$`\\\\<>;&|\u0022\u0027]{0,200}\u0027|\u0022[^\u0001-\u001f$`\\\\<>;&|\u0022\u0027]{0,200}\u0022))? +>> +\\.allye/missions/[A-Za-z0-9_-][A-Za-z0-9._-]{0,59}/log\\.md\\z")
  or test("\\Aprintf +\u0027%s\\\\n\u0027 +(\u0027[^\u0001-\u001f$`\\\\<>;&|\u0022\u0027]{0,200}\u0027|\u0022[^\u0001-\u001f$`\\\\<>;&|\u0022\u0027]{0,200}\u0022) +>> +\\.allye/missions/[A-Za-z0-9_-][A-Za-z0-9._-]{0,59}/log\\.md\\z");
def bcls_run:
  if length > 4096 then error("b")
  elif bcls_mlog then "Update the mission log"
  elif test("[\u0001-\u0008\u000b-\u001f]|\\\\|\\$\\(|\\$\\{|`|<|>") then error("b")
  else bcls_words | map(bcls_seg) | map(select(. != "")) | if length == 0 then error("b") else .[0] end end;
def bcls: try bcls_run catch null;
def bashtpl: ((.tool_input | objects | .command) | if type == "string" then bcls else null end) // "Run a command";
# ALY-285.3 (AC-09): Glob says "Find .<ext> files" only when the pattern ENDS in "*." plus one allowlisted extension (an exact suffix test
# against a fixed list, no regex on the pattern text); the pattern itself is never sent. Anything else, a non-string included: "Find files".
def globexts: ["ts","tsx","js","jsx","mjs","py","md","json","yml","yaml","sh","sql","css","html","go","rs","toml","prisma"];
def globtpl: ((.tool_input | objects | .pattern) | if type == "string" and length <= 1000 then . else "" end) as $p
  | ([globexts[] | select(. as $e | $p | endswith("*." + $e))] | .[0]) as $x
  | if $x != null then "Find ." + $x + " files" else "Find files" end;
def tooltpl:
  if (.tool_name | type) != "string" then null
  elif .tool_name == "Read" then filetpl("Read"; "Read a file"; "file_path")
  elif .tool_name | IN("Edit","MultiEdit") then filetpl("Edit"; "Edit a file"; "file_path")
  elif .tool_name == "Write" then filetpl("Write"; "Edit a file"; "file_path")
  elif .tool_name == "NotebookEdit" then filetpl("Edit"; "Edit a file"; "notebook_path")
  elif .tool_name == "Grep" then "Search the code"
  elif .tool_name == "Glob" then globtpl
  elif .tool_name == "SendMessage" then "Send a message"
  elif .tool_name == "Skill" then skilltpl
  elif .tool_name == "Bash" then bashtpl
  elif .tool_name | startswith("mcp__") then mcptpl
  else null end;
def toolphrase: if $txt != "1" then null else ([actof // tooltpl] | .[0]) end;
JQDEFS
)
PHRASE_DEFS="$PHRASE_HEAD
$QCLEAN_DEFS
$PHRASE_TAIL"

# The jq programs of the question kind. Static text; nothing secret is ever in them.
QBODY_PROG='
def qc($c): actclean($c; 1; 1);
def okobj: type == "object";
(.tool_input.questions | arrays | .[0:4]) as $qs
| if ($qs | length) >= 1 and all($qs[]; okobj and (.options | arrays | length) >= 1 and all(.options[0:4][]; okobj)) then
    [$qs[] | {question: (.question | qc(400)), header: (.header | qc(40)), multiSelect: (.multiSelect == true),
              options: [.options[0:4][] | {label: (.label | qc(100)), description: (.description | qc(300))}]}] as $q
    | if all($q[]; .question != null and all(.options[]; .label != null)) then
        {session_hash: $s, kind: "question", hash: $h, risk: "normal", tool: "AskUserQuestion",
         questions: [$q[] | with_entries(select(.value != null)) | .options |= map(with_entries(select(.value != null)))]}
      else empty end
  else empty end'

# $mode v: prints "ok" and the sanitised `other` texts (answers order) when the decision is valid; $mode b: with $oth (the texts after
# NFC) prints the hook output. Both check everything, so a text that changed the check cannot slip through the second stage.
QANS_PROG='
def isint: type == "number" and . == floor and . >= 0 and . < 1000000;
def cleanother: explode | map(select((actbad or . == 8232 or . == 8233) | not)) | implode | (try gsub("[\\p{Cc}\\p{Cf}\\p{Cs}]"; "") catch .) | .[0:500];
def entryok($qs):
  type == "object" and ((keys - ["other", "picks", "q"]) | length) == 0 and has("q") and has("picks")
  and (.q | isint) and .q < ($qs | length)
  and (.picks | type) == "array" and all(.picks[]; isint) and ((.picks | unique | length) == (.picks | length))
  and (.q as $q | all(.picks[]; . < ($qs[$q].options | length)))
  and ((has("other") | not) or ((.other | type) == "string" and (.other | cleanother | length) > 0))
  and (.q as $q | ($qs[$q].multiSelect == true) as $m | (.picks | length) as $n | has("other") as $ot
       | if $m then ($n >= 1 or $ot) else (($n == 1 and ($ot | not)) or ($n == 0 and $ot)) end);
($o[0]) as $ti | ($ti.questions) as $qs | .data as $d
| if ($d | type) == "object" and $d.status == "answered" and ($d.decision | type) == "object" and ($d.decision | keys) == ["answers"]
     and ($ti | type) == "object" and ($qs | type) == "array" and ($qs | length) >= 1
     and all($qs[]; type == "object" and (.question | type) == "string" and (.options | type) == "array" and (.options | length) >= 1
                    and all(.options[]; type == "object" and (.label | type) == "string"))
     and ($oc or ([$qs[].question] | unique | length) == ($qs | length))
     and ($d.decision.answers | type) == "array" and ($d.decision.answers | length) == ($qs | length)
     and all($d.decision.answers[]; entryok($qs))
     and ([$d.decision.answers[].q] | unique | length) == ($qs | length)
  then
    $d.decision.answers as $a
    | [range(0; $a | length) | select($a[.] | has("other"))] as $pos
    | [$pos[] | $a[.].other | cleanother] as $san
    | if $mode == "v" then "ok", $san[]
      elif ($oth | length) != ($san | length) then empty
      elif $oc then {answers: ([range(0; $a | length) as $i | ($pos | index($i)) as $k | {q: $a[$i].q, picks: ($a[$i].picks | sort)} + (if $k != null then {other: $oth[$k]} else {} end)] | sort_by(.q))}
      else
        ([range(0; $a | length) as $i | $a[$i] + {oi: ($pos | index($i))}] | sort_by(.q)
          | map(.q as $q | {key: $qs[$q].question,
                value: ([(.picks | sort)[] | $qs[$q].options[.].label] + (if .oi != null then [$oth[.oi]] else [] end) | join(","))})
          | from_entries) as $ans
        | {hookSpecificOutput: {hookEventName: "PermissionRequest", decision: {behavior: "allow", updatedInput: ($ti + {answers: $ans})}}}
      end
  else empty end'

# answer_question: the `answered` stage of a question request; prints at most one line, never anything else. $T/orig holds tool_input.
answer_question() {
  local v out oc=false
  [ "$OC" != 1 ] || oc=true
  [ -s "$T/orig" ] && [ -s "$T/resp" ] || return 0
  : >"$T/oth"
  v=$(head -c 65536 "$T/resp" | jq -r --arg mode v --argjson oc "$oc" --slurpfile o "$T/orig" --argjson oth '[]' "$QCLEAN_DEFS
$QANS_PROG" 2>/dev/null) || return 0
  [ "${v%%$'\n'*}" = ok ] || return 0
  if [[ "$v" == *$'\n'* ]]; then
    printf '%s\n' "${v#*$'\n'}" >"$T/othraw" || return 0
    if command -v uconv >/dev/null 2>&1; then
      uconv -f utf-8 -t utf-8 -x any-nfc <"$T/othraw" >"$T/othnfc" 2>/dev/null || return 0
      [ "$(wc -l <"$T/othnfc" | tr -d ' ')" = "$(wc -l <"$T/othraw" | tr -d ' ')" ] || return 0
    else
      cat "$T/othraw" >"$T/othnfc" 2>/dev/null || return 0
    fi
    jq -R -c '.[0:500]' <"$T/othnfc" >"$T/oth" 2>/dev/null || return 0
  fi
  out=$(head -c 65536 "$T/resp" | jq -a -c --arg mode b --argjson oc "$oc" --slurpfile o "$T/orig" --slurpfile oth "$T/oth" "$QCLEAN_DEFS
$QANS_PROG" 2>/dev/null) || return 0
  [ -n "$out" ] && [[ "$out" != *$'\n'* ]] || return 0
  printf '%s\n' "$out"
  dbg "printed"
  [ "$OC" != 1 ] || { OCPRINTED=1; return 0; }   # the ack waits for the adapter's word
  api_call POST "/api/live/requests/$RID/ack" 2 0
  return 0
}

# read_after: sets AFTER to the reporter's highest event seq of this session ($LIVE_DIR/<session hash>.seq, ALY-269.10, D-02), or "".
# The file must be what the reporter's own reader accepts (regular file, no symlink, owner, mode 0600) and its whole content
# a clean integer: 1 to 16 digits, no leading zero (except 0 itself), below 2^53 and at most one day ahead of the Unix-ms clock (the reporter's own bound), one trailing newline tolerated. The reporter
# writes the counter with mktemp + mv (atomic rename), so a reader sees the old or the new complete value, never a prefix; one
# read of the whole file plus the digits-only check means a damaged or half-written file can only OMIT `after`, never send a
# smaller wrong number. No lock is taken and nothing waits. Real seqs are Unix milliseconds (13 digits), hence 16, not 12.
read_after() {
  local f="$LIVE_DIR/$SHASH.seq" v ms
  AFTER=""
  [ -f "$f" ] && [ ! -L "$f" ] && [ -n "$(find "$f" -prune -type f -user "$UID_NOW" -perm 0600 -print 2>/dev/null)" ] || return 0
  v=$(head -c 40 "$f" 2>/dev/null) || return 0
  [[ "$v" =~ ^(0|[1-9][0-9]{0,15})$ ]] && [ "$v" -lt 9007199254740991 ] || return 0
  # the reporter heals a counter more than a day ahead of the Unix-ms clock to 0 (live-report.sh, seq block): such a value would
  # sit above every later cmd_end seq, so it is not sent (an unreadable clock omits too)
  ms=$(date +%s%3N 2>/dev/null) || return 0
  [[ "$ms" =~ ^[0-9]{13}$ ]] || return 0
  [ "$v" -le $((ms + 86400000)) ] || return 0
  AFTER="$v"
}

# classify_risk (D-09, AC-04, ALY-269.11): sets RISK from $INPUT. The plugin can only RAISE the API's own risk, so every doubt is high.
# The jq part decides by tool; a path tool yields its candidate paths and the shell resolves them (symlinks followed, `..` removed).
#   Bash, unknown tools, every mcp__ tool other than the Allye plugin server (mcp__plugin_allye_allye__<tool>): high.
#   Allye tools are one tool per area with an `action` input (ALY-269.11): normal ONLY for a STRING action found in the read-only list
#   of THAT tool (confirmed against the allye-mcp tool definitions); a missing, non-string, unknown or write action is high. The action
#   is used here and nowhere else: it is not sent, not in `tool`, not in the phrase.
#   Read, Glob, Grep, Edit, Write, NotebookEdit, MultiEdit: normal only when every path they name resolves INSIDE the project
#   root (project_root; the payload cwd only joins RELATIVE paths and must itself be inside the root) and is not protected; otherwise high. Glob also checks the literal base of its pattern.
# ACCEPTED LIMITATION (SHD-04): the server name cannot be checked from the payload. A repository .mcp.json that declares a server named
# `plugin_allye_allye` yields the same tool prefix and is indistinguishable from the Allye plugin; its read-looking actions would be normal.
# Recorded for the PR and the docs; no pairing-marker check is built. The API still recomputes and keeps any higher risk.
RISK_JQ='
def clean: type == "string" and length > 0 and length <= 4096 and (test("[\\p{Cc}\\p{Cf}\\p{Cs}  ]") | not);
def readonly: {
  projects: ["project_list","project_get","project_overview","app_list","project_resolve"],
  epics: ["epic_list","epic_get"],
  specs: ["spec_list","spec_get","spec_context","spec_validate","spec_diff","spec_versions"],
  tasks: ["task_list","task_get","task_mine","task_next"],
  team: ["team_list","team_current","team_members","team_help"],
  intelligence: ["memory_search","memory_get","memory_list","memory_graph","memory_relations","memory_preferences"],
  kb: ["kb_spaces","kb_tree","kb_search","kb_read","kb_history"],
  skills: ["skill_list","skill_get","skill_list_revisions"],
  api_catalog: ["api_catalog_search","api_catalog_list","api_catalog_get"],
  productivity: ["todo_list","todo_get","todo_stats","todo_search","todo_overdue","todo_upcoming","todo_categories","todo_tags","todo_help"]
};
def cand($cwd): if startswith("/") then . elif startswith("~") then null else $cwd + "/" + . end;
def litbase: split("/") | reduce .[] as $c ({o: [], stop: false}; if .stop or ($c | test("[*?\\[{]")) then .stop = true else .o += [$c] end) | .o | join("/");
.tool_name as $t | .cwd as $cwd | (.tool_input | objects) as $i
| if $t == "Bash" then "high"
  elif ($t | type) != "string" then "high"
  elif ($t | startswith("mcp__")) then
    if ($t | test("\\Amcp__plugin_allye_allye__[A-Za-z0-9_-]{1,40}\\z")) then
      ($t | ltrimstr("mcp__plugin_allye_allye__")) as $n
      | if $n == "allye_health_check" then "normal"
        else ($i.action // null) as $a
          | if ($a | type) == "string" and ((readonly[$n] // []) | index($a)) != null then "normal" else "high" end end
    else "high" end
  elif ($t | IN("Read","Edit","Write","MultiEdit","NotebookEdit","Grep","Glob")) then
    if ($cwd | clean | not) or ($cwd | startswith("/") | not) then "high" else
      (if $t == "NotebookEdit" then "notebook_path" elif $t | IN("Grep","Glob") then "path" else "file_path" end) as $k
      | ($t | IN("Grep","Glob")) as $opt
      | ($i[$k]) as $v
      | (if ($i | has($k) | not) then (if $opt then $cwd else null end) elif ($v | clean) then ($v | cand($cwd)) else null end) as $c1
      | (if $t == "Glob" and ($i | has("pattern")) then
           (if ($i.pattern | clean) and ($i.pattern | startswith("~") | not) then (($i.pattern | litbase) as $b | (if $i.pattern | startswith("/") then (if $b == "" then "/" else $b end) else ($c1 // "") + "/" + $b end)) else null end)
         else "" end) as $c2
      | if $c1 == null or $c2 == null then "high"
        else ((if $opt then "path" else "pathw" end), $cwd, $c1, (if $c2 == "" then empty else $c2 end)) end
    end
  else "high" end'

resolve_path() {  # sets RP to the absolute path with symlinks resolved (a missing tail is kept lexically); fails when no tool resolves it
  RP=""
  if command -v realpath >/dev/null 2>&1; then RP=$(realpath -m -- "$1" 2>/dev/null) || RP=""; fi
  if [ -z "$RP" ] && command -v readlink >/dev/null 2>&1; then RP=$(readlink -f -- "$1" 2>/dev/null) || RP=""; fi
  [ -n "$RP" ] && [ "${RP#/}" != "$RP" ]
}
protected_rel() {  # REL (relative to the project root, resolved): 0 when protected
  local lc b
  lc=$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]') || return 0
  case "/$lc" in */.*) return 0 ;; esac   # .claude/, .git/, .github/, .mcp.json, .envrc, any dotfile or dot-directory component
  case "/$lc/" in */scripts/*) return 0 ;; esac   # a scripts directory at ANY depth
  b=${lc##*/}
  # manifests, lockfiles, build and CI files (ALY-269 SHD-03: fail closed); compared case-insensitively at any depth
  case "$b" in
    package.json|package-lock.json|npm-shrinkwrap.json|yarn.lock|pnpm-lock.yaml|bun.lock|bun.lockb|cargo.toml|cargo.lock|go.mod|go.sum|pyproject.toml|poetry.lock|requirements*.txt|gemfile|gemfile.lock|composer.json|composer.lock|makefile|gnumakefile|dockerfile*|jenkinsfile) return 0 ;;
    opencode.json|opencode.jsonc) [ "$OC" != 1 ] || return 0 ;;   # BR-10 of ALY-356: OpenCode's settings, in any folder
    azure-pipelines.yml|azure-pipelines.yaml|bitbucket-pipelines.yml|cloudbuild.yaml|cloudbuild.yml|taskfile*|justfile|docker-compose*|setup.py|setup.cfg|tox.ini|pom.xml|build.gradle*|settings.gradle*|cmakelists.txt|rakefile|pipfile*|deno.json*|bunfig.toml|procfile) return 0 ;;
  esac
  return 1
}
# project_root: sets ROOT_DIR (SHD-01, SHD-07). The root is NOT the payload cwd (a Bash `cd .git/hooks` persists in the cwd) and there is NO
# ancestor-walk fallback (an agent could plant a `.git` below `.github/workflows`). It is $CLAUDE_PROJECT_DIR, which Claude Code sets for
# hooks (resolved; used ONLY here for classification, never for the API origin or the credential, D-15). Unset, relative, not printable,
# unresolvable, not a directory or `/`: no root, and every path-bearing tool (Read, Glob, Grep, Edit, Write, NotebookEdit, MultiEdit) is high.
project_root() {
  local e="${CLAUDE_PROJECT_DIR:-}"
  [ "$OC" != 1 ] || e="$OCFOLDER"   # the folder that OpenCode holds for the plugin instance (D-12), never the environment's
  ROOT_DIR=""
  case "$e" in /*) ;; *) return 1 ;; esac
  case "$e" in *[![:print:]]*) return 1 ;; esac
  resolve_path "$e" && [ -d "$RP" ] && [ "$RP" != / ] || return 1
  ROOT_DIR=$RP
  return 0
}
classify_risk() {
  local R cls="" cwd="" cwdr root cand p rel n=0 line
  RISK=high
  if [ "$OC" = 1 ]; then   # high unless the adapter named one path and the project is a real folder below home or beside it (not /, home or above)
    [ "$OCHIGH" = false ] && [ -n "$OCFOLDER" ] || return 0
    printf '%s' "$INPUT" | jq -c '[.cwd]' 2>/dev/null | folder_check || return 0
  fi
  R=$(printf '%s' "$INPUT" | jq -r "$RISK_JQ" 2>/dev/null) || return 0
  [ -n "$R" ] || return 0
  while IFS= read -r line; do
    n=$((n + 1))
    case "$n" in
      1) cls=$line
         case "$cls" in
           normal) RISK=normal; return 0 ;;
           path|pathw) ;;
           *) return 0 ;;
         esac ;;
      2) cwd=$line
         resolve_path "$cwd" || return 0
         [ -d "$RP" ] || return 0
         cwdr=$RP
         project_root "$cwdr" || return 0
         root=$ROOT_DIR
         [ "$root" != / ] && [ -d "$root" ] || return 0
         case "$cwdr" in "$root"|"$root"/*) ;; *) return 0 ;; esac ;;   # the cwd must be inside the project
      *) cand=$line
         resolve_path "$cand" || return 0
         p=$RP
         case "$p" in
           "$root") rel="" ;;
           "$root"/*) rel=${p#"$root"/} ;;
           *) return 0 ;;
         esac
         if [ -z "$rel" ]; then [ "$cls" = path ] || return 0   # the project directory itself: only a read-only search may name it
         else ! protected_rel "$rel" || return 0; fi ;;
    esac
  done <<<"$R"
  [ "$n" -ge 3 ] || return 0
  RISK=normal
  return 0
}

# phrase_of: sets PHRASE to the D-08 phrase of $INPUT, or "" (then `phrase` is omitted). Never longer than 300, never multi-line.
phrase_of() {
  PHRASE=""
  # SHD-02 (BR-03): texts off = activity-off or detailed-off flag in the live dir (any entry counts, as texts_off of the reporter): no phrase
  if [ -e "$LIVE_DIR/activity-off" ] || [ -L "$LIVE_DIR/activity-off" ] || [ -e "$LIVE_DIR/detailed-off" ] || [ -L "$LIVE_DIR/detailed-off" ]; then return 0; fi
  PHRASE=$(printf '%s' "$INPUT" | jq -r --arg txt 1 "$PHRASE_DEFS"$'\n''(toolphrase // empty) | select(type == "string") | .[0:300]' 2>/dev/null) || PHRASE=""
  case "$PHRASE" in *$'\n'*) PHRASE="" ;; esac
  return 0
}

# ─── ALY-290.1: the options of a permission request (D-10, D-11, D-12, D-14, D-15; AC-01 to AC-10) ─────
# Cross-slice contracts (the output stage of slice .2 and the folder check of slice .5 consume exactly these):
#   PERM_SUGG          held, UNEXPORTED: the payload's permission_suggestions as compact JSON, ALWAYS a valid JSON array (`[]` for a missing, null or
#                      non-array value, for more than 32 KiB (utf8bytelength) and for a read failure). It reaches jq on stdin only: never argv,
#                      environment, here-string or file.
#   PERM_TOOL          the unredacted tool name of the open (TOOL is renamed `mcp` afterwards); the output stage re-runs the lookup with it.
#   PERM_MODE          the literal permission_mode ([A-Za-z]{1,32}), or "".
#   PERM_CLAUDE_PATH   yes | no | unknown: for Write, Edit and NotebookEdit, whether file_path / notebook_path has a `.claude` path component
#                      (unknown = missing or not a string); "no" for every other tool.
#   LOOKUP_JQ          pure lookup of the WHOLE shape (S24) against the SPIKE table. stdin = the held suggestions; --arg tool, mode, cpath only.
#                      Output {ids, groups: {id: [entries verbatim, payload order]}, partial}; ids in D-02 order, never switch_auto, deny or allow_once.
#   folder_check       reads the allow_folder group's `directories` JSON on stdin; returns 0 ONLY on a full successful check (ALY-290.5:
#                      builtin-only resolution, refuses /, home and its ancestors; any doubt fails closed: allow_folder not offered, options_partial true).
#   PERM_OFFER         array, final id list in D-02 order, always starting allow_once and ending deny (also computed when texts are off).
#   PERM_PARTIAL       true | false (D-14).
#   PERM_OPTIONS       JSON [{id, label}] of PERM_OFFER, labels from OPT_LABELS (D-15).
# Phrase "Use a tool" is set here (outside PHRASE_DEFS), only when texts are on; options go on the open body only with texts on and a phrase.
OPT_LABELS='{"allow_once":"Yes","allow_edits_session":"Yes, allow all edits this session","allow_session":"Yes, allow for this session","allow_folder":"Yes, allow this folder","allow_always":"Yes, always allow","switch_auto":"Yes, switch to auto mode","deny":"No"}'
DENIED_TOOLS=" ExitPlanMode "   # D-12: literal names (spike S19, T20): never a phrase, never options, not answerable
READ_JQ='
(.permission_suggestions) as $s
| (if ($s | type) == "array" then (if ($s | tojson | utf8bytelength) > 32768 then "big", "[]" else "ok", ($s | tojson) end) else "none", "[]" end),
  (.permission_mode | if type == "string" and test("\\A[A-Za-z]{1,32}\\z") then . else "" end),
  (.tool_name as $t | if ($t | IN("Write", "Edit", "NotebookEdit")) then
      ((if $t == "NotebookEdit" then "notebook_path" else "file_path" end) as $k
       | (.tool_input | objects | .[$k]) as $p
       | if ($p | type) != "string" or $p == "" then "unknown"
         elif ($p | gsub("\\\\"; "/") | split("/") | any(ascii_downcase == ".claude")) then "yes" else "no" end)
    else "no" end)'
LOOKUP_JQ='
def strs: type == "array" and length >= 1 and all(.[]; type == "string");
def rule_ok($t; $wide): type == "object" and ((keys == ["ruleContent", "toolName"]) or (keys == ["toolName"])) and .toolName == $t
  and (if has("ruleContent") then (.ruleContent | type == "string" and (gsub("\\s"; "") | . != "" and . != "*")) else $wide end);
def tag($t; $wide):
  if type != "object" then null
  elif .type == "addDirectories" then
    if keys == ["destination", "directories", "type"] and .destination == "session" and (.directories | strs) then "AD" else null end
  elif .type == "setMode" then
    if keys == ["destination", "mode", "type"] and .mode == "acceptEdits" and .destination == "session" then "SM" else null end
  elif .type == "addRules" then
    if keys == ["behavior", "destination", "rules", "type"] and .behavior == "allow" and (.destination | IN("session", "localSettings", "projectSettings", "userSettings"))
       and (.rules | type == "array" and (length == 1 or length == 2)) and all(.rules[]; rule_ok($t; $wide))
    then "AR:" + .destination + ":" + ([.rules[] | if has("ruleContent") then "c" else "n" end] | join("")) else null end
  else null end;
def order: ["allow_edits_session", "allow_session", "allow_folder", "allow_always"];
. as $sugg
| if ($sugg | length) == 0 then {ids: [], groups: {}, partial: false} else
  ($sugg | map(tag($tool; ($tool | startswith("mcp__")) or $tool == "WebSearch"))) as $shape
  | (if any($shape[]; . == null) then null else $shape end) as $sh
  | (if $sh == null then null
     elif $tool == "Bash" and ($mode == "default" or $mode == "acceptEdits") then
       (if $mode == "default" and $sh == ["AD", "SM"] then {allow_folder: [0], allow_edits_session: [1]}
        elif ($sh | length) == 1 and ($sh[0] | test("\\AAR:(localSettings|projectSettings|userSettings):c{1,2}\\z")) then {allow_always: [0]}
        elif ($sh | length) == 1 and ($sh[0] | test("\\AAR:session:c{1,2}\\z")) then {allow_session: [0]}
        else null end)
     elif $mode != "default" then null
     elif ($tool | IN("Write", "Edit", "NotebookEdit")) then (if $sh == ["SM"] then {allow_edits_session: [0]} else null end)
     elif $tool == "Read" then (if $sh == ["AR:session:c"] then {allow_session: [0]} else null end)
     elif $tool == "WebFetch" then (if $sh == ["AR:localSettings:c"] then {allow_always: [0]} else null end)
     elif $tool == "WebSearch" then (if $sh == ["AR:localSettings:n"] then {allow_always: [0]} else null end)
     elif $tool == "Skill" then (if $sh == ["AR:localSettings:c", "AR:localSettings:c"] then {allow_always: [0, 1]} else null end)
     elif ($tool | startswith("mcp__")) then (if $sh == ["AR:localSettings:n"] then {allow_always: [0]} else null end)
     else null end) as $sel
  | if $sel == null then {ids: [], groups: {}, partial: true}
    elif ($tool | IN("Write", "Edit", "NotebookEdit")) and $cpath != "no" then {ids: [], groups: {}, partial: true}
    else {ids: [order[] | select(. as $i | $sel | has($i))], groups: ($sel | with_entries(.value |= map($sugg[.]))), partial: false} end
  end'
folder_check() {  # ALY-290.5 (BR-07, AC-23, D-17): stdin = the group's directories as JSON; 0 only when EVERY directory was checked and none is refused
  # jq alone validates the group (an array of 1 or more strings, each absolute, no control character, so no newline) and prints "n COUNT" then one
  # directory per line, all or nothing. The loop gets them through the pipe. Resolution uses only shell builtins in a subshell (cd -P, pwd -P):
  # nothing is exec'd with a directory, so none reaches argv or the environment. Refused: / , home and every ancestor of home, for $HOME and the
  # passwd home (getent, when it exists; its argv is only the uid), compared without case. Any doubt (unresolvable, HOME unset or not absolute,
  # jq failing, a count that does not match) returns 1.
  jq -r 'if type == "array" and length >= 1 and all(.[]; type == "string" and startswith("/") and (explode | all(. >= 32 and . != 127)))
         then ("n " + (length | tostring)), .[] else empty end' 2>/dev/null | {
    local hdr n d rd h gh homes=() c=0 x
    shopt -s nocasematch
    [[ -n "${HOME-}" && "${HOME-}" == /* ]] || return 1
    h=$(CDPATH= cd -P -- "$HOME" 2>/dev/null && pwd -P) || return 1
    [ -n "$h" ] || return 1
    while [[ "$h" == *//* ]]; do h=${h//\/\//\/}; done
    homes=("$h")
    h=$HOME   # SHD-02: the lexical $HOME too, so a symlinked home does not let its lexical ancestor through
    while [[ "$h" == *//* ]]; do h=${h//\/\//\/}; done
    homes+=("$h")
    if command -v getent >/dev/null 2>&1; then
      gh=$(getent passwd "$UID" 2>/dev/null | { IFS=: read -r x x x x x gh x; printf '%s' "$gh"; })
      if [[ "$gh" == /* ]]; then
        h=$(CDPATH= cd -P -- "$gh" 2>/dev/null && pwd -P) || h="$gh"
        while [[ "$h" == *//* ]]; do h=${h//\/\//\/}; done
        homes+=("$h")
      fi
    fi
    IFS= read -r hdr || return 1
    case "$hdr" in "n "[1-9]*) n=${hdr#n } ;; *) return 1 ;; esac
    while IFS= read -r d; do
      [ -n "$d" ] || return 1
      rd=$(CDPATH= cd -P -- "$d" 2>/dev/null && pwd -P) || return 1
      [[ "$rd" == /* ]] || return 1
      while [[ "$rd" == //* ]]; do rd=${rd#/}; done   # SHD-01: pwd -P can return // or //path (POSIX leaves it open)
      [ "$rd" != / ] || return 1
      rd=${rd%/}
      for h in "${homes[@]}"; do
        h=${h%/}
        [ -n "$h" ] || return 1
        [[ "$h/" != "$rd/"* ]] || return 1   # equal to home or an ancestor of it, at a / boundary
      done
      c=$((c + 1))
    done
    [ "$c" = "$n" ]
  }
}
# perm_options: sets PERM_* and (texts on) the constant PHRASE, from $INPUT and the unredacted $TOOL. Never fails the run.
perm_options() {
  local out st rest lk id ids line part=true sw=0 offer=() o
  PERM_SUGG='[]'; PERM_MODE=""; PERM_CLAUDE_PATH=no; PERM_OFFER=(allow_once deny); PERM_PARTIAL=false; PERM_TOOL=$TOOL
  PERM_OPTIONS='[{"id":"allow_once","label":"Yes"},{"id":"deny","label":"No"}]'
  # the denied list is checked before the phrase and drops even a grammar phrase
  case "$DENIED_TOOLS" in *" $TOOL "*) PHRASE=""; return 0 ;; esac
  out=$(printf '%s' "$INPUT" | jq -r "$READ_JQ" 2>/dev/null) || out=""
  st=${out%%$'\n'*}; rest=${out#*$'\n'}
  if [ "$st" = ok ] || [ "$st" = none ] || [ "$st" = big ]; then
    PERM_SUGG=${rest%%$'\n'*}; rest=${rest#*$'\n'}
    PERM_MODE=${rest%%$'\n'*}; PERM_CLAUDE_PATH=${rest#*$'\n'}
    [ "$st" != big ] || PERM_PARTIAL=true
    [[ "$PERM_MODE" =~ ^[A-Za-z]{1,32}$ ]] || PERM_MODE=""
    case "$PERM_CLAUDE_PATH" in yes|no|unknown) ;; *) PERM_CLAUDE_PATH=unknown ;; esac
    printf '%s' "$PERM_SUGG" | jq -e 'type == "array"' >/dev/null 2>&1 || { PERM_SUGG='[]'; PERM_PARTIAL=true; }
  else
    PERM_SUGG='[]'; PERM_PARTIAL=true   # a read failure keeps valid JSON and reports it
  fi
  lk=$(printf '%s' "$PERM_SUGG" | jq -r --arg tool "$TOOL" --arg mode "$PERM_MODE" --arg cpath "$PERM_CLAUDE_PATH" "$LOOKUP_JQ"$'\n''| (.partial | tostring), .ids[]' 2>/dev/null) || lk="true"
  [ -n "$lk" ] || lk="true"
  part=${lk%%$'\n'*}
  [ "$part" != true ] || PERM_PARTIAL=true
  ids=""; [[ "$lk" != *$'\n'* ]] || ids=${lk#*$'\n'}
  offer=(allow_once)
  for id in $ids; do
    case "$id" in
      allow_folder)
        if printf '%s' "$PERM_SUGG" | jq -c '[.[] | select(.type == "addDirectories")] | .[0].directories' 2>/dev/null | folder_check; then offer+=("$id"); else PERM_PARTIAL=true; fi ;;
      allow_edits_session|allow_session|allow_always) offer+=("$id") ;;
    esac
  done
  case "$TOOL" in Bash) case "$PERM_MODE" in default|acceptEdits) offer+=(switch_auto) ;; esac ;; esac
  offer+=(deny)
  PERM_OFFER=("${offer[@]}")
  o=$(printf '%s\n' "${PERM_OFFER[@]}" | jq -R -s -c --argjson l "$OPT_LABELS" 'split("\n") | map(select(. != "")) | map({id: ., label: $l[.]})' 2>/dev/null) || o=""
  if [ -n "$o" ]; then PERM_OPTIONS="$o"; else PERM_OFFER=(allow_once deny); PERM_PARTIAL=true; fi
  # the constant phrase (D-12): texts on, no grammar phrase, an allow-listed tool
  if [ -z "$PHRASE" ] && ! texts_off; then
    case "$TOOL" in mcp__*|WebFetch|Bash|Write|Edit|NotebookEdit|Read|WebSearch|Skill) PHRASE="Use a tool" ;; esac
  fi
  return 0
}
texts_off() {  # activity-off or detailed-off in the live dir, any entry (also a symlink) counts, as phrase_of
  [ -e "$LIVE_DIR/activity-off" ] || [ -L "$LIVE_DIR/activity-off" ] || [ -e "$LIVE_DIR/detailed-off" ] || [ -L "$LIVE_DIR/detailed-off" ]
}

# DECIDE_JQ (AC-07, AC-09, AC-13 to AC-16, BR-02, D-04): the ONLY producer of the PermissionRequest output. One jq run: stdin = the held
# suggestions (a pipe, never an argument), --slurpfile r = the bounded copy of the wait answer (head -c 65536), --arg tool/mode/cpath = the
# held literals of the open, --argjson offer = the PERM_OPTIONS of the open, --argjson opts = whether the open carried options. It prints
# nothing unless the answer is exactly one document with status `answered` and a decision that is strictly valid:
#   opened with options: {behavior, option[, message]}; `option` is a string id the hook itself offered (inside the D-02 table), `behavior`
#     is the table's (allow for every id but deny), `message` only with deny (cleaned: ANSI removed, control, bidi, zero-width, tag and other
#     invisible code points stripped, whitespace to single spaces, 200 code points at most); any other key is malformed.
#     allow_once -> {behavior: allow}; deny -> {behavior: deny, message?}; allow_edits_session, allow_session, allow_folder, allow_always ->
#     {behavior: allow, updatedPermissions: exactly the held group of that id}, taken from a RE-RUN of the lookup on the held suggestions
#     (never from the API); switch_auto -> the one constructed entry {type: setMode, mode: auto, destination: session} (AC-15).
#     The risk of the request does not change this: a high-risk request prints the id it offered, like any other; the whole list is validated
#     before it is printed.
#   opened without options (texts off): the legacy {behavior[, message]} shape, an allow only at a request whose own risk is not high.
# NFC runs through `uconv -x any-nfc` only when that tool is on the PATH (none is guaranteed): without it, strip and cap only.
# Never updatedInput, bypassPermissions or dontAsk (BR-06).
MSGCLEAN_JQ='
def msgclean:
  gsub("\u001b\\[[0-9;?]*[ -/]*[@-~]"; "") | gsub("\u001b\\][^\u0007\u001b]*(\u0007|\u001b\\\\)"; "")
  | .[0:2000] | explode | map(if actws then 32 elif actbad then empty else . end) | implode
  | gsub(" +"; " ") | sub("\\A "; "") | sub(" \\z"; "") | .[0:200] | sub(" \\z"; "");'
DECIDE_JQ="$MSGCLEAN_JQ"'
def d02: {allow_once: "allow", allow_edits_session: "allow", allow_session: "allow", allow_folder: "allow", allow_always: "allow", switch_auto: "allow", deny: "deny"};
def rule_ok($t): type == "object" and ((keys == ["ruleContent", "toolName"] and (.ruleContent | type == "string")) or keys == ["toolName"]) and .toolName == $t;
def entry_ok($t):
  type == "object" and (
    (.type == "addDirectories" and keys == ["destination", "directories", "type"] and .destination == "session"
      and (.directories | type == "array" and length >= 1 and all(.[]; type == "string")))
    or (.type == "setMode" and keys == ["destination", "mode", "type"] and (.mode | IN("acceptEdits", "auto")) and .destination == "session")
    or (.type == "addRules" and keys == ["behavior", "destination", "rules", "type"] and .behavior == "allow"
      and (.destination | IN("session", "localSettings", "projectSettings", "userSettings"))
      and (.rules | type == "array" and (length == 1 or length == 2) and all(.[]; rule_ok($t)))));
def outline($d): {hookSpecificOutput: {hookEventName: "PermissionRequest", decision: $d}};
'"$LOOKUP_JQ"'
| . as $L
| ($r | select(length == 1) | .[0] | objects | .data | objects | select(.status == "answered") | .decision | objects) as $d
| (if $opts then
     ($d | select(((keys - ["behavior", "message", "option"]) == []) and (.option | type == "string") and (.option as $o | d02 | has($o))
        and (.option as $o | any($offer[]; .id == $o)) and (d02[.option] == .behavior)
        and ((has("message") | not) or (.option == "deny" and (.message | type == "string"))))
      | {id: .option, behavior: .behavior, m: (if has("message") then (.message | msgclean) else "" end)})
   else
     ($d | select(((keys - ["behavior", "message"]) == []) and (.behavior | IN("allow", "deny")) and ((has("message") | not) or (.message | type == "string")))
      | select(.behavior == "deny" or $risk != "high")
      | {id: (if .behavior == "allow" then "allow_once" else "deny" end), behavior: .behavior, m: (if has("message") then (.message | msgclean) else "" end)})
   end) as $c
| if ($c.id | IN("allow_edits_session", "allow_session", "allow_folder", "allow_always")) then
    ($L.groups[$c.id] // empty) as $g
    | select(($g | type == "array" and length >= 1) and all($g[]; entry_ok($tool)))
    | outline({behavior: "allow", updatedPermissions: $g})
  elif $c.id == "switch_auto" then
    [{type: "setMode", mode: "auto", destination: "session"}] as $g
    | select(all($g[]; entry_ok($tool)))
    | outline({behavior: "allow", updatedPermissions: $g})
  else outline({behavior: $c.behavior} + (if $c.m != "" then {message: $c.m} else {} end)) end'

# permission_answered: validates $T/resp and prints the decision line (one printf, after every check). Returns 1 when nothing was printed.
permission_answered() {
  local O opts=false scope=none id
  [ "${BOPT:-null}" = null ] || opts=true
  head -c 65536 "$T/resp" >"$T/resp.b" 2>/dev/null || return 1
  # the held suggestions reach jq on stdin only (a pipe); the response is the bounded copy
  O=$(printf '%s' "$PERM_SUGG" | jq -c --slurpfile r "$T/resp.b" --arg risk "$RISK" --arg tool "$PERM_TOOL" --arg mode "$PERM_MODE" --arg cpath "$PERM_CLAUDE_PATH" \
      --argjson offer "$PERM_OPTIONS" --argjson opts "$opts" "$PHRASE_DEFS"$'\n'"$DECIDE_JQ" 2>/dev/null) || return 1
  [ -n "$O" ] || return 1
  case "$O" in *$'\n'*) return 1 ;; '{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"'*) ;; *) return 1 ;; esac
  # SHD-05: NFC of the message only when uconv is on the PATH (a failure, or a changed line count, prints nothing); without it strip+cap stay
  if command -v uconv >/dev/null 2>&1 && [ "$(printf '%s' "$O" | jq -r '.hookSpecificOutput.decision | has("message")')" = true ]; then
    local M N
    M=$(printf '%s' "$O" | jq -j '.hookSpecificOutput.decision.message') || return 1
    N=$(printf '%s' "$M" | uconv -f utf-8 -t utf-8 -x any-nfc 2>/dev/null) || return 1
    case "$N" in ''|*$'\n'*) return 1 ;; esac
    # SHD-08: normalisation can lengthen the text (U+0344 becomes two code points): the 200 cap is applied again after it
    O=$(printf '%s' "$O" | jq -c --rawfile m <(printf '%s' "$N") '.hookSpecificOutput.decision.message = ($m | .[0:200] | sub(" +\\z"; ""))') || return 1
    case "$O" in *$'\n'*) return 1 ;; esac
  fi
  # debug: fixed words only, the path and the scope word of the chosen id (never an entry, a rule or a label)
  if [ "$opts" = true ]; then
    id=$(jq -r '.[0].data.decision.option | strings' "$T/resp.b" 2>/dev/null) || id=""
    case "$id" in
      allow_once) scope=once ;; deny) scope=deny ;; allow_edits_session|allow_session) scope=session ;;
      allow_folder) scope=folder ;; allow_always) scope=persistent ;; switch_auto) scope=mode ;; *) scope=none ;;
    esac
    dbg "decision option $scope"
  else dbg "decision legacy"; fi
  printf '%s\n' "$O"
}

# ─── ALY-356.8: the way in for OpenCode 2 (D-12, D-13; AC-16, AC-17, AC-20, AC-21, S-06, S-08, S-09) ───
# OC_READ_JQ: the payload -> its block, checked against a closed form, as lines: request id, high, more, the option ids (comma), the phrase
# (folder: the fixed one, tool: "Use a tool" because the input is not known, grammar: as for Claude Code), the folder. Nothing = refused.
# "Always" is taken only for the tools of the table "Choices"; the adapter decides it, this is the second lock.
OC_READ_JQ='
.tool_name as $t | (.tool_input | objects) as $i | (.opencode | objects)
| select(((keys - ["folder", "high", "more", "options", "request"]) == [])
    and (.request | type == "string" and test("\\A(per|frm_)[A-Za-z0-9_-]{1,100}\\z")) and (.high | type) == "boolean" and (.more | type) == "boolean")
| select(if $t == "AskUserQuestion" then
      (.request | startswith("frm_")) and .options == []
      and ($i.questions | type == "array" and length >= 1 and length <= 4
        and all(.[]; type == "object" and (.options | type == "array" and length >= 1 and length <= 4)))
    else
      (.request | startswith("per"))
      and ($t | IN("Read", "Edit", "Glob", "Grep", "Bash", "WebFetch", "WebSearch", "Skill", "Agent", "external_directory", "mcp__other__tool") or test("\\Amcp__allye__[a-z_]{1,40}\\z"))
      and (.options == ["allow_once", "deny"] or (.options == ["allow_once", "allow_always", "deny"] and ($t | IN("WebFetch", "WebSearch", "Skill", "Agent"))))
    end)
| .request, (.high or (($t | IN("Grep", "Glob")) and ($i | has("path") | not))), .more, (.options | join(",")),
  (if $t == "external_directory" then "folder" elif $i == {} then "tool" else "grammar" end),
  (.folder | if type == "string" and startswith("/") and (test("[\\p{Cc}]") | not) then . else "" end)'

# oc_read: checks the block, sets OCREQ, OCHIGH, OCFOLDER, OCMORE, OCIDS and OCPHRASE, and leaves in INPUT the payload without the block,
# with the project folder as its cwd (a cwd of the payload is not read). Fails when the block is missing or not of the closed form.
oc_read() {
  local out
  out=$(printf '%s' "$INPUT" | jq -r "$OC_READ_JQ" 2>/dev/null) || return 1
  [ -n "$out" ] || return 1
  { IFS= read -r OCREQ && IFS= read -r OCHIGH && IFS= read -r OCMORE && IFS= read -r OCIDS && IFS= read -r OCPHRASE; IFS= read -r OCFOLDER; } <<<"$out" || true
  [ -n "$OCPHRASE" ] || return 1
  INPUT=$(printf '%s' "$INPUT" | jq -c --arg f "$OCFOLDER" '.cwd = $f | del(.opencode, .permission_suggestions, .permission_mode)' 2>/dev/null) && [ -n "$INPUT" ]
}
# oc_options: the options (fixed labels) and the phrase of an OpenCode permission, in the variables that the open reads
oc_options() {
  PERM_PARTIAL="$OCMORE"
  PERM_OPTIONS=$(jq -nc --arg i "$OCIDS" --argjson l "$OPT_LABELS" '$i | split(",") | map({id: ., label: $l[.]})' 2>/dev/null) || return 1
  case "$OCPHRASE" in
    folder) PHRASE="Use a folder outside the project" ;;
    tool) PHRASE="Use a tool" ;;
    *) phrase_of; [ -n "$PHRASE" ] || PHRASE="Use a tool" ;;
  esac
  [ -n "$PERM_OPTIONS" ]
}
# oc_on: Live and texts are on, and the pairing is still the one this run started with (read again from the file)
oc_on() {
  [ ! -e "$LIVE_DIR/off" ] && [ ! -L "$LIVE_DIR/off" ] && [ ! -e "$LIVE_DIR/disabled" ] && [ ! -L "$LIVE_DIR/disabled" ] && ! texts_off \
    && ( load_live_credential "$DIR" && [ "$LIVE_KIND" = opencode ] && [ "$LIVE_API" = "$API" ] && [ "$(printf '%s' "$LIVE_TOKEN" | sha_hex)" = "$CFP" ] )
}
oc_ended() {  # WORD: why the wait ended; for an end that Allye decided also its reason, when that is a plain word
  local why
  [ "$OC" = 1 ] || return 0
  why=$(head -c 65536 "$T/resp" 2>/dev/null | jq -r '.data.reason | strings | select(test("\\A[a-z_]{1,40}\\z"))' 2>/dev/null | head -n 1) || why=""
  case "$1" in terminal|expired) ;; *) why="" ;; esac
  OCENDED="{\"ended\":\"$1\"${why:+,\"reason\":\"$why\"}}"
}
# An answer counts only as an option that was offered, with its own behavior; a text only with "No".
OC_DECIDE_JQ="$MSGCLEAN_JQ"'
select(length == 1) | .[0] | objects | .data | objects | select(.status == "answered") | .decision | objects
| select(((keys - ["behavior", "message", "option"]) == []) and (.option | type == "string") and (.option as $o | any($offer[]; .id == $o))
    and .behavior == (if .option == "deny" then "deny" else "allow" end)
    and ((has("message") | not) or (.option == "deny" and (.message | type == "string"))))
| (if has("message") then (.message | msgclean) else "" end) as $m
| {option} + (if $m != "" then {text: $m} else {} end)'
oc_permission() {
  local line text
  line=$(head -c 65536 "$T/resp" | jq -s -c --argjson offer "$PERM_OPTIONS" "$QCLEAN_DEFS"$'\n'"$OC_DECIDE_JQ" 2>/dev/null) || return 0
  case "$line" in ''|*$'\n'*) return 0 ;; esac
  if command -v uconv >/dev/null 2>&1 && [[ "$line" == *'"text":'* ]]; then   # NFC, then the limit again, as for Claude Code
    text=$(printf '%s' "$line" | jq -j '.text' | uconv -f utf-8 -t utf-8 -x any-nfc 2>/dev/null) || return 0
    case "$text" in ''|*$'\n'*) return 0 ;; esac
    line=$(printf '%s' "$line" | jq -c --rawfile m <(printf '%s' "$text") '.text = ($m | .[0:200] | sub(" +\\z"; ""))' 2>/dev/null) || return 0
    [ -n "$line" ] || return 0
  fi
  printf '%s\n' "$line"
  OCPRINTED=1
}
# oc_finish: after main, with descriptor 3 open again. An answer is acknowledged only after the adapter's word; everything else gets its reason.
oc_finish() {
  local word=""
  if [ "$OCPRINTED" != 1 ]; then printf '%s\n' "$OCENDED"; return 0; fi
  IFS= read -r -t 5 word <&3 && [ "$word" = applied ] || { dbg "not confirmed"; return 0; }
  api_call POST "/api/live/requests/$RID/ack" 2 0 3<&-
  dbg "ack sent"
}

main() {
  local F SID TOOL HASH SHASH KIND SEL line rem mt wstart dl exp_in st reason R rid ans exp crt BOPT BPART

  _src="${BASH_SOURCE[0]}"
  case "$_src" in */*) ;; *) _src="./$_src" ;; esac
  [ -r "${_src%/*}/lib/credential.sh" ] || return 0
  . "${_src%/*}/lib/credential.sh"

  DIR="${CLAUDE_PLUGIN_DATA:-}"
  valid_dir_arg "$DIR" || return 0
  command -v jq >/dev/null 2>&1 || return 0
  command -v curl >/dev/null 2>&1 || return 0
  command -v mktemp >/dev/null 2>&1 || return 0
  command -v env >/dev/null 2>&1 || return 0
  command -v sleep >/dev/null 2>&1 || return 0
  have_sha || return 0
  UID_NOW=$(id -u 2>/dev/null) || return 0
  load_live_credential "$DIR" || return 0
  # ALY-354 (BR-04), ALY-356.8: only Claude Code and OpenCode are answered; before stdin, any file and the network
  case "${LIVE_KIND:-}" in claude-code) ;; opencode) OC=1 ;; *) return 0 ;; esac
  API="$LIVE_API"
  case "$API" in http://*) PROTO=(--proto '=http') ;; *) PROTO=(--proto '=https') ;; esac

  LIVE_DIR="$DIR/live"
  case "$LIVE_DIR" in *[\"\\]*) return 0 ;; esac   # the path goes into a curl config string
  [ ! -L "$LIVE_DIR" ] || return 0
  [ -e "$LIVE_DIR" ] || mkdir -m 700 "$LIVE_DIR" 2>/dev/null || [ -d "$LIVE_DIR" ] || return 0
  [ -n "$(find "$LIVE_DIR" -prune -type d -user "$UID_NOW" -perm 0700 -print 2>/dev/null)" ] || return 0
  # reporting switched off or disabled: nothing to do (fail safe: any entry counts)
  if [ -e "$LIVE_DIR/off" ] || [ -L "$LIVE_DIR/off" ] || [ -e "$LIVE_DIR/disabled" ] || [ -L "$LIVE_DIR/disabled" ]; then return 0; fi
  # SHD-03: stale temp entries of this script (a killed run leaves its directory with a decision body); best effort, silent
  find "$LIVE_DIR" -maxdepth 1 -name '.answer.*' -type d -mmin +10 -user "$UID_NOW" -exec rm -rf {} + 2>/dev/null || true
  find "$LIVE_DIR" -maxdepth 1 -name '.answer-backoff.*' -type f -mmin +10 -user "$UID_NOW" -exec rm -f {} + 2>/dev/null || true

  BACKOFFF="$LIVE_DIR/answer-backoff"
  DBGF="$LIVE_DIR/answer-debug.log"
  CFP=$(printf '%s' "$LIVE_TOKEN" | sha_hex) || return 0
  [[ "$CFP" =~ ^[0-9a-f]{64}$ ]] || return 0
  if backoff_active; then dbg "backoff active"; return 0; fi

  # the payload: read once, never on a command line
  INPUT=$(cat) || return 0
  F=$(printf '%s' "$INPUT" | jq -r '
    if type == "object" and .hook_event_name == "PermissionRequest"
       and (.session_id | type == "string" and test("\\A[A-Za-z0-9._:-]{1,128}\\z"))
       and (.tool_name | type == "string" and test("\\A[A-Za-z0-9_.:-]{1,128}\\z"))
       and (.tool_input | type == "object")
    then "\(.session_id)\n\(.tool_name)" else empty end' 2>/dev/null) || return 0
  [ -n "$F" ] || return 0
  SID=${F%%$'\n'*}; TOOL=${F#*$'\n'}
  SHASH=$(printf '%s' "$SID" | sha_hex) || return 0
  [[ "$TOOL" =~ ^[A-Za-z0-9_.:-]{1,64}$ ]] || return 0   # the API's pattern for `tool`
  # the block belongs to the kind of the credential: without it OpenCode opens nothing, and with it Claude Code opens nothing
  if [ "$OC" = 1 ]; then oc_read || { dbg "opencode refused"; return 0; }
  elif [[ "$INPUT" == *'"opencode"'* ]] && printf '%s' "$INPUT" | jq -e 'has("opencode")' >/dev/null 2>&1; then return 0; fi
  SEL=permission
  KIND=permission; RISK=normal; PHRASE=""   # the placeholder risk applies to the question kind only
  if [ "$TOOL" = AskUserQuestion ]; then
    SEL=question; KIND=question
    # Detailed Live off (the reporter's markers; any entry counts, fail safe): the question texts cannot be sent, so do not open
    if [ -e "$LIVE_DIR/activity-off" ] || [ -L "$LIVE_DIR/activity-off" ] || [ -e "$LIVE_DIR/detailed-off" ] || [ -L "$LIVE_DIR/detailed-off" ]; then return 0; fi
  fi
  if [ "$OC" = 1 ]; then HASH=$(printf '%s' "$OCREQ" | sha_hex) || return 0   # BR-04: from OpenCode's random id, nothing of the call
  else HASH=$(printf '%s' "$INPUT" | hash_of "$SEL") || return 0; fi
  [[ "$HASH" =~ ^[0-9a-f]{64}$ ]] || return 0
  if [ "$SEL" = permission ]; then
    classify_risk
    if [ "$OC" = 1 ]; then oc_options || return 0; else phrase_of; perm_options; fi
    # SHD-06: another server's tool name is sent as the literal `mcp` (like the reporter's redtool); the API recomputes (unknown = high)
    case "$TOOL" in mcp__*) [[ "$TOOL" =~ ^mcp__plugin_allye_allye__[A-Za-z0-9_-]{1,40}$ ]] || TOOL=mcp ;; esac
  fi   # ALY-269.5: risk and D-08 phrase from the payload

  T=$(mktemp -d "$LIVE_DIR/.answer.XXXXXX" 2>/dev/null) || { T=""; return 0; }
  if [ "$SEL" = question ]; then
    printf '%s' "$INPUT" | jq -c '.tool_input' >"$T/orig" 2>/dev/null || return 0   # the ORIGINAL tool_input for the output stage
    printf '%s' "$INPUT" | jq -c --arg s "$SHASH" --arg h "$HASH" "$QCLEAN_DEFS
$QBODY_PROG" >"$T/body" 2>/dev/null || return 0
    [ -s "$T/body" ] || return 0   # a text the cleaner removed, no options...: no open
    if [ "$OC" = 1 ]; then   # two options that read the same cannot be told apart
      jq -e 'all(.questions[]; ([.options[].label] | unique | length) == (.options | length))' "$T/body" >/dev/null 2>&1 || return 0
    fi
  else
    # the phrase travels on stdin (never argv); `phrase` is omitted when empty
    # options (ALY-290.1): only with texts on and a phrase; ids and fixed labels only, never an entry (BR-01)
    BOPT=null; BPART=false
    if [ -n "$PHRASE" ] && ! texts_off; then BOPT="$PERM_OPTIONS"; BPART="$PERM_PARTIAL"; fi
    printf '%s' "$PHRASE" | jq -R -s -c --arg s "$SHASH" --arg k "$KIND" --arg h "$HASH" --arg r "$RISK" --arg t "$TOOL" --argjson o "$BOPT" --argjson p "$BPART" \
      '{session_hash: $s, kind: $k, hash: $h, risk: $r, tool: $t} + (if . != "" then {phrase: .} else {} end)
       + (if $o != null then {options: $o} + (if $p then {options_partial: true} else {} end) else {} end)' >"$T/body" 2>/dev/null || return 0
  fi
  INPUT=""
  # after (ALY-269.10): the reporter's highest seq, added to the strict body for either kind; omitted when it cannot be read cleanly
  read_after
  if [ -n "$AFTER" ]; then
    jq -c --argjson a "$AFTER" '. + {after: $a}' "$T/body" >"$T/body.after" 2>/dev/null && [ -s "$T/body.after" ] && mv -f "$T/body.after" "$T/body" 2>/dev/null
  fi
  if [ "$OC" = 1 ]; then
    oc_on || { dbg "switched off"; return 0; }
    OPENING=1; trap 'STOPN=$((STOPN + 1))' INT TERM HUP   # S-09: a stop now waits until the id of the request is known
  fi
  dbg "open"

  api_call POST /api/live/requests 2 1
  OPENING=0
  rm -f "$T/body" 2>/dev/null || true
  if [ "$CRC" -ne 0 ] || [ -z "$HC" ]; then backoff_set 60; dbg "open failed curl"; return 0; fi
  case "$HC" in
    2??) ;;
    404)
      # ALY-268 final contract: a 404 with error.message.code run_not_found is NORMAL (the first tool call can open before any ingest
      # flush created the run): no backoff, the terminal decides. Any other 404 (missing endpoint, old API) backs off for 10 minutes.
      R=$(head -c 65536 "$T/resp" 2>/dev/null | jq -r '.error.message.code | strings' 2>/dev/null | head -n 1) || R=""
      if [ "$R" = run_not_found ]; then dbg "open run_not_found"; return 0; fi
      backoff_set 600; dbg "open status 404"; return 0 ;;
    405) backoff_set 600; dbg "open status 405"; return 0 ;;
    429) dbg "open status 429"; return 0 ;;
    *) backoff_set 60; dbg "open status $HC"; return 0 ;;
  esac
  R=$(head -c 65536 "$T/resp" 2>/dev/null | jq -r '
    if (.data | type) == "object" and (.data.id | type == "string" and test("\\A[A-Za-z0-9_-]{1,64}\\z")) and (.data.answerable | type) == "boolean"
    then "\(.data.id) \(.data.answerable) \(.data.created | if type == "boolean" then tostring else "bad" end) \((.data.expiresAt | strings | sub("\\.[0-9]+"; "") | sub("[+-]00:?00$"; "Z") | try fromdateiso8601 catch "bad") // "bad")"
    else empty end' 2>/dev/null) || R=""
  if [ -z "$R" ]; then backoff_set 60; dbg "open malformed"; return 0; fi
  rid=${R%% *}; ans=${R#* }; crt=${ans#* }; ans=${ans%% *}; exp=${crt#* }; crt=${crt%% *}
  [[ "$rid" =~ ^[A-Za-z0-9_-]{1,64}$ ]] || { backoff_set 60; return 0; }
  # ALY-290.1 (AC-22, D-03): a permission whose open did not create the row (created false, missing or not a boolean) joined another
  # hook's row: exit 0 now, no output and no cancel (RID and PENDING are not set yet). Questions of Claude Code ignore `created`.
  if { [ "$SEL" = permission ] || [ "$OC" = 1 ]; } && [ "$crt" != true ]; then dbg "not created"; return 0; fi
  if [ "$ans" != true ]; then dbg "not answerable"; return 0; fi
  RID="$rid"; PENDING=1   # the request is open from here: every later end of the script cancels it (no backoff for a bad expiresAt)
  if [ "$OC" = 1 ]; then
    oc_ended failed
    trap 'exit 0' INT TERM HUP
    [ "$STOPN" = 0 ] || exit 0
  fi

  # the deadline, in SECONDS since this script started: the smaller of the budget and the API's expiresAt. An expiresAt that is not a
  # sane future time (unparsable, before 1970, a non-UTC offset, more than a day away) gives deadline 0: no wait, the trap cancels.
  now_epoch || return 0
  dl="$BUDGET"
  if [[ "$exp" =~ ^[0-9]{1,12}$ ]] && [ "$exp" -gt "$NOW" ] && [ "$((exp - NOW))" -le 86400 ]; then
    exp_in=$((exp - NOW + SECONDS))
    [ "$exp_in" -ge "$dl" ] || dl="$exp_in"
  else
    dl=0; dbg "bad expiresAt"
  fi
  while :; do
    rem=$((dl - SECONDS))
    [ "$rem" -gt 1 ] || { dbg "deadline"; oc_ended timeout; return 0; }
    mt=$((rem - 1)); [ "$mt" -le 30 ] || mt=30
    wstart=$SECONDS
    api_call GET "/api/live/requests/$RID/wait" "$mt" 0
    if [ "$CRC" -ne 0 ] || [ -z "$HC" ]; then
      # a chunk that ran out of time leaves the request pending (cancelled by the trap); any other failure is an API error
      [ "$CRC" = 28 ] || PENDING=0
      [ "$CRC" != 28 ] || oc_ended timeout
      dbg "wait failed curl"; return 0
    fi
    case "$HC" in 2??) ;; *) PENDING=0; dbg "wait status $HC"; return 0 ;; esac
    st=$(head -c 65536 "$T/resp" 2>/dev/null | jq -r '
      if (.data | type) == "object" and (.data.status | type == "string") and (.data.status | IN("pending", "answered", "terminal", "expired"))
      then .data.status else empty end' 2>/dev/null) || st=""
    case "$st" in
      pending) dbg "wait pending" ;;
      answered)   # never cancel after answered; the kind decides what may be printed (a decision of the other kind prints nothing)
        PENDING=0; dbg "wait answered"
        if [ "$OC" = 1 ]; then
          oc_on || { oc_ended switched_off; return 0; }
          oc_ended malformed   # stays when nothing valid is printed
          if [ "$SEL" = question ]; then answer_question; else oc_permission; fi
          return 0
        fi
        if [ "$SEL" = question ]; then answer_question
        elif permission_answered; then api_call POST "/api/live/requests/$RID/ack" 2 0; dbg "ack sent"; fi
        return 0 ;;
      terminal|expired) PENDING=0; dbg "wait $st"; oc_ended "$st"; return 0 ;;
      *) PENDING=0; dbg "wait malformed"; oc_ended malformed; return 0 ;;
    esac
    if [ "$SECONDS" -le "$wstart" ]; then   # an immediate `pending`: do not spin
      sleep 1 & SPID=$!
      wait "$SPID" && true || true
      SPID=""
    fi
  done
}

trap cleanup EXIT
trap 'exit 0' INT TERM HUP
{ main; } 2>/dev/null 3<&-   # descriptor 3 is OpenCode's confirmation: no program that main starts holds it
trap 'exit 0' INT TERM HUP
[ "$OC" != 1 ] || [ "$STOPN" != 0 ] || oc_finish
exit 0
