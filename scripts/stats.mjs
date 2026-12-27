// Builds dist/stats.svg from GitHub's own API. Run by .github/workflows/profile.yml
import { mkdirSync, writeFileSync } from "node:fs";

const login = process.env.GITHUB_REPOSITORY_OWNER;
const query = `query ($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { contributionCount } }
      }
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      nodes {
        languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

const res = await fetch(process.env.GITHUB_GRAPHQL_URL ?? "https://api.github.com/graphql", {
  method: "POST",
  headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query, variables: { login } }),
});
const json = await res.json();
if (!res.ok || json.errors || !json.data?.user) {
  throw new Error("GitHub API error: " + JSON.stringify(json.errors ?? json));
}

const { contributionsCollection, repositories } = json.data.user;
const calendar = contributionsCollection.contributionCalendar;

let streak = 0;
let longest = 0;
for (const day of calendar.weeks.flatMap((w) => w.contributionDays)) {
  streak = day.contributionCount > 0 ? streak + 1 : 0;
  longest = Math.max(longest, streak);
}

const totals = new Map();
for (const { size, node } of repositories.nodes.flatMap((r) => r.languages.edges)) {
  const lang = totals.get(node.name) ?? { name: node.name, color: node.color ?? "#8B9BB4", size: 0 };
  lang.size += size;
  totals.set(node.name, lang);
}
const all = [...totals.values()].sort((a, b) => b.size - a.size);
const sum = all.reduce((n, l) => n + l.size, 0) || 1;
const top = all.slice(0, 6);

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

const numbers = [
  [calendar.totalContributions, "contributions, last year"],
  [longest, "days, best streak"],
  [repositories.totalCount, "public repositories"],
].map(([value, label], i) => {
  const x = 40 + i * 260;
  return `<text x="${x}" y="78" class="num">${value.toLocaleString("en-US")}</text><text x="${x}" y="108" class="sub">${label}</text>`;
}).join("");

let x = 40;
const bar = top.map((l) => {
  const w = (l.size / sum) * 760;
  const rect = `<rect x="${x.toFixed(1)}" y="146" width="${w.toFixed(1)}" height="12" fill="${esc(l.color)}"/>`;
  x += w;
  return rect;
}).join("");

const legend = top.map((l, i) => {
  const lx = 40 + (i % 3) * 260;
  const ly = 194 + Math.floor(i / 3) * 32;
  const pct = ((l.size / sum) * 100).toFixed(1);
  return `<circle cx="${lx + 6}" cy="${ly - 6}" r="6" fill="${esc(l.color)}"/><text x="${lx + 22}" y="${ly}" class="lang">${esc(l.name)} ${pct}%</text>`;
}).join("");

mkdirSync("dist", { recursive: true });
writeFileSync("dist/stats.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 840 256" role="img" aria-label="GitHub statistics for ${esc(login)}">
<style>text{font-family:-apple-system,"Segoe UI",Helvetica,Arial,sans-serif}.num{font-size:42px;font-weight:700;fill:#F2F5F9}.sub{font-size:17px;fill:#A9B6C9}.lang{font-size:17px;fill:#F2F5F9}</style>
<rect width="840" height="256" rx="14" fill="#0D1526"/>${numbers}
<clipPath id="r"><rect x="40" y="146" width="760" height="12" rx="6"/></clipPath>
<rect x="40" y="146" width="760" height="12" rx="6" fill="#2C3B5A"/><g clip-path="url(#r)">${bar}</g>${legend}
</svg>
`);
console.log("dist/stats.svg created");
