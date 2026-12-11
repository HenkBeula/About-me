// Generates assets/contributions.svg: a heatmap of the last year of contributions
// (private contributions included when the profile setting is enabled).
// Usage: GH_TOKEN=... GH_USER=HenkBeula node scripts/contributions.js
const fs = require("fs");
const path = require("path");

const user = process.env.GH_USER || "HenkBeula";
const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (!token) {
  console.error("Missing GH_TOKEN");
  process.exit(1);
}

const query = `query($login:String!){user(login:$login){
  name login createdAt followers{totalCount}
  repositories(privacy:PUBLIC,ownerAffiliations:OWNER){totalCount}
  contributionsCollection{
    totalCommitContributions totalPullRequestContributions totalIssueContributions restrictedContributionsCount
    contributionCalendar{totalContributions weeks{contributionDays{date contributionCount contributionLevel}}}}}}`;

const COLORS = {
  NONE: "#161b22",
  FIRST_QUARTILE: "#0e4429",
  SECOND_QUARTILE: "#006d32",
  THIRD_QUARTILE: "#26a641",
  FOURTH_QUARTILE: "#39d353",
};

async function main() {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "contrib-graph" },
    body: JSON.stringify({ query, variables: { login: user } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));
  const cal = json.data.user.contributionsCollection.contributionCalendar;

  const cell = 11, gap = 3, left = 30, top = 44;
  const width = left + cal.weeks.length * (cell + gap) + 16;
  const height = top + 7 * (cell + gap) + 30;
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

  let rects = "", labels = "", lastMonth = -1;
  cal.weeks.forEach((w, i) => {
    const x = left + i * (cell + gap);
    const first = w.contributionDays[0];
    const m = new Date(first.date + "T00:00:00Z").getUTCMonth();
    if (m !== lastMonth && i < cal.weeks.length - 2) {
      labels += `<text x="${x}" y="${top - 8}" class="t">${months[m]}</text>`;
      lastMonth = m;
    }
    w.contributionDays.forEach((d, j) => {
      const y = top + j * (cell + gap);
      rects += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${COLORS[d.contributionLevel]}"><title>${d.contributionCount} on ${d.date}</title></rect>`;
    });
  });
  const days = ["Mon", "Wed", "Fri"].map((n, k) => `<text x="0" y="${top + (k * 2 + 1) * (cell + gap) + 9}" class="t">${n}</text>`).join("");
  const updated = new Date().toISOString().slice(0, 10);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${cal.totalContributions} contributions in the last year">
<style>.t{font:10px -apple-system,Segoe UI,sans-serif;fill:#8b949e}.h{font:600 13px -apple-system,Segoe UI,sans-serif;fill:#c9d1d9}</style>
<rect width="100%" height="100%" rx="8" fill="#0d1117"/>
<text x="${left}" y="20" class="h">${cal.totalContributions} contributions in the last year</text>
${labels}${days}${rects}
<text x="${width - 16}" y="${height - 8}" class="t" text-anchor="end">updated ${updated}</text>
</svg>`;

  const out = path.join(__dirname, "..", "assets", "contributions.svg");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, svg);
  console.log(`Wrote ${out} (${cal.totalContributions} contributions)`);

  // Profile card
  const u = json.data.user;
  const cc = u.contributionsCollection;
  const years = Math.max(1, Math.floor((Date.now() - new Date(u.createdAt)) / (365.25 * 864e5)));
  const rows = [
    ["Contributions (last year)", cal.totalContributions],
    ["Commits", cc.totalCommitContributions],
    ["Pull requests", cc.totalPullRequestContributions],
    ["Issues", cc.totalIssueContributions],
    ["Public repos", u.repositories.totalCount],
    ["Followers", u.followers.totalCount],
    ["Joined GitHub", `${years} years ago`],
  ];
  // Monthly bars from the calendar
  const byMonth = {};
  cal.weeks.forEach((w) => w.contributionDays.forEach((d) => { const k = d.date.slice(0, 7); byMonth[k] = (byMonth[k] || 0) + d.contributionCount; }));
  const keys = Object.keys(byMonth);
  const max = Math.max(1, ...keys.map((k) => byMonth[k]));
  const bw = 22, bg = 6, bx = 330, by = 150, bh = 90;
  const bars = keys.map((k, i) => {
    const h = Math.round((byMonth[k] / max) * bh);
    const x = bx + i * (bw + bg);
    return `<rect x="${x}" y="${by - h}" width="${bw}" height="${h || 1}" rx="3" fill="#39d353"><title>${byMonth[k]} in ${k}</title></rect><text x="${x + bw / 2}" y="${by + 14}" class="t" text-anchor="middle">${months[+k.slice(5) - 1][0]}</text>`;
  }).join("");
  const pw = bx + keys.length * (bw + bg) + 10;
  const lines = rows.map((r, i) => `<text x="24" y="${64 + i * 24}" class="l">${r[0]}</text><text x="210" y="${64 + i * 24}" class="v" text-anchor="end">${r[1]}</text>`).join("");
  const card = `<svg xmlns="http://www.w3.org/2000/svg" width="${pw}" height="236" viewBox="0 0 ${pw} 236" role="img" aria-label="Profile stats for ${u.login}">
<style>.t{font:10px -apple-system,Segoe UI,sans-serif;fill:#8b949e}.h{font:600 16px -apple-system,Segoe UI,sans-serif;fill:#58a6ff}.l{font:13px -apple-system,Segoe UI,sans-serif;fill:#c9d1d9}.v{font:600 13px -apple-system,Segoe UI,sans-serif;fill:#39d353}</style>
<rect width="100%" height="100%" rx="8" fill="#0d1117"/>
<text x="24" y="30" class="h">${u.login} (${u.name || u.login})</text>
${lines}
<text x="${bx}" y="30" class="t">contributions per month (public + private)</text>
${bars}
</svg>`;
  const out2 = path.join(__dirname, "..", "assets", "profile.svg");
  fs.writeFileSync(out2, card);
  console.log(`Wrote ${out2}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
