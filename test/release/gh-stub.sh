#!/usr/bin/env bash
# Attrappe für gh in den Tests unter test/release/. Zustand in $GH_STUB_DIR, Aufrufe in calls.log.
#   gh release view|create|delete   eine Datei je Release (Inhalt: Titel), für publish.test.mjs
#   gh pr list|create|edit|ready     ein Ordner je Pull Request unter prs/<nummer>/, für fassungen-pr.test.mjs
#   gh issue list|create|edit        ein Ordner je Issue unter issues/<nummer>/, für check-fassungen.test.mjs
#   gh api repos/{owner}/{repo}/issues/<nummer>[/assignees|/comments]   Zuweisung und Kommentare unter meta/<nummer>/
# GH_STUB_UNKNOWN_USER=<konto> übergeht dieses Konto bei der Zuweisung, wie GitHub bei einem Konto ohne Zugriff.
# GH_STUB_FAIL_CREATE=<marke> lässt «release create» scheitern.
set -euo pipefail
echo "$*" >> "$GH_STUB_DIR/calls.log"

pr_cmd() {
  local cmd="$1"; shift
  local prs="$GH_STUB_DIR/prs"; mkdir -p "$prs"
  case "$cmd" in
    list)
      local head="" base="" state=""
      while [ $# -gt 0 ]; do
        case "$1" in
          --head) head="$2"; shift 2 ;;
          --base) base="$2"; shift 2 ;;
          --state) state="$2"; shift 2 ;;
          --json) shift 2 ;;
          *) echo "stub: unbekannte Option $1" >&2; exit 64 ;;
        esac
      done
      node -e '
        const fs = require("fs"), p = require("path");
        const [dir, head, base, state] = process.argv.slice(1);
        const out = [];
        for (const n of fs.readdirSync(dir).map(Number).sort((a, b) => a - b)) {
          const r = (f, or) => { const q = p.join(dir, String(n), f); return or !== undefined && !fs.existsSync(q) ? or : fs.readFileSync(q, "utf8"); };
          if ((head && r("head") !== head) || (base && r("base") !== base) || (state && r("state") !== state)) continue;
          out.push({ number: n, title: r("title"), body: r("body"), isDraft: r("draft") === "true", createdAt: r("created", new Date().toISOString()), headRefOid: r("oid", ""), isCrossRepository: false, url: "https://github.com/example-org/sr-navigator/pull/" + n });
        }
        process.stdout.write(JSON.stringify(out));
      ' "$prs" "$head" "$base" "$state"
      ;;
    create)
      local n; n=$(( $(ls "$prs" | wc -l) + 1 ))
      mkdir -p "$prs/$n"; printf 'false' > "$prs/$n/draft"; printf 'open' > "$prs/$n/state"
      while [ $# -gt 0 ]; do
        case "$1" in
          --base) printf '%s' "$2" > "$prs/$n/base"; shift 2 ;;
          --head) printf '%s' "$2" > "$prs/$n/head"; shift 2 ;;
          --title) printf '%s' "$2" > "$prs/$n/title"; shift 2 ;;
          --body-file) cp "$2" "$prs/$n/body"; shift 2 ;;
          --draft) printf 'true' > "$prs/$n/draft"; shift ;;
          *) echo "stub: unbekannte Option $1" >&2; exit 64 ;;
        esac
      done
      for f in base head title body; do [ -f "$prs/$n/$f" ] || { echo "stub: --$f fehlt" >&2; exit 1; }; done
      echo "https://github.com/example-org/sr-navigator/pull/$n"
      ;;
    edit)
      local n="$1"; shift
      [ -d "$prs/$n" ] || { echo "no pull requests found for $n" >&2; exit 1; }
      while [ $# -gt 0 ]; do
        case "$1" in
          --title) printf '%s' "$2" > "$prs/$n/title"; shift 2 ;;
          --body-file) cp "$2" "$prs/$n/body"; shift 2 ;;
          *) echo "stub: unbekannte Option $1" >&2; exit 64 ;;
        esac
      done
      ;;
    ready)
      local n="$1"; shift
      [ -d "$prs/$n" ] || { echo "no pull requests found for $n" >&2; exit 1; }
      if [ "${1:-}" = --undo ]; then printf 'true' > "$prs/$n/draft"; else printf 'false' > "$prs/$n/draft"; fi
      ;;
    *) echo "stub: unbekannter Befehl pr $cmd" >&2; exit 64 ;;
  esac
}

issue_cmd() {
  local cmd="$1"; shift
  local dir="$GH_STUB_DIR/issues"; mkdir -p "$dir"
  case "$cmd" in
    list) node -e '
        const fs = require("fs"), dir = process.argv[1];
        process.stdout.write(JSON.stringify(fs.readdirSync(dir).map((n) => ({ number: Number(n), title: fs.readFileSync(dir + "/" + n + "/title", "utf8") }))));
      ' "$dir" ;;
    create|edit)
      local n
      if [ "$cmd" = create ]; then n=$(( $(ls "$dir" | wc -l) + 1 )); mkdir -p "$dir/$n"; else n="$1"; shift; [ -d "$dir/$n" ] || { echo "no issue $n" >&2; exit 1; }; fi
      while [ $# -gt 0 ]; do
        case "$1" in
          --title) printf '%s' "$2" > "$dir/$n/title"; shift 2 ;;
          --body-file) cp "$2" "$dir/$n/body"; shift 2 ;;
          *) echo "stub: unbekannte Option $1" >&2; exit 64 ;;
        esac
      done
      echo "https://github.com/example-org/sr-navigator/issues/$n"
      ;;
    *) echo "stub: unbekannter Befehl issue $cmd" >&2; exit 64 ;;
  esac
}

api_cmd() {
  [ -z "${GH_STUB_FAIL_API:-}" ] || { echo "gh: Resource not accessible by integration (HTTP 403)" >&2; exit 1; }
  node -e '
    const fs = require("fs"), dir = process.argv[1], args = process.argv.slice(2);
    let method = "GET", input = null, path = null;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "--method") method = args[++i];
      else if (args[i] === "--input" && args[i + 1] === "-") { i++; input = JSON.parse(fs.readFileSync(0, "utf8")); }
      else if (!path) path = args[i];
      else { console.error("stub: unbekannte Option " + args[i]); process.exit(64); }
    }
    const m = /^repos\/\{owner\}\/\{repo\}\/issues\/(\d+)(\/assignees|\/comments)?(?:\?(.*))?$/.exec(path);
    if (!m) { console.error("stub: unbekannte Adresse " + path); process.exit(64); }
    const file = `${dir}/${m[1]}.json`;
    fs.mkdirSync(dir, { recursive: true });
    const d = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { assignees: [], comments: [] };
    const issue = () => ({ number: Number(m[1]), assignees: d.assignees.map((login) => ({ login })) });
    let out;
    if (method === "GET" && !m[2]) out = issue();
    else if (method === "GET" && m[2] === "/comments") { const since = new URLSearchParams(m[3]).get("since") || ""; out = d.comments.filter((c) => c.created_at >= since); }
    else if (method === "POST" && m[2] === "/assignees") { for (const a of input.assignees) if (a !== process.env.GH_STUB_UNKNOWN_USER && !d.assignees.includes(a)) d.assignees.push(a); out = issue(); }
    else if (method === "POST" && m[2] === "/comments") { out = { body: input.body, created_at: new Date().toISOString() }; d.comments.push(out); }
    else { console.error("stub: " + method + " " + path); process.exit(64); }
    fs.writeFileSync(file, JSON.stringify(d));
    process.stdout.write(JSON.stringify(out));
  ' "$GH_STUB_DIR/meta" "$@"
}

release_cmd() {
  local cmd="$1" tag="$2"; shift 2
  case "$cmd" in
    view)
      [ -f "$GH_STUB_DIR/rel-$tag" ] || { echo "release not found" >&2; exit 1; }
      cat "$GH_STUB_DIR/rel-$tag"
      ;;
    create)
      [ ! -f "$GH_STUB_DIR/rel-$tag" ] || { echo "a release with the same tag name already exists" >&2; exit 1; }
      local file="$1"; shift
      [ -s "$file" ] || { echo "no such file: $file" >&2; exit 1; }
      local title="" latest="auto" notes=""
      while [ $# -gt 0 ]; do
        case "$1" in
          --title) title="$2"; shift 2 ;;
          --notes-file) notes="$2"; shift 2 ;;
          --target) shift 2 ;;
          --latest) latest=true; shift ;;
          --latest=false) latest=false; shift ;;
          *) echo "stub: unbekannte Option $1" >&2; exit 64 ;;
        esac
      done
      [ -s "$notes" ] || { echo "stub: Notizen fehlen" >&2; exit 1; }
      [ "${GH_STUB_FAIL_CREATE:-}" != "$tag" ] || { echo "stub: erzwungener Fehler" >&2; exit 1; }
      printf '%s\n' "$title" > "$GH_STUB_DIR/rel-$tag"
      printf '%s\n' "$latest" > "$GH_STUB_DIR/latest-$tag"
      cp "$notes" "$GH_STUB_DIR/notes-$tag"
      ;;
    delete)
      [ "$*" = "--cleanup-tag --yes" ] || { echo "stub: delete erwartet --cleanup-tag --yes" >&2; exit 64; }
      rm -f "$GH_STUB_DIR/rel-$tag" "$GH_STUB_DIR/latest-$tag" "$GH_STUB_DIR/notes-$tag"
      ;;
    *) echo "stub: unbekannter Befehl $cmd" >&2; exit 64 ;;
  esac
}

case "$1" in
  release) shift; release_cmd "$@" ;;
  pr) shift; pr_cmd "$@" ;;
  issue) shift; issue_cmd "$@" ;;
  api) shift; api_cmd "$@" ;;
  *) echo "stub: nur «gh release», «gh pr», «gh issue» und «gh api»" >&2; exit 64 ;;
esac
