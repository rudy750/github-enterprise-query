#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const DEFAULT_DOTENV_PATHS = [
  path.resolve(process.cwd(), ".env"),
  path.resolve(__dirname, ".env"),
];

const GRAPHQL_QUERY = `
query EnterpriseOrgsWithRepos(
  $enterpriseSlug: String!
  $orgsFirst: Int = 50
  $orgsAfter: String
  $reposFirst: Int = 50
  $repoPrivacy: RepositoryPrivacy
) {
  enterprise(slug: $enterpriseSlug) {
    name
    slug
    organizations(first: $orgsFirst, after: $orgsAfter) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        login
        name
        description
        url
        createdAt
        repositories(privacy: $repoPrivacy, first: $reposFirst, orderBy: { field: NAME, direction: ASC }) {
          totalCount
          pageInfo {
            hasNextPage
            endCursor
          }
          nodes {
            name
          }
        }
      }
    }
  }
}
`.trim();

const DEFAULTS = {
  endpoint: "https://api.github.com/graphql",
  orgsFirst: 50,
  reposFirst: 50,
  repoPrivacy: null,
  orgsAfter: null,
  json: false,
};

const HELP_TEXT = `Usage: node query_enterprise_orgs.js <enterpriseSlug> [options]

Options:
  --orgs-first <number>    Organizations per page (default: 50)
  --orgs-after <cursor>    Cursor for organization pagination
  --repos-first <number>   Repositories per organization (default: 50)
  --repo-privacy <value>   PUBLIC | PRIVATE | INTERNAL
  --endpoint <url>         GraphQL endpoint (default: https://api.github.com/graphql)
  --token <value>          GitHub token (otherwise read from GITHUB_TOKEN or .env)
  --json                   Print raw JSON response
  -h, --help               Show this message
`;

function loadDotenv(paths = DEFAULT_DOTENV_PATHS) {
  const seen = new Set();

  for (const candidate of paths) {
    if (!candidate || seen.has(candidate)) {
      continue;
    }
    seen.add(candidate);

    if (!fs.existsSync(candidate)) {
      continue;
    }

    for (const rawLine of fs.readFileSync(candidate, "utf8").split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) {
        continue;
      }
      const sep = line.indexOf("=");
      if (sep === -1) {
        continue;
      }
      const key = line.slice(0, sep).trim();
      let value = line.slice(sep + 1).trim();
      if (
        (value.startsWith("\"") && value.endsWith("\"")) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (key && !(key in process.env)) {
        process.env[key] = value;
      }
    }
  }
}

function parseArgs(argv) {
  const options = { ...DEFAULTS };
  const positionals = [];

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];

    if (token === "-h" || token === "--help") {
      return { error: null, help: true };
    }

    if (!token.startsWith("--")) {
      positionals.push(token);
      continue;
    }

    const name = token.slice(2);
    if (name === "json") {
      options.json = true;
      continue;
    }

    const next = argv[i + 1];
    if (typeof next === "undefined" || next.startsWith("--")) {
      return { error: `Missing value for --${name}`, help: false };
    }

    i += 1;
    switch (name) {
      case "orgs-first":
        options.orgsFirst = Number(next);
        if (Number.isNaN(options.orgsFirst) || options.orgsFirst <= 0) {
          return { error: "--orgs-first must be a positive integer", help: false };
        }
        break;
      case "orgs-after":
        options.orgsAfter = next;
        break;
      case "repos-first":
        options.reposFirst = Number(next);
        if (Number.isNaN(options.reposFirst) || options.reposFirst <= 0) {
          return { error: "--repos-first must be a positive integer", help: false };
        }
        break;
      case "repo-privacy":
        options.repoPrivacy = next.toUpperCase();
        if (!["PUBLIC", "PRIVATE", "INTERNAL"].includes(options.repoPrivacy)) {
          return { error: "--repo-privacy must be PUBLIC, PRIVATE, or INTERNAL", help: false };
        }
        break;
      case "endpoint":
        options.endpoint = next;
        break;
      case "token":
        options.token = next;
        break;
      default:
        return { error: `Unknown option --${name}`, help: false };
    }
  }

  if (positionals.length === 0) {
    return { error: "Missing required <enterpriseSlug> argument", help: false };
  }

  options.enterpriseSlug = positionals[0];
  return { error: null, help: false, options };
}

function formatSummary(data) {
  const enterprise = data?.data?.enterprise;
  if (!enterprise) {
    return "No enterprise found for the provided slug.";
  }

  const lines = [`Enterprise: ${enterprise.name || "N/A"} (${enterprise.slug})`];
  const orgConnection = enterprise.organizations || {};
  const orgNodes = Array.isArray(orgConnection.nodes) ? orgConnection.nodes : [];
  lines.push(`Organizations returned: ${orgNodes.length} of ${orgConnection.totalCount ?? "unknown"}`);
  const orgPageInfo = orgConnection.pageInfo || {};
  lines.push(`Org pagination: hasNextPage=${orgPageInfo.hasNextPage} endCursor=${orgPageInfo.endCursor}`);

  for (const org of orgNodes) {
    lines.push(`- Organization: ${org.login} (${org.name || "N/A"})`);
    if (org.description) {
      lines.push(`  Description: ${org.description}`);
    }
    lines.push(`  URL: ${org.url}`);
    lines.push(`  Created At: ${org.createdAt}`);
    const repoConnection = org.repositories || {};
    const repoNodes = Array.isArray(repoConnection.nodes) ? repoConnection.nodes : [];
    lines.push(`  Repositories returned: ${repoNodes.length} of ${repoConnection.totalCount ?? "unknown"}`);
    const repoPageInfo = repoConnection.pageInfo || {};
    lines.push(`  Repo pagination: hasNextPage=${repoPageInfo.hasNextPage} endCursor=${repoPageInfo.endCursor}`);
    for (const repo of repoNodes) {
      lines.push(`    · ${repo.name}`);
    }
  }

  return lines.join("\n");
}

async function requestGraphQL(endpoint, token, variables) {
  if (typeof fetch !== "function") {
    throw new Error("Global fetch API unavailable. Use Node.js 18+ or install a fetch polyfill.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query: GRAPHQL_QUERY, variables }),
      signal: controller.signal,
    });

    const payload = await response.json().catch((error) => {
      throw new Error(`Failed to decode JSON response: ${error.message}`);
    });

    if (!response.ok) {
      const message = payload?.message || JSON.stringify(payload);
      throw new Error(`GraphQL request failed with status ${response.status}: ${message}`);
    }

    if (payload?.errors) {
      throw new Error(`GraphQL errors returned:\n${JSON.stringify(payload.errors, null, 2)}`);
    }

    return payload;
  } finally {
    clearTimeout(timeout);
  }
}

async function main() {
  loadDotenv();
  const parsed = parseArgs(process.argv.slice(2));

  if (parsed?.help) {
    process.stdout.write(HELP_TEXT);
    return 0;
  }

  if (parsed?.error) {
    process.stderr.write(`${parsed.error}\n\n${HELP_TEXT}`);
    return 1;
  }

  const options = parsed.options;
  const token = options.token || process.env.GITHUB_TOKEN;
  if (!token) {
    process.stderr.write("Error: Provide a GitHub token via --token, GITHUB_TOKEN, or .env.\n");
    return 1;
  }

  const variables = {
    enterpriseSlug: options.enterpriseSlug,
    orgsFirst: options.orgsFirst,
    orgsAfter: options.orgsAfter,
    reposFirst: options.reposFirst,
    repoPrivacy: options.repoPrivacy,
  };

  try {
    const payload = await requestGraphQL(options.endpoint, token, variables);
    if (options.json) {
      process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    } else {
      process.stdout.write(`${formatSummary(payload)}\n`);
    }
    return 0;
  } catch (error) {
    process.stderr.write(`Request failed: ${error.message}\n`);
    return 1;
  }
}

if (require.main === module) {
  main().then((code) => {
    process.exitCode = code;
  });
}