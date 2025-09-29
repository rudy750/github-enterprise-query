# GitHub Enterprise Query Tool

A command-line tool to query GitHub Enterprise organizations and repositories using the GitHub GraphQL API. This tool provides both JavaScript (Node.js) and Python implementations to retrieve and display information about organizations and their repositories within a GitHub Enterprise.

## Features

- Query GitHub Enterprise organizations and their repositories
- Pagination support for both organizations and repositories
- Filter repositories by privacy level (PUBLIC, PRIVATE, INTERNAL)
- Flexible output formats (formatted summary or raw JSON)
- Environment variable and .env file support for configuration
- Cross-platform support with both Node.js and Python implementations

## Prerequisites

### For JavaScript Version
- Node.js 18+ (for built-in fetch API support)
- No additional dependencies required

### For Python Version
- Python 3.7+
- `requests` library: `pip install requests`

## Installation

1. Clone this repository:
   ```bash
   git clone https://github.com/rudy750/github-enterprise-query.git
   cd github-enterprise-query
   ```

2. For Python version, install dependencies:
   ```bash
   pip install requests
   ```

## Configuration

### Authentication

You need a GitHub Personal Access Token with appropriate permissions. You can provide it in three ways:

1. **Command line argument**: `--token YOUR_TOKEN`
2. **Environment variable**: `export GITHUB_TOKEN=YOUR_TOKEN`
3. **`.env` file**: Create a `.env` file with:
   ```
   GITHUB_TOKEN=YOUR_TOKEN
   ```

### Required Token Permissions

Your GitHub token needs the following scopes:
- `read:enterprise` - to read enterprise information
- `read:org` - to read organization information
- `repo` or `public_repo` - to read repository information (depending on privacy levels you want to query)

## Usage

### JavaScript Version

```bash
node query_enterprise_orgs.js <enterpriseSlug> [options]
```

### Python Version

```bash
python query_enterprise_orgs.py <enterpriseSlug> [options]
```

### Command Line Options

| Option | Description | Default |
|--------|-------------|---------|
| `--orgs-first <number>` | Organizations per page | 50 |
| `--orgs-after <cursor>` | Cursor for organization pagination | null |
| `--repos-first <number>` | Repositories per organization | 50 |
| `--repo-privacy <value>` | Filter by privacy: PUBLIC, PRIVATE, or INTERNAL | null (all) |
| `--endpoint <url>` | GraphQL endpoint | https://api.github.com/graphql |
| `--token <value>` | GitHub token | Uses GITHUB_TOKEN env var |
| `--json` | Print raw JSON response | false (formatted output) |
| `-h, --help` | Show help message | - |

### Examples

#### Basic Usage

Query all organizations in an enterprise:
```bash
# JavaScript
node query_enterprise_orgs.js my-enterprise-slug

# Python  
python query_enterprise_orgs.py my-enterprise-slug
```

#### Filter by Repository Privacy

Query only public repositories:
```bash
node query_enterprise_orgs.js my-enterprise-slug --repo-privacy PUBLIC
```

Query only private repositories:
```bash
python query_enterprise_orgs.py my-enterprise-slug --repo-privacy PRIVATE
```

#### Pagination

Get more organizations per page:
```bash
node query_enterprise_orgs.js my-enterprise-slug --orgs-first 100
```

Continue from a specific cursor:
```bash
python query_enterprise_orgs.py my-enterprise-slug --orgs-after "Y3Vyc29yOnYyOpK5MjAyMy0wMS0wMVQwMDowMDowMFo="
```

#### Raw JSON Output

Get the raw GraphQL response:
```bash
node query_enterprise_orgs.js my-enterprise-slug --json
```

#### Custom Endpoint

Query a GitHub Enterprise Server installation:
```bash
python query_enterprise_orgs.py my-enterprise-slug --endpoint https://my-github-enterprise.com/api/graphql
```

## Output Format

### Formatted Summary (Default)

```
Enterprise: My Enterprise (my-enterprise-slug)
Organizations returned: 3 of 15
Org pagination: hasNextPage=true endCursor=Y3Vyc29yOnYyOpK5MjAyMy0wMS0wMVQwMDowMDowMFo=
- Organization: org1 (Organization One)
  Description: This is the first organization
  URL: https://github.com/org1
  Created At: 2023-01-01T00:00:00Z
  Repositories returned: 5 of 25
  Repo pagination: hasNextPage=true endCursor=Y3Vyc29yOnYyOpK5MjAyMy0wMS0wMVQwMDowMDowMFo=
    · repo1
    · repo2
    · repo3
    · repo4
    · repo5
```

### JSON Output (--json flag)

Returns the complete GraphQL response in JSON format for programmatic processing.

## GraphQL Query

The tool uses the following GraphQL query:

```graphql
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
```

## Error Handling

The tool handles various error conditions:
- Missing or invalid GitHub token
- Network connectivity issues
- GraphQL API errors
- Invalid command line arguments
- Missing dependencies (Python version)

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature-name`
3. Make your changes
4. Add tests if applicable
5. Commit your changes: `git commit -am 'Add some feature'`
6. Push to the branch: `git push origin feature-name`
7. Create a Pull Request

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Support

If you encounter any issues or have questions:
1. Check the [Issues](https://github.com/rudy750/github-enterprise-query/issues) page
2. Create a new issue if your problem isn't already reported
3. Provide detailed information about your environment and the error you're experiencing