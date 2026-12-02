# Maintaining the build-aware s&box knowledge server

## Install and verify

Use one checkout with Node.js 22.13 or later, Git, and the .NET 10 SDK. `npm ci` restores dependencies and `npm run build` produces `dist/server-stdio.js` and both metadata tools. Register `node /absolute/path/to/sbox-knowledge-mcp/dist/server-stdio.js` as `sbox-knowledge` in each harness. Keep this separate from the engine's `sbox-cli` editor-control MCP.

For an existing installation, retain the upstream revision and a copy of the working `dist/` directory before upgrading. From the same checkout, run `npm test` to build and test `dist-candidate/`. Run `node tests/probe.mjs dist-candidate` against the selected real engine, then deploy the tested candidate to `dist/`. Verify `knowledge_status` and an exact query through each registered client. To roll back, stop the affected MCP sessions, restore the saved `dist/` directory, and reconnect.

## Select an installation

Set `SBOX_ENGINE_PATH` to an installation root or configured alias. The next choice is `installation` in the optional, ignored `knowledge.local.json`; `SBOX_KNOWLEDGE_CONFIG` selects another config file. Without either explicit selection, the server checks `FACEPUNCH_ENGINE`, Steam's library and app manifests for app `590830`, then a sole configured installation. `knowledge_status` shows candidates and the selected Steam branch. Each client can select a different installation while sharing the same cache.

```json
{
  "installation": "staging",
  "installations": {
    "staging": "C:/Program Files (x86)/Steam/steamapps/common/sbox",
    "local-source-build": "D:/Engine/sbox-public/game"
  },
  "steamLibraries": ["D:/SteamLibrary"]
}
```

Engine builds use `.version`, Steam's build ID and branch where available, and SHA-256 fingerprints for managed engine assemblies and adjacent XML. The extractor reads the PE and ECMA-335 metadata without loading engine assemblies as code. It takes `Sandbox.*.dll` and `Facepunch.ActionGraphs.dll` from `bin/managed`; `assemblyNames` adds explicitly named DLLs. Tool status attributes loaded editor version labels to the read-only `sbox-cli instance_status` response when a running instance is discoverable. It keeps installed fingerprints independent and queries work without an editor.

## Query and interpret results

| Tool | What it provides |
| --- | --- |
| `knowledge_status` | Selected and indexed builds, staleness, editor discovery, and independent source revisions. Set `includeBuilds: true` for retained IDs. |
| `refresh_knowledge` | Fingerprint the selected installation again or request an online refresh. Use `scope: "installed"`, `"online"`, or `"all"`. Poll status after a background request. |
| `lookup_api` | Exact installed signatures and XML entries. Supply `fullName` and a member name for overloads or its complete `M:` ID for one overload. Optional `assembly` disambiguates types and `build` selects a retained digest. |
| `api_availability` | Accessibility, editor reference scope, and sandbox evidence. Installed assembly-wide allow-list evidence does not certify a concrete C# usage. |
| `get_managed_source` | Pinned managed source by repository path or unambiguous filename. Supply `fullName` and `member` to resolve installed source-location attributes when present. |
| `diff_api` | Added, removed, changed, and obsolete symbols across retained builds. Set `fullName` to focus on a type. |

Exact sandbox outcomes can be supplied through a local `accessEvidence` JSON file referenced in `knowledge.local.json`. Record controlled results from the engine compiler for the exact context. The evidence must carry `buildId`, `compilerSha256` from `knowledge_status`, and a `symbols` map keyed by `assembly/XML-doc-ID`. Each value carries `outcome` (`allowed` or `denied`) and an `evidence` description. Evidence for another build is ignored. Public visibility and a broad allow-list entry remain separate from a confirmed compiler outcome. [Facepunch API whitelist](https://sbox.game/dev/doc/code/code-basics/api-whitelist)

## Refresh and recover

Install scans run at startup and about every 15 seconds in a long-lived session. File stamps trigger the slower fingerprint check. SQLite serializes writers, and readers see completed snapshots through an atomically replaced pointer. A failed refresh leaves the previous snapshot available with stale provenance. `SBOX_KNOWLEDGE_CACHE` overrides the ignored `.knowledge-cache` directory. Use a local filesystem that supports SQLite locking and atomic rename.

Official synchronization starts after initialization and checks about every six hours. `docs/sources.txt` supplies Markdown repositories and `examples/repos.txt` supplies Git examples. The automatic schema pipeline uses the official API download link; `schemaUrl` may specify an official HTTPS schema endpoint. Documentation, examples, and schema stay unmatched unless build correspondence is established. The engine source can match when its published Git revision resolves the installed release's commit hint. A matched managed revision still covers only available source, with no claims about unavailable native internals.

Set `SBOX_KNOWLEDGE_OFFLINE=1` to disable automatic downloads and remote model use. Installed queries, previously cached Git source and docs, and retained API comparisons continue to work. Keep engine binaries, `knowledge.local.json`, build outputs, and generated cache contents local. Update upstream with `git fetch upstream`, rebase or merge deliberately, then rerun staged verification before deploying the refreshed server.
