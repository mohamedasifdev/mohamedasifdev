// Reads the public GitHub numbers for config.username and saves them to data/github.json.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { findSkills } from "./skills.mjs";

const dir = new URL("./", import.meta.url);
const { username, leetcode } = JSON.parse(await readFile(new URL("config.json", dir), "utf8"));
// On GitHub the repo's owner is used, so renaming the account does not break the daily update.
const login = process.env.GITHUB_REPOSITORY_OWNER || username;

// LeetCode first. It sometimes turns automated visitors away: then the last saved numbers stay.
if (leetcode) {
  try {
    const res = await fetch("https://leetcode.com/graphql", {
      method: "POST",
      headers: { "content-type": "application/json", referer: "https://leetcode.com/", "user-agent": "Mozilla/5.0 (profile-cards)" },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        query: `query($u:String!){matchedUser(username:$u){submitStatsGlobal{acSubmissionNum{difficulty count}} languageProblemCount{languageName problemsSolved}
          tagProblemCounts{advanced{tagName problemsSolved} intermediate{tagName problemsSolved} fundamental{tagName problemsSolved}} userCalendar{totalActiveDays}}}`,
        variables: { u: leetcode },
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const u = (await res.json()).data.matchedUser, by = Object.fromEntries(u.submitStatsGlobal.acSubmissionNum.map((d) => [d.difficulty, d.count]));
    const most = (list) => list.sort((a, b) => b.problemsSolved - a.problemsSolved);
    const saved = {
      solved: by.All, levels: ["Easy", "Medium", "Hard"].map((d) => [d, by[d]]), activeDays: u.userCalendar.totalActiveDays,
      language: most(u.languageProblemCount)[0]?.languageName ?? "None yet",
      topics: most(Object.values(u.tagProblemCounts).flat()).slice(0, 5).map((t) => [t.tagName, t.problemsSolved]),
    };
    await writeFile(new URL("leetcode.json", dir), JSON.stringify(saved, null, 2) + "\n");
    console.log(`Saved ${saved.solved} LeetCode problems.`);
  } catch (e) {
    console.log(`LeetCode not updated (${e.message}): keeping the last numbers.`);
  }
}

const token = process.env.GITHUB_TOKEN;
if (!token) {
  console.log("No GITHUB_TOKEN set: skipping the fetch. Cards will show sample data.");
  process.exit(0);
}

const gql = async (query, variables) => {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `bearer ${token}`, "content-type": "application/json", "user-agent": "profile-cards" },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors || !json.data?.user) throw new Error(JSON.stringify(json.errors ?? json));
  return json.data.user;
};

const base = await gql(
  `query($login:String!){user(login:$login){name bio location websiteUrl socialAccounts(first:10){nodes{provider displayName url}} createdAt followers{totalCount} pullRequests{totalCount} issues{totalCount} contributionsCollection{contributionYears}}}`,
  { login }
);

const repos = [];
for (let after = null; ; ) {
  const { repositories: r } = await gql(
    `query($login:String!,$after:String){user(login:$login){repositories(first:100,after:$after,ownerAffiliations:OWNER,privacy:PUBLIC){
      pageInfo{hasNextPage endCursor}
      nodes{name isFork homepageUrl stargazerCount
        defaultBranchRef{target{... on Commit{history(first:15){nodes{abbreviatedOid messageHeadline committedDate parents{totalCount} author{name}}}}}}
        object(expression:"HEAD:"){... on Tree{entries{name object{... on Tree{entries{name}}}}}}
        languages(first:20,orderBy:{field:SIZE,direction:DESC}){edges{size node{name}}}}}}}`,
    { login, after }
  );
  repos.push(...r.nodes);
  if (!r.pageInfo.hasNextPage) break;
  after = r.pageInfo.endCursor;
}

// The calendar includes private work only as anonymous counts, and only if the profile setting allows it.
const years = [];
for (const year of [...base.contributionsCollection.contributionYears].sort()) {
  const { contributionsCollection: c } = await gql(
    `query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){
      totalCommitContributions contributionCalendar{totalContributions weeks{contributionDays{date contributionCount}}}}}}`,
    { login, from: `${year}-01-01T00:00:00Z`, to: `${year}-12-31T23:59:59Z` }
  );
  years.push({
    year,
    total: c.contributionCalendar.totalContributions,
    commits: c.totalCommitContributions,
    days: c.contributionCalendar.weeks.flatMap((w) => w.contributionDays.map((d) => [d.date, d.contributionCount])),
  });
}

// Packages used by each repo, from package.json in the root or one folder down.
const own = repos.filter((r) => !r.isFork);
const packages = await Promise.all(own.map(async (r) => {
  const entries = r.object?.entries ?? [], paths = [];
  if (entries.some((e) => e.name === "package.json")) paths.push("package.json");
  for (const e of entries) if (e.name !== "node_modules" && e.object?.entries?.some((f) => f.name === "package.json")) paths.push(`${e.name}/package.json`);
  if (!paths.length) return [];
  const { repository } = await gql(
    `query($login:String!,$repo:String!){user(login:$login){repository(name:$repo){${paths.map((p, i) => `p${i}:object(expression:${JSON.stringify("HEAD:" + p)}){... on Blob{text}}`).join(" ")}}}}`,
    { login, repo: r.name }
  );
  return Object.values(repository).flatMap((file) => {
    try {
      const json = JSON.parse(file.text);
      return Object.keys({ ...json.dependencies, ...json.devDependencies });
    } catch { return []; } // a broken package.json in one repo should not stop the update
  });
}));
const skills = findSkills(own.map((r, i) => ({ languages: r.languages.edges.map((e) => e.node.name), homepage: r.homepageUrl, packages: packages[i] })));

// The newest commit of each repo, newest first. Merges, bots and this profile repo are left out.
const work = own
  .filter((r) => r.name.toLowerCase() !== login.toLowerCase())
  .map((r) => {
    const c = r.defaultBranchRef?.target?.history?.nodes.find((n) => n.parents.totalCount < 2 && !n.author?.name?.endsWith("[bot]"));
    return c && { repo: r.name, hash: c.abbreviatedOid.slice(0, 7), message: c.messageHeadline, date: c.committedDate };
  })
  .filter(Boolean)
  .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  .slice(0, 5);

const languages = {};
for (const r of repos) if (!r.isFork) for (const e of r.languages.edges) languages[e.node.name] = (languages[e.node.name] ?? 0) + e.size;

const out = {
  today: new Date().toISOString().slice(0, 10),
  profile: { name: base.name, bio: base.bio, location: base.location, website: base.websiteUrl, accounts: base.socialAccounts.nodes },
  work,
  skills,
  createdAt: base.createdAt.slice(0, 10),
  followers: base.followers.totalCount,
  pullRequests: base.pullRequests.totalCount,
  issues: base.issues.totalCount,
  repos: repos.length,
  stars: repos.reduce((n, r) => n + r.stargazerCount, 0),
  languages,
  years,
};
await mkdir(new URL("data/", dir), { recursive: true });
await writeFile(new URL("data/github.json", dir), JSON.stringify(out));
console.log(`Saved ${years.reduce((n, y) => n + y.total, 0)} contributions, ${out.repos} public repos, ${skills.length} skills, latest work in ${work[0]?.repo ?? "no repo"}.`);
