# sbox-knowledge-mcp

MCP server that serves s&box engine API knowledge to AI agents. Queries the full s&box API schema (types, methods, properties, attributes, docs) via a searchable index built from the official api.json.

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Build the index from the latest api.json
#    Visit https://sbox.game/api/schema, download api.json, then:
dotnet run --project pipeline/SboxKnowledgePipeline -- <path-to-api.json>

# 3. Build the MCP server
npm run build

# 4. Add to your MCP client (e.g. Claude Desktop, opencode)
#    Command: node dist/server.js
#    Working directory: <path-to-this-repo>
```

## Tools

| Tool | Description |
|------|-------------|
| `search_api` | Full-text search across types, methods, properties, fields, and constructors |
| `get_type` | Get complete type info including base type, members, attributes, and docs |
| `find_usages` | Find everywhere a type is used (return types, params, properties, fields, subclasses) |
| `find_by_attribute` | Find all members decorated with a specific attribute (e.g. `[Rpc]`, `[ConVar]`) |
| `get_examples` | Get curated usage examples from the `examples/` directory |

## Project Structure

```
src/
  server.ts          MCP server entry point
  tools/tools.ts     Tool implementations
  index/
    schema.ts        TypeScript types for the index
    loader.ts         Index loading and search
pipeline/
  SboxKnowledgePipeline/   .NET index builder (uses Facepunch.AssemblySchema)
index/                     Generated index files (gitignored)
examples/                  Curated example markdown files
```

## Building the Index

The pipeline downloads/reads the api.json, deserializes it using Facepunch.AssemblySchema, rebuilds type relations, strips non-public members, and outputs two files:

- `index/index.json` — Search-optimized index (type entries, search tokens, attribute index)
- `index/types.json` — Full type definitions with all public members and docs

```bash
dotnet run --project pipeline/SboxKnowledgePipeline
```
