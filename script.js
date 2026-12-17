const CONFIG = {
  githubUsername: "eveniota",
  kdeUsername: "mradul",
  cacheTtlMs: 10 * 60 * 1000
};

const PROJECTS = [
  {
    title: "Echo",
    description: "A Chat application over Bluetooth Low Energy",
    meta: "TypeScript, Java",
    url: "https://github.com/damnbadcoder/Echo"
  },
  {
    title: "KBeam",
    description: "A Miracast application in C++, Qt/QML",
    meta: "C++, QT/QML",
    url: "https://invent.kde.org./mradul/kcast"
  },
  {
    title: "MeAPI ",
    description: "My Personal API it includes everything technical related to me",
    meta: "Go, SQlite",
    url: "https://github.com/eveniota/meapi"
  }
];

const BLOGS = [
  {
    title: "Nothing Here Yet",
    description: "",
    date: "",
    url: ""
  }
];

let openSourceItems = [];
let activeFilter = "All";

function createItemElement(title, url, meta, description) {
  const li = document.createElement("li");

  const header = document.createElement("div");
  header.className = "item-header";

  const link = document.createElement("a");
  link.className = "item-title";
  link.href = url;
  if (url.startsWith("http")) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  link.textContent = title;
  header.appendChild(link);

  if (meta) {
    const metaSpan = document.createElement("span");
    metaSpan.className = "item-meta";
    metaSpan.textContent = meta;
    header.appendChild(metaSpan);
  }

  li.appendChild(header);

  if (description) {
    const desc = document.createElement("p");
    desc.className = "item-desc";
    desc.textContent = description;
    li.appendChild(desc);
  }

  return li;
}

function formatDate(isoString) {
  if (!isoString) return "";
  return isoString.slice(0, 10);
}

function classifyGitHubRepo(repoFullName) {
  if (repoFullName === "envoyproxy/gateway") return "Envoy Gateway";
  if (repoFullName === "envoyproxy/envoy") return "Envoy";
  return "Other";
}

async function fetchGitHubPRs() {
  if (!CONFIG.githubUsername) return [];

  const query = `type:pr+author:${encodeURIComponent(CONFIG.githubUsername)}`;
  const url = `https://api.github.com/search/issues?q=${query}&sort=created&order=desc&per_page=100`;

  const res = await fetch(url, {
    headers: { Accept: "application/vnd.github+json" }
  });
  if (!res.ok) {
    throw new Error(`GitHub API returned ${res.status}`);
  }

  const data = await res.json();
  return (data.items || []).map((pr) => {
    const repoFullName = pr.repository_url.replace("https://api.github.com/repos/", "");
    const status = pr.pull_request && pr.pull_request.merged_at ? "merged" : pr.state;
    return {
      org: classifyGitHubRepo(repoFullName),
      repo: `${repoFullName}#${pr.number}`,
      title: pr.title,
      status,
      url: pr.html_url,
      createdAt: pr.created_at,
      date: formatDate(pr.created_at)
    };
  });
}

async function fetchKdeMRsGraphQL(username) {
  const query = `
    query($username: String!) {
      user(username: $username) {
        authoredMergeRequests(first: 100, sort: CREATED_DESC) {
          nodes {
            title
            webUrl
            state
            createdAt
            reference
            project {
              fullPath
            }
          }
        }
      }
    }
  `;

  const res = await fetch("https://invent.kde.org/api/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { username } })
  });
  if (!res.ok) {
    throw new Error(`KDE Invent GraphQL returned ${res.status}`);
  }

  const payload = await res.json();
  const user = payload && payload.data && payload.data.user;
  if (!user) {
    throw new Error(`KDE user "${username}" not found on invent.kde.org`);
  }

  const nodes = (user.authoredMergeRequests && user.authoredMergeRequests.nodes) || [];
  return nodes.map((mr) => {
    const projectPath = (mr.project && mr.project.fullPath) || "";
    const repo = projectPath ? `${projectPath}${mr.reference || ""}` : mr.reference || "KDE";
    return {
      org: "KDE",
      repo,
      title: mr.title,
      status: (mr.state || "").toLowerCase(),
      url: mr.webUrl,
      createdAt: mr.createdAt,
      date: formatDate(mr.createdAt)
    };
  });
}

async function fetchKdeMRs() {
  if (!CONFIG.kdeUsername) return [];

  const user = encodeURIComponent(CONFIG.kdeUsername);
  const url = `https://invent.kde.org/api/v4/merge_requests?author_username=${user}&scope=all&per_page=100&order_by=created_at&sort=desc`;

  const res = await fetch(url);
  if (res.ok) {
    const items = await res.json();
    if (Array.isArray(items) && items.length > 0) {
      return items.map((mr) => {
        const ref = (mr.references && mr.references.full) || `!${mr.iid}`;
        return {
          org: "KDE",
          repo: ref,
          title: mr.title,
          status: mr.state,
          url: mr.webUrl || mr.web_url,
          createdAt: mr.created_at,
          date: formatDate(mr.created_at)
        };
      });
    }
  }

  return fetchKdeMRsGraphQL(CONFIG.kdeUsername);
}

function getCachedContributions() {
  try {
    const raw = sessionStorage.getItem("opensource_cache_v3");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.timestamp > CONFIG.cacheTtlMs) return null;
    return parsed.items;
  } catch {
    return null;
  }
}

function setCachedContributions(items) {
  try {
    sessionStorage.setItem(
      "opensource_cache_v3",
      JSON.stringify({ timestamp: Date.now(), items })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function setOpenSourceStatus(text) {
  const statusEl = document.getElementById("opensource-status");
  if (statusEl) {
    statusEl.textContent = text;
  }
}

function renderOpenSource(filterOrg = activeFilter) {
  activeFilter = filterOrg;
  const list = document.getElementById("opensource-list");
  if (!list) return;

  list.innerHTML = "";
  const items =
    filterOrg === "All"
      ? openSourceItems
      : openSourceItems.filter((item) => item.org === filterOrg);

  if (items.length === 0) {
    setOpenSourceStatus("No contributions found for this filter.");
    return;
  }

  setOpenSourceStatus(`${items.length} contribution${items.length === 1 ? "" : "s"}`);

  items.forEach((item) => {
    const meta = `${item.org} · ${item.status} · ${item.date}`;
    list.appendChild(createItemElement(item.title, item.url, meta, item.repo));
  });
}

function setupOpenSourceFilters() {
  const container = document.getElementById("opensource-filters");
  if (!container) return;

  const orgs = ["All", "KDE", "Envoy Gateway", "Envoy", "Other"];
  orgs.forEach((org) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = org === "All" ? "filter-btn active" : "filter-btn";
    btn.textContent = org;
    btn.addEventListener("click", () => {
      container.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      renderOpenSource(org);
    });
    container.appendChild(btn);
  });
}

async function initOpenSource() {
  const list = document.getElementById("opensource-list");
  if (!list) return;

  setupOpenSourceFilters();

  const cached = getCachedContributions();
  if (cached) {
    openSourceItems = cached;
    renderOpenSource("All");
    return;
  }

  setOpenSourceStatus("Fetching contributions from GitHub & KDE Invent...");

  const results = await Promise.allSettled([fetchKdeMRs(), fetchGitHubPRs()]);
  const combined = [];
  const errors = [];

  results.forEach((result) => {
    if (result.status === "fulfilled") {
      combined.push(...result.value);
    } else {
      errors.push(result.reason.message);
    }
  });

  combined.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  openSourceItems = combined;

  if (combined.length > 0 && errors.length === 0) {
    setCachedContributions(combined);
  }

  renderOpenSource("All");

  if (errors.length > 0) {
    const suffix = combined.length > 0 ? ` (${errors.join("; ")})` : `Error: ${errors.join("; ")}`;
    const current = document.getElementById("opensource-status")?.textContent || "";
    setOpenSourceStatus(combined.length > 0 ? `${current}${suffix}` : suffix);
  }
}

function renderProjects() {
  const list = document.getElementById("projects-list");
  if (!list) return;

  PROJECTS.forEach((project) => {
    list.appendChild(
      createItemElement(project.title, project.url, project.meta, project.description)
    );
  });
}

function renderBlogs() {
  const list = document.getElementById("blogs-list");
  if (!list) return;

  BLOGS.forEach((post) => {
    list.appendChild(
      createItemElement(post.title, post.url, post.date, post.description)
    );
  });
}

document.addEventListener("DOMContentLoaded", () => {
  initOpenSource();
  renderProjects();
  renderBlogs();
});
