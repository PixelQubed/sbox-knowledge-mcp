# sbox-knowledge-mcp

MCP server that serves s&box engine knowledge to AI agents. It indexes the full s&box API schema (types, methods, properties, attributes, docs), the Facepunch sbox-docs markdown documentation, and example repos — then serves them over MCP.

## Quick Start

```bash
# Install dependencies
npm install
npx playwright install chromium   # for scraping sbox.game source pages

# One-shot setup: build API index + docs index + clone example repos, then start server
npm run setup

# Or set up once, then start the server on demand
npm run setup -- --skip-index --skip-repos --skip-docs
npm start                          # HTTP server on port 3099
```

## Transports

**HTTP (Streamable)** — default. Supports multiple concurrent clients and reconnects.

```
http://localhost:3099/mcp
```

**STDIO** — alternative transport:

```bash
npm run start:stdio
```

## Client Setup

### opencode

`.opencode/config.json`:

```json
{
  "mcpServers": {
    "sbox-knowledge": { "url": "http://localhost:3099/mcp" }
  }
}
```

### OpenAI Codex

Codex supports both STDIO and Streamable HTTP, and reads the server's `instructions` field (configured in `src/server-factory.ts`).

```bash
# Streamable HTTP
codex mcp add sbox-knowledge -- http://localhost:3099/mcp

# or STDIO
codex mcp add sbox-knowledge -- node <path-to-repo>/dist/server-stdio.js
```

`~/.codex/config.toml` equivalent:

```toml
[mcp_servers.sbox-knowledge]
url = "http://localhost:3099/mcp"
```

### Claude Desktop

`claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "sbox-knowledge": { "url": "http://localhost:3099/mcp" }
  }
}
```

## Tools

| Tool | Description |
|------|-------------|
| `search_api` | Two-pass search (lunr keyword → optional semantic re-rank) across API types/methods/properties |
| `get_type` | Complete type info: base type, members, attributes, docs |
| `find_usages` | Everywhere a type is referenced in the API |
| `find_by_attribute` | Members with a specific attribute (e.g. `[Rpc]`, `[ConVar]`) |
| `search_docs` | Full-text search over the sbox-docs markdown, filterable by `source`/`category` |
| `get_doc` | Full content of a docs page by path |
| `get_examples` | Curated examples, or `topic: "repos"` to list example repos |
| `get_sbox_source` | Scrape source from a sbox.game platform repo (Playwright) |

## Doc Sources

`sbox-docs` and any extra doc repos are listed in `docs/sources.txt`:

```
# name|clone-url|subdir
sbox-docs|https://github.com/Facepunch/sbox-docs|docs
shaders|https://github.com/wheatleymf/shaders|
```

Both markdown (`.md`) and HTML (`.html`) docs are supported. Rebuild after editing:

```bash
npm run build-docs
```

## Project Structure

```
src/
  server.ts              HTTP server (Streamable HTTP transport)
  server-stdio.ts        STDIO transport
  server-factory.ts      Shared McpServer setup + Codex instructions
  tools/tools.ts         Tool implementations
  index/
    schema.ts            TypeScript types
    loader.ts            API index loading
    search.ts            lunr + semantic search for API
    docs-search.ts       lunr search for docs
  docs/
    sources.txt          Doc repo config
pipeline/
  SboxKnowledgePipeline/   .NET index builder (Facepunch.AssemblySchema)
index/                     Generated index files (gitignored)
examples/                  Curated example files
```

## Building the Index

`npm run setup` runs four steps:

1. **API index** — downloads the latest `api.json` from sbox.game, deserializes with Facepunch.AssemblySchema, outputs `index/index.json` (search index) + `index/types.json` (full types)
2. **Example repos** — clones GitHub repos and scrapes sbox.game file trees from `examples/repos.txt`
3. **Doc sources** — clones repos in `docs/sources.txt` and builds `index/docs.json`
4. **Start server**

Skip individual steps with `--skip-index`, `--skip-repos`, `--skip-docs`.
