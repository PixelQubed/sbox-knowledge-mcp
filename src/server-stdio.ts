import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { existsSync } from "fs";
import { resolve } from "path";
import { createMcpServer, printTools, SERVER_NAME, SERVER_VERSION } from "./server-factory.js";

const INDEX_DIR = resolve(process.cwd(), "index");
const hasIndex = existsSync(resolve(INDEX_DIR, "index.json")) &&
  existsSync(resolve(INDEX_DIR, "types.json"));
const hasDocs = existsSync(resolve(INDEX_DIR, "docs.json"));

async function main() {
  const server = createMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);

  const divider = "─".repeat(52);
  console.error("");
  console.error(`  ${divider}`);
  console.error(`  ${SERVER_NAME}  v${SERVER_VERSION} (stdio)`);
  console.error(`  ${divider}`);
  console.error("");
  console.error("  Tools:");
  console.error(printTools());
  console.error("");

  if (!hasIndex || !hasDocs) {
    const missing: string[] = [];
    if (!hasIndex) missing.push("API index (run 'npm run pipeline')");
    if (!hasDocs) missing.push("docs index (run 'npm run build-docs')");
    console.error(`  WARNING: Missing: ${missing.join(", ")}`);
    console.error("");
  }

  console.error("  Codex (run):");
  console.error(`    codex mcp add sbox-knowledge -- node ${resolve(process.cwd(), "dist", "server-stdio.js")}`);
  console.error("");
  console.error("  Codex (~/.codex/config.toml):");
  console.error("    [mcp_servers.sbox-knowledge]");
  console.error(`    command = "node"`);
  console.error(`    args = ["${resolve(process.cwd(), "dist", "server-stdio.js").replace(/\\/g, "\\\\")}"]`);
  console.error("");
  console.error(`  ${divider}`);
  console.error("");
}

main().catch((err) => {
  console.error("Failed to start stdio server:", err);
  process.exit(1);
});
