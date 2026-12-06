// Draws assets/live.svg — a small animated "terminal" with fresh data from the GitHub API.
// Runs from .github/workflows/live.yml. No dependencies: Node 20 has fetch built in.
// If any request fails, the current SVG is left untouched, so a bad API day never breaks the profile.
import { readFile, writeFile } from "node:fs/promises";

const USER = process.env.GH_USER || "DiegoArias32";
const TOKEN = process.env.GITHUB_TOKEN;
const OUT = "assets/live.svg";

async function gh(path) {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "profile-live-section",
      ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
    },
  });
  if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}`);
  return res.json();
}

const day = (iso) => (iso ? iso.slice(0, 10) : "—");
const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Blender MCP publishes versions as git tags (not every tag has a GitHub Release): take the highest semver.
const semver = (n) => (n.match(/\d+/g) || []).map(Number);
const cmp = (a, b) => {
  const x = semver(a), y = semver(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
};

function draw({ today, aurora, mcp, push }) {
  const F_MONO = "'Cascadia Code','SF Mono','JetBrains Mono',Consolas,'Liberation Mono',monospace";
  const lines = [
    { k: "cmd", t: "$ aurora-nr --latest" },
    { k: "out", t: aurora },
    { k: "cmd", t: "$ blender-mcp --version" },
    { k: "out", t: mcp },
    { k: "cmd", t: "$ git log --public -1" },
    { k: "out", t: push },
  ];
  // Each line "types" itself: a clip rect grows in steps, one line after another.
  const rows = lines.map((l, i) => {
    const y = 104 + i * 34;
    const chars = l.t.length;
    const dur = Math.max(0.5, chars * 0.035).toFixed(2);
    const start = (0.4 + i * 0.75).toFixed(2);
    const color = l.k === "cmd" ? "#F1ECE4" : "#D3CCC2";
    const x = l.k === "cmd" ? 44 : 64;
    const text = l.k === "cmd" ? `<tspan fill="#F5C44B">$</tspan>${xml(l.t.slice(1))}` : xml(l.t);
    return `<clipPath id="c${i}"><rect class="type" style="animation: type ${dur}s steps(${chars}) ${start}s forwards" x="${x}" y="${y - 20}" width="${(chars * 9.2 + 12).toFixed(0)}" height="28"/></clipPath>
  <text clip-path="url(#c${i})" x="${x}" y="${y}" font-family="${F_MONO}" font-size="15.5" fill="${color}">${text}</text>`;
  });
  const cursorY = 104 + lines.length * 34 - 14;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 340" width="1200" height="340" role="img" aria-label="Live: AURORA NR ${xml(aurora)}; Blender MCP ${xml(mcp)}; latest public push ${xml(push)}">
  <title>Live data from the GitHub API</title>
  <style>
    .type { transform-box: fill-box; transform-origin: left; transform: scaleX(0); }
    @keyframes type { to { transform: scaleX(1); } }
    .cur { animation: blink 1s steps(1) infinite; }
    @keyframes blink { 50% { opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .type { animation: none !important; transform: none; } .cur { animation: none; } }
  </style>
  <rect width="1200" height="340" rx="18" fill="#0E0C0B"/>
  <rect width="1199" height="339" x=".5" y=".5" rx="18" fill="none" stroke="#2C2723"/>
  <path d="M1 51V18A17 17 0 0 1 18 1H1182A17 17 0 0 1 1199 18V51Z" fill="#181513"/>
  <line x1="0" y1="51" x2="1200" y2="51" stroke="#2C2723"/>
  <circle cx="34" cy="26" r="6" fill="#F5C44B"/><circle cx="56" cy="26" r="6" fill="#2C2723"/><circle cx="78" cy="26" r="6" fill="#2C2723"/>
  <text x="600" y="31" font-family="${F_MONO}" font-size="12.5" fill="#A89E93" text-anchor="middle" letter-spacing="2">LIVE — ${xml(USER.toUpperCase())} — UPDATED ${xml(today)} UTC</text>
  ${rows.join("\n  ")}
  <rect class="cur" x="44" y="${cursorY}" width="10" height="18" fill="#F5C44B"/>
</svg>
`;
}

async function main() {
  const [auroraReleases, mcpRepo, mcpTags, repos] = await Promise.all([
    gh(`/repos/${USER}/aurora-actualizaciones/releases?per_page=100`),
    gh(`/repos/${USER}/blender-production-mcp`),
    gh(`/repos/${USER}/blender-production-mcp/tags?per_page=100`),
    gh(`/users/${USER}/repos?sort=pushed&per_page=100`),
  ]);
  const a = auroraReleases[0];
  const mcpVersion = mcpTags.map((t) => t.name).sort(cmp).pop();
  const last = repos.filter((r) => !r.fork && r.name !== USER)[0];

  const svg = draw({
    today: new Date().toISOString().slice(0, 10),
    aurora: `${a?.tag_name ?? "—"} · released ${day(a?.published_at)} · ${auroraReleases.length} public releases`,
    mcp: `${mcpVersion ?? "—"} · ★ ${mcpRepo.stargazers_count} · last push ${day(mcpRepo.pushed_at)}`,
    push: `${last?.name ?? "—"} · ${day(last?.pushed_at)}`,
  });

  const current = await readFile(OUT, "utf8").catch(() => "");
  if (current === svg) {
    console.log("Live panel unchanged");
    return;
  }
  await writeFile(OUT, svg);
  console.log("Live panel updated");
}

main().catch((err) => {
  // Fail soft: report it, keep the current panel, and let the workflow end green.
  console.error(`Live panel not updated: ${err.message}`);
});
