#!/usr/bin/env python3
"""Execute the EnterpriseOrgsWithRepos GraphQL query against the GitHub API."""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, Optional

try:
    import requests
except ImportError as exc:  # pragma: no cover - helper for missing dependency
    print(
        "Error: Missing optional dependency 'requests'. Install it with 'pip install requests'.",
        file=sys.stderr,
    )
    raise SystemExit(1) from exc


def load_dotenv(path: os.PathLike[str] | str = ".env") -> None:
    """Populate os.environ with key/value pairs from a dotenv file if present."""

    env_path = Path(path)
    if not env_path.is_file():
        return

    for raw_line in env_path.read_text().splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue

        if "=" not in line:
            continue

        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


GRAPHQL_QUERY = """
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
""".strip()


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run the EnterpriseOrgsWithRepos GraphQL query against GitHub's GraphQL API."
    )
    parser.add_argument("enterprise_slug", help="Enterprise slug to query, e.g. customer-success-architects-ea-sandbox")
    parser.add_argument("--orgs-first", type=int, default=50, help="Number of organizations to return per page (default: 50)")
    parser.add_argument("--orgs-after", help="Cursor to continue organization pagination from", default=None)
    parser.add_argument("--repos-first", type=int, default=50, help="Number of repositories to return per organization (default: 50)")
    parser.add_argument(
        "--repo-privacy",
        choices=["PUBLIC", "PRIVATE", "INTERNAL"],
        help="Filter repositories by privacy level",
        default=None,
    )
    parser.add_argument(
        "--endpoint",
        default="https://api.github.com/graphql",
        help="GraphQL endpoint to target (default: https://api.github.com/graphql)",
    )
    parser.add_argument(
        "--token",
        help="GitHub token. Defaults to the value of the GITHUB_TOKEN environment variable.",
        default=None,
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print the raw JSON response instead of the formatted summary.",
    )
    return parser.parse_args()


def request_graphql(endpoint: str, token: str, variables: Dict[str, Any]) -> Dict[str, Any]:
    headers = {
        "Authorization": f"bearer {token}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }

    response = requests.post(endpoint, json={"query": GRAPHQL_QUERY, "variables": variables}, headers=headers, timeout=30)

    try:
        payload = response.json()
    except json.JSONDecodeError as exc:  # pragma: no cover - defensive branch
        raise RuntimeError(f"Failed to decode JSON response: {exc}") from exc

    if response.status_code != 200:
        raise RuntimeError(
            "GraphQL request failed with status code "
            f"{response.status_code}: {payload.get('message', payload)}"
        )

    if payload.get("errors"):
        formatted_errors = json.dumps(payload["errors"], indent=2)
        raise RuntimeError(f"GraphQL errors returned:\n{formatted_errors}")

    return payload


def format_summary(data: Dict[str, Any]) -> str:
    enterprise: Optional[Dict[str, Any]] = data.get("data", {}).get("enterprise")
    if not enterprise:
        return "No enterprise found for the provided slug."

    lines = [
        f"Enterprise: {enterprise.get('name') or 'N/A'} ({enterprise.get('slug')})",
    ]

    org_connection: Dict[str, Any] = enterprise.get("organizations", {})
    org_nodes = org_connection.get("nodes") or []
    lines.append(
        "Organizations returned: "
        f"{len(org_nodes)} of {org_connection.get('totalCount', 'unknown')}"
    )
    page_info = org_connection.get("pageInfo") or {}
    lines.append(
        "Org pagination: hasNextPage="
        f"{page_info.get('hasNextPage')} endCursor={page_info.get('endCursor')}"
    )

    for org in org_nodes:
        lines.append(
            "- Organization: "
            f"{org.get('login')} ({org.get('name') or 'N/A'})"
        )
        if org.get("description"):
            lines.append(f"  Description: {org['description']}")
        lines.append(f"  URL: {org.get('url')}")
        lines.append(f"  Created At: {org.get('createdAt')}")

        repo_connection: Dict[str, Any] = org.get("repositories", {})
        repo_nodes = repo_connection.get("nodes") or []
        lines.append(
            "  Repositories returned: "
            f"{len(repo_nodes)} of {repo_connection.get('totalCount', 'unknown')}"
        )
        repo_page_info = repo_connection.get("pageInfo") or {}
        lines.append(
            "  Repo pagination: hasNextPage="
            f"{repo_page_info.get('hasNextPage')} endCursor={repo_page_info.get('endCursor')}"
        )
        for repo in repo_nodes:
            lines.append(f"    · {repo.get('name')}")

    return "\n".join(lines)


def main() -> int:
    load_dotenv()
    args = parse_args()
    token = args.token or os.environ.get("GITHUB_TOKEN")

    if not token:
        print("Error: Provide a GitHub token via --token or the GITHUB_TOKEN environment variable.", file=sys.stderr)
        return 1

    variables: Dict[str, Any] = {
        "enterpriseSlug": args.enterprise_slug,
        "orgsFirst": args.orgs_first,
        "orgsAfter": args.orgs_after,
        "reposFirst": args.repos_first,
        "repoPrivacy": args.repo_privacy,
    }

    try:
        payload = request_graphql(args.endpoint, token, variables)
    except Exception as exc:  # pragma: no cover - top-level guard
        print(f"Request failed: {exc}", file=sys.stderr)
        return 1

    if args.json:
        print(json.dumps(payload, indent=2))
    else:
        print(format_summary(payload))

    return 0


if __name__ == "__main__":
    sys.exit(main())
