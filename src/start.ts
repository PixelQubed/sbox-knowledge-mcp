import { execSync, spawn } from "child_process";
import { existsSync, readFileSync, mkdirSync, writeFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const indexDir = resolve(rootDir, "index");
const reposFile = resolve(rootDir, "examples", "repos.txt");

async function main() {
  const args = process.argv.slice(2);
  const skipIndex = args.includes("--skip-index");
  const skipRepos = args.includes("--skip-repos");
  const skipDocs = args.includes("--skip-docs");

  console.log("=== sbox-knowledge-mcp ===\n");

  // Step 1: Build the API index
  if (!skipIndex) {
    console.log("[1/4] Building API index...");
    try {
      execSync("npx tsx src/run-pipeline.ts", {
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
      const repoName = repoUrl.split("/").slice(-1)[0];
      const repoPath = resolve(reposDir, repoName);

      if (existsSync(repoPath)) {
        console.log(`  [skip] ${repoName} (already cloned)`);
        continue;
      }

      console.log(`  git clone ${repoUrl} -> repos/${repoName}`);
      try {
        execSync(`git clone --depth 1 "${repoUrl}" "${repoPath}"`, {
          cwd: rootDir,
          stdio: "pipe",
          timeout: 120000,
        });
      } catch (e: any) {
        console.error(`  Failed to clone ${repoName}: ${e.stderr?.toString().trim()}`);
      }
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
          try {
            execSync(`git clone --depth 1 "${source.url}" "${dir}"`, {
              cwd: rootDir,
              stdio: "pipe",
              timeout: 120000,
            });
          } catch (e: any) {
            console.error(`  Failed to clone ${source.name}: ${e.stderr?.toString().trim() || e.message}`);
          }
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

  // Step 4: Start the MCP server
  console.log("[4/4] Starting MCP server...\n");
  const server = spawn("node", ["dist/server.js"], {
    cwd: rootDir,
    stdio: "inherit",
  });

  process.on("SIGINT", () => server.kill());
  process.on("SIGTERM", () => server.kill());
  await new Promise(() => {}); // wait forever
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
