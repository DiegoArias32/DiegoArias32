// Rewrites the "Live" block of README.md with fresh data from the GitHub API.
// Runs from .github/workflows/live.yml. No dependencies: Node 20 has fetch built in.
// If any request fails, the README is left untouched, so a bad API day never breaks the profile.
import { readFile, writeFile } from "node:fs/promises";

const USER = process.env.GH_USER || "DiegoArias32";
const TOKEN = process.env.GITHUB_TOKEN;
const START = "<!-- LIVE:START -->";
const END = "<!-- LIVE:END -->";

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

async function main() {
  const [auroraReleases, mcpRepo, mcpTags, repos] = await Promise.all([
    gh(`/repos/${USER}/aurora-actualizaciones/releases?per_page=100`),
    gh(`/repos/${USER}/blender-production-mcp`),
    gh(`/repos/${USER}/blender-production-mcp/tags?per_page=100`),
    gh(`/users/${USER}/repos?sort=pushed&per_page=100`),
  ]);

  const aurora = auroraReleases[0];
  // Blender MCP publishes versions as git tags (not every tag has a GitHub Release): take the highest semver.
  const semver = (n) => (n.match(/\d+/g) || []).map(Number);
  const cmp = (a, b) => { const x = semver(a), y = semver(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
  const mcpVersion = mcpTags.map((t) => t.name).sort(cmp).pop();
  const lastPush = repos.filter((r) => !r.fork && r.name !== USER)[0];

  const rows = [
    `<tr><td>⚡ <b>AURORA Neural Rendering</b></td><td>Latest alpha <code>${aurora?.tag_name ?? "—"}</code> · ${day(aurora?.published_at)} · ${auroraReleases.length} public releases</td></tr>`,
    `<tr><td>🧩 <b>Blender Production MCP</b></td><td>Version <code>${mcpVersion ?? "—"}</code> · ★ ${mcpRepo.stargazers_count} · last push ${day(mcpRepo.pushed_at)}</td></tr>`,
    `<tr><td>🛰️ <b>Latest public push</b></td><td><a href="${lastPush.html_url}">${lastPush.name}</a> · ${day(lastPush.pushed_at)}</td></tr>`,
  ];

  const block = [
    START,
    `<table>`,
    ...rows,
    `</table>`,
    ``,
    `<sub>This block rewrites itself every 6 hours with GitHub Actions — <code>.github/scripts/update-live.mjs</code></sub>`,
    END,
  ].join("\n");

  const readme = await readFile("README.md", "utf8");
  const a = readme.indexOf(START);
  const b = readme.indexOf(END);
  if (a === -1 || b === -1 || b < a) throw new Error("LIVE markers not found in README.md");
  const next = readme.slice(0, a) + block + readme.slice(b + END.length);
  if (next === readme) {
    console.log("Live section unchanged");
    return;
  }
  await writeFile("README.md", next);
  console.log("Live section updated");
}

main().catch((err) => {
  // Fail soft: report it, keep the current README, and let the workflow end green.
  console.error(`Live section not updated: ${err.message}`);
});
