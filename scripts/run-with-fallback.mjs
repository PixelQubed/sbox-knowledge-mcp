import { spawnSync } from "child_process";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");

const mode = process.argv[2];
const extraArgs = process.argv.slice(3);

if (mode !== "build" && mode !== "setup") {
  console.error(`Usage: node scripts/run-with-fallback.mjs <build|setup> [args...]`);
  process.exit(1);
}

const npmArgs =
  mode === "build"
    ? ["run", "build:raw"]
    : extraArgs.length > 0
      ? ["run", "setup:raw", "--", ...extraArgs]
      : ["run", "setup:raw"];

const initial = spawnSync("npm", npmArgs, {
  cwd: rootDir,
  stdio: "inherit",
  shell: true,
});

if (initial.status === 0) {
  process.exit(0);
}

if (
  process.platform === "win32" &&
  process.env.SBOX_SETUP_BOOTSTRAPPING !== "1"
) {
  console.error(
    `\n'npm run ${mode}' failed (exit code ${initial.status ?? 1}). Auto-running Windows setup.ps1 to install missing tools/dependencies...\n`
  );

  const psArgs = [];
  if (mode === "build") {
    psArgs.push("-SkipIndex", "-SkipRepos", "-SkipDocs", "-SkipPlaywright");
  } else {
    if (extraArgs.includes("--skip-index")) psArgs.push("-SkipIndex");
    if (extraArgs.includes("--skip-repos")) psArgs.push("-SkipRepos");
    if (extraArgs.includes("--skip-docs")) psArgs.push("-SkipDocs");
    if (extraArgs.includes("--http")) psArgs.push("-Http");
  }

  const setupScript = resolve(rootDir, "setup.ps1");
  const fallback = spawnSync(
    "powershell",
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", setupScript, ...psArgs],
    {
      cwd: rootDir,
      stdio: "inherit",
      env: { ...process.env, SBOX_SETUP_BOOTSTRAPPING: "1" },
    }
  );

  process.exit(fallback.status ?? 1);
}

process.exit(initial.status ?? 1);
