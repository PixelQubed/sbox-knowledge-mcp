import { execSync } from "child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const pipelineProj = resolve(rootDir, "pipeline/SboxKnowledgePipeline");
const indexDir = resolve(rootDir, "index");
const metaPath = resolve(indexDir, ".api-meta.json");

interface ApiMeta {
  url: string;
  etag?: string | null;
  lastModified?: string | null;
  contentLength?: string | null;
  updatedAt?: string;
}

async function fetchRemoteMeta(url: string): Promise<ApiMeta | null> {
  try {
    const res = await fetch(url, {
      method: "HEAD",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    return {
      url,
      etag: res.headers.get("etag"),
      lastModified: res.headers.get("last-modified"),
      contentLength: res.headers.get("content-length"),
    };
  } catch {
    return null;
  }
}

function isUpToDate(saved: ApiMeta, remote: ApiMeta): boolean {
  if (remote.etag && saved.etag) {
    return remote.etag === saved.etag;
  }
  if (remote.lastModified && saved.lastModified) {
    return (
      remote.lastModified === saved.lastModified &&
      (!remote.contentLength ||
        !saved.contentLength ||
        remote.contentLength === saved.contentLength)
    );
  }
  if (
    !remote.etag &&
    !remote.lastModified &&
    remote.url === saved.url &&
    remote.contentLength &&
    saved.contentLength === remote.contentLength
  ) {
    return true;
  }
  return false;
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  let apiUrl = args.find((a) => !a.startsWith("-"));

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

  const hasExistingIndex =
    existsSync(resolve(indexDir, "index.json")) &&
    existsSync(resolve(indexDir, "types.json"));

  const remoteMeta = apiUrl ? await fetchRemoteMeta(apiUrl) : null;

  if (!force && hasExistingIndex && existsSync(metaPath) && remoteMeta) {
    try {
      const savedMeta = JSON.parse(readFileSync(metaPath, "utf-8")) as ApiMeta;
      if (isUpToDate(savedMeta, remoteMeta)) {
        console.log("s&box API is already up to date. Skipping pipeline.");
        return;
      }
      console.log("New s&box API version detected. Rebuilding index...");
    } catch {
      // Ignore malformed metadata and rebuild
    }
  }

  // If we still don't have a URL, run the pipeline without args (it'll fall back to common URLs)
  const dotnetArgs = apiUrl ? `run --project "${pipelineProj}" -- "${apiUrl}"` : `run --project "${pipelineProj}"`;

  console.log(`Running: dotnet ${dotnetArgs}`);
  execSync(`dotnet ${dotnetArgs}`, {
    stdio: "inherit",
    cwd: rootDir,
  });

  if (remoteMeta || apiUrl) {
    mkdirSync(indexDir, { recursive: true });
    const metaToSave: ApiMeta = {
      ...(remoteMeta ?? { url: apiUrl! }),
      updatedAt: new Date().toISOString(),
    };
    writeFileSync(metaPath, JSON.stringify(metaToSave, null, 2));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
