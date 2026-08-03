import { execSync } from "child_process";
import { existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const pipelineProj = resolve(rootDir, "pipeline/SboxKnowledgePipeline");

async function main() {
  const args = process.argv.slice(2);

  let apiUrl = args[0];
  if (!apiUrl) {
    console.log("Fetching download link from sbox.game/api/schema...");
    try {
      const url = execSync(`npx tsx "${resolve(__dirname, 'fetch-link.ts')}"`, {
        encoding: "utf-8",
        timeout: 60000,
        cwd: rootDir,
      }).trim();
      if (url && url.startsWith("http")) {
        apiUrl = url;
        console.log(`Found: ${apiUrl}`);
      }
    } catch (e: any) {
      console.error("Failed to fetch link automatically:", e.stderr || e.message);
    }
  }

  // If we still don't have a URL, run the pipeline without args (it'll fall back to common URLs)
  const dotnetArgs = apiUrl ? `run --project "${pipelineProj}" -- "${apiUrl}"` : `run --project "${pipelineProj}"`;

  console.log(`Running: dotnet ${dotnetArgs}`);
  execSync(`dotnet ${dotnetArgs}`, {
    stdio: "inherit",
    cwd: rootDir,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
