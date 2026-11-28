import { execSync, spawn } from "child_process";
import { existsSync, readFileSync, mkdirSync, writeFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const indexDir = resolve(rootDir, "index");
const reposFile = resolve(rootDir, "examples", "repos.txt");

const gitEnv = {
  ...process.env,
  GIT_TERMINAL_PROMPT: "0",
  GCM_INTERACTIVE: "never",
};

function isInaccessibleRepoError(msg: string): boolean {
  return /repository not found|authentication failed|could not read username|terminal prompts disabled|returned error: (401|403|404)|fatal: repository .* not found/i.test(
    msg
  );
}

function removeEntryFromFile(
  filePath: string,
  matchLine: (trimmedLine: string) => boolean
): void {
  const raw = readFileSync(filePath, "utf-8");
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const trailingNewline = raw.endsWith("\n");
  const filtered = raw
    .split(/\r?\n/)
    .filter((line, idx, arr) => {
      if (idx === arr.length - 1 && line === "" && trailingNewline) return false;
      return !matchLine(line.trim());
    });
  writeFileSync(
    filePath,
    filtered.join(eol) + (trailingNewline && filtered.length > 0 ? eol : "")
  );
}

interface GitHubTreeTarget {
  cloneUrl: string;
  branch: string;
  subpath: string;
  folderName: string;
}

function parseGitHubTreeUrl(url: string): GitHubTreeTarget | null {
  const match = url.match(
    /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/tree\/([^/]+)\/(.+?)\/?$/
  );
  if (!match) return null;
  const [, owner, repo, branch, subpath] = match;
  const cleanSubpath = subpath.replace(/\/+$/, "");
  const folderName = cleanSubpath.split("/").pop() || repo;
  return {
    cloneUrl: `https://github.com/${owner}/${repo}`,
    branch,
    subpath: cleanSubpath,
    folderName,
  };
}

function clonePublicRepo(
  repoUrl: string,
  destPath: string,
  label: string,
  listFile: string,
  listFileLabel: string,
  matchLine: (trimmedLine: string) => boolean
): void {
  const tree = parseGitHubTreeUrl(repoUrl);
  try {
    if (tree) {
      execSync(
        `git -c credential.helper= clone --depth 1 --filter=blob:none --sparse --branch "${tree.branch}" "${tree.cloneUrl}" "${destPath}"`,
        {
          cwd: rootDir,
          stdio: "pipe",
          timeout: 120000,
          env: gitEnv,
        }
      );
      execSync(`git -C "${destPath}" sparse-checkout set "${tree.subpath}"`, {
        cwd: rootDir,
        stdio: "pipe",
        timeout: 120000,
        env: gitEnv,
      });
    } else {
      execSync(`git -c credential.helper= clone --depth 1 "${repoUrl}" "${destPath}"`, {
        cwd: rootDir,
        stdio: "pipe",
        timeout: 120000,
        env: gitEnv,
      });
    }
  } catch (e: any) {
    const errMsg = e.stderr?.toString().trim() || e.message || "";
    if (isInaccessibleRepoError(errMsg)) {
      removeEntryFromFile(listFile, matchLine);
      console.warn(
        `  [removed] ${label} (private, deleted, or renamed — removed from ${listFileLabel})`
      );
    } else {
      console.error(`  Failed to clone ${label}: ${errMsg}`);
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  const skipIndex = args.includes("--skip-index");
  const skipRepos = args.includes("--skip-repos");
  const skipDocs = args.includes("--skip-docs");
  const startHttp = args.includes("--http");
  const forceIndex = args.includes("--force");

  console.log("=== sbox-knowledge-mcp ===\n");

  // Step 1: Build the API index
  if (!skipIndex) {
    console.log("[1/4] Building API index...");
    try {
      const pipelineCmd = forceIndex
        ? "npx tsx src/run-pipeline.ts --force"
        : "npx tsx src/run-pipeline.ts";
      execSync(pipelineCmd, {
        cwd: rootDir,
        stdio: "inherit",
        timeout: 300000,
      });
    } catch {
      console.error("Pipeline failed, but continuing with server...\n");
    }
  } else {
    console.log("[1/4] Skipping index build (--skip-index).\n");
  }

  // Step 2: Clone example repos
  if (!skipRepos && existsSync(reposFile)) {
    console.log("[2/4] Setting up example repos...");
    const reposDir = resolve(rootDir, "repos");
    mkdirSync(reposDir, { recursive: true });

    const lines = readFileSync(reposFile, "utf-8")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));

    const githubRepos = lines.filter((l) => l.startsWith("https://github.com/"));
    const sboxRepos = lines.filter((l) => l.includes("sbox.game/"));

    for (const repoUrl of githubRepos) {
      const repoName =
        parseGitHubTreeUrl(repoUrl)?.folderName ?? repoUrl.split("/").slice(-1)[0];
      const repoPath = resolve(reposDir, repoName);

      if (existsSync(repoPath)) {
        console.log(`  [skip] ${repoName} (already cloned)`);
        continue;
      }

      console.log(`  git clone ${repoUrl} -> repos/${repoName}`);
      clonePublicRepo(
        repoUrl,
        repoPath,
        repoName,
        reposFile,
        "examples/repos.txt",
        (l) => l === repoUrl
      );
    }

    for (const url of sboxRepos) {
      const projectName = url.split("/").slice(-2, -1)[0] || "unknown";
      const projectDir = resolve(reposDir, projectName);
      const fileListPath = resolve(projectDir, "file-list.md");

      mkdirSync(projectDir, { recursive: true });

      if (existsSync(fileListPath)) {
        console.log(`  [cached] sbox:${projectName} (file list already saved)`);
        continue;
      }

      console.log(`  scraping sbox:${projectName} file tree...`);
      const scriptPath = resolve(rootDir, "src/tools/scrape-sbox-source.ts");
      try {
        const output = execSync(
          `npx tsx "${scriptPath}" "${url}"`,
          { cwd: rootDir, encoding: "utf-8", timeout: 120000, maxBuffer: 10 * 1024 * 1024 }
        );

        // Extract file paths from the listing output
        const files = output
          .split("\n")
          .filter((l) => l.match(/\.(cs|razor|xaml|json|scss|css|html|md)$/))
          .map((l) => l.replace(/^- /, "").trim());

        // Write the full listing
        const fullListing = `# ${projectName}\n## Source: ${url}\n\n${files.length} source files\n\n${files.map((f) => `- ${f}`).join("\n")}\n`;
        writeFileSync(fileListPath, fullListing);
        console.log(`  saved ${files.length} files to repos/${projectName}/file-list.md`);
      } catch (e: any) {
        console.error(`  Failed to scrape ${projectName}: ${e.stderr?.toString().trim() || e.message}`);
      }
    }

    console.log();
  } else {
    console.log("[2/4] Skipping repo setup.\n");
  }

  // Step 3: Clone doc sources and build the docs index
  if (!skipDocs) {
    console.log("[3/4] Setting up doc sources...");
    const sourcesFile = resolve(rootDir, "docs", "sources.txt");
    mkdirSync(resolve(rootDir, "docs"), { recursive: true });

    if (existsSync(sourcesFile)) {
      const sources = readFileSync(sourcesFile, "utf-8")
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("#"))
        .map((l) => {
          const [name, url, subdir] = l.split("|").map((s) => s.trim());
          return { name, url, subdir };
        })
        .filter((s) => s.name && s.url);

      for (const source of sources) {
        const dir = resolve(rootDir, "docs", source.name);
        if (!existsSync(dir)) {
          console.log(`  git clone ${source.url} → docs/${source.name}`);
          clonePublicRepo(
            source.url,
            dir,
            source.name,
            sourcesFile,
            "docs/sources.txt",
            (l) => l.split("|")[1]?.trim() === source.url
          );
        } else {
          console.log(`  ${source.name} already cloned`);
        }
      }
    }

    try {
      execSync("npx tsx src/docs/build-docs-index.ts", {
        cwd: rootDir,
        stdio: "inherit",
        timeout: 60000,
      });
    } catch (e: any) {
      console.error(`  Failed to build docs index: ${e.message}`);
    }
    console.log();
  } else {
    console.log("[3/4] Skipping docs setup (--skip-docs).\n");
  }

  // Step 4: Build or start the MCP server
  if (startHttp) {
    console.log("[4/4] Starting HTTP MCP server...\n");
    const server = spawn("node", ["dist/server.js"], {
      cwd: rootDir,
      stdio: "inherit",
    });

    process.on("SIGINT", () => server.kill());
    process.on("SIGTERM", () => server.kill());
    await new Promise(() => {}); // wait forever
  } else {
    console.log("[4/4] Building STDIO MCP server...\n");
    execSync("npm run build", { cwd: rootDir, stdio: "inherit" });
    const stdioEntry = resolve(rootDir, "dist", "server-stdio.js").replace(/\\/g, "/");
    const divider = "=".repeat(64);
    console.log(`\n${divider}`);
    console.log("  Setup complete! Add sbox-knowledge (STDIO) to your agent:");
    console.log("  Tip: Prefer project-scoped config so it only activates in s&box projects.");
    console.log(divider);
    console.log("\n1) Cursor (.cursor/mcp.json) / opencode (.opencode/config.json) /");
    console.log("   Claude Desktop (claude_desktop_config.json) / Antigravity (mcp_config.json):\n");
    console.log(
      JSON.stringify(
        {
          mcpServers: {
            "sbox-knowledge": {
              command: "node",
              args: [stdioEntry],
            },
          },
        },
        null,
        2
      )
    );
    console.log("\n2) Claude Code (CLI):");
    console.log(`   claude mcp add sbox-knowledge -- node "${stdioEntry}"`);
    console.log("\n3) OpenAI Codex (CLI):");
    console.log(`   codex mcp add sbox-knowledge -- node "${stdioEntry}"`);
    console.log("\n   Or in ~/.codex/config.toml:");
    console.log("   [mcp_servers.sbox-knowledge]");
    console.log('   command = "node"');
    console.log(`   args = ["${stdioEntry}"]`);
    console.log(`\n${divider}\n`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
