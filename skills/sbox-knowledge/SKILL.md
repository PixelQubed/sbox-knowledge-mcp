---
name: sbox-knowledge
description: Verify s&box API signatures, availability, source, and build differences when writing or diagnosing s&box code. Use for questions about installed engine APIs and version-specific behavior.
---

# Verify the installed s&box API

1. Call `sbox-knowledge` → `knowledge_status` before making API-dependent changes. Check the selected installation and whether its index is current.
2. Use `lookup_api` for exact installed signatures and overload IDs. Use `api_availability` for editor or gameplay context and inspect the evidence for sandbox access.
3. Use `get_managed_source` to check a pinned managed source revision. Keep unmatched documentation and source contextual. Use `diff_api` with two retained build IDs when investigating changes.

Use the engine's `sbox-cli` skill for live editor work. If the knowledge MCP is unavailable, check the XML documentation shipped alongside the installed managed assemblies.
