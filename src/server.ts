import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { existsSync } from "fs";
import { resolve } from "path";
import { randomUUID } from "crypto";
import { networkInterfaces } from "os";
import { createServer, IncomingMessage, ServerResponse } from "http";
import { tools, handleToolCall } from "./tools/tools.js";

const PORT = parseInt(process.env.PORT || "3099");
const INDEX_DIR = resolve(process.cwd(), "index");
const hasIndex = existsSync(resolve(INDEX_DIR, "index.json")) &&
  existsSync(resolve(INDEX_DIR, "types.json"));
const hasDocs = existsSync(resolve(INDEX_DIR, "docs.json"));

const server = new McpServer({
  name: "sbox-knowledge-mcp",
  version: "1.0.0",
  description:
    "Serves s&box engine API knowledge to AI agents. Query types, methods, " +
    "properties, attributes, and usage examples from the s&box API schema.",
});

for (const [name, def] of Object.entries(tools)) {
  (server as any).tool(name, def.description, def.inputSchema, async (args: any) => {
    try {
      const result = await handleToolCall(name as any, args);
      return { content: [{ type: "text", text: result }] };
    } catch (err: any) {
      console.error(`Tool '${name}' error:`, err.message || err);
      return { content: [{ type: "text", text: `Error: ${err.message || err}` }], isError: true };
    }
  });
}

function getLocalIps(): string[] {
  const ips: string[] = [];
  const nets = networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] ?? []) {
      if (net.family === "IPv4" && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

async function main() {
  // The transport handles ALL sessions/requests internally. We connect the
  // server to it exactly once; each HTTP request is then multiplexed to the
  // correct session by the transport, so multiple clients (and reconnects)
  // can be active at the same time.
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: () => randomUUID(),
  });

  const httpServer = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const method = req.method ?? "GET";
    const url = req.url ?? "/";
    console.error(`${method} ${url}`);

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, Mcp-Session-Id");

    if (method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    try {
      await transport.handleRequest(req, res);
    } catch (err: any) {
      console.error(`Request error (${method} ${url}): ${err.message}`);
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end(err.message);
      } else {
        res.destroy();
      }
    }
  });

  await new Promise<void>((resolve) => httpServer.listen(PORT, "0.0.0.0", resolve));
  await server.connect(transport);

  const divider = "─".repeat(52);
  const ips = getLocalIps();

  console.error("");
  console.error(`  ${divider}`);
  console.error(`  sbox-knowledge-mcp  v1.0.0`);
  console.error(`  ${divider}`);
  console.error("");
  console.error(`  Listening on port ${PORT}`);
  console.error("");
  console.error("  Tools:");
  for (const [name, def] of Object.entries(tools)) {
    const desc = def.description.split(". ")[0] + ".";
    console.error(`    ${name.padEnd(22)} ${desc}`);
  }
  console.error("");

  const missing: string[] = [];
  if (!hasIndex) missing.push("API index (run 'npm run pipeline')");
  if (!hasDocs) missing.push("docs index (run 'npm run build-docs')");
  if (missing.length) {
    console.error(`  WARNING: Missing: ${missing.join(", ")}`);
    console.error("");
  }

  console.error("  Connect via:");
  console.error(`    http://localhost:${PORT}/mcp`);
  for (const ip of ips) {
    console.error(`    http://${ip}:${PORT}/mcp`);
  }
  console.error("");
  console.error("  opencode (.opencode/config.json):");
  console.error('    "mcpServers": {');
  console.error('      "sbox-knowledge": {');
  console.error(`        "url": "http://localhost:${PORT}/mcp"`);
  console.error("      }");
  console.error("    }");
  console.error("");
  console.error(`  ${divider}`);
  console.error("");
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
