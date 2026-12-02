import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { configuration, discover, type Installation } from "./engine.js";
import { snapshotForInstallation, type Build } from "./installed.js";
import { smokeSignature } from "./queries.js";

export interface SmokeRequest { fullName: string; member?: string; assembly?: string; engines?: string[] }
interface Job { name: string; installation?: Installation }
type Result = ReturnType<typeof smokeSignature> & { engine: string; build: Omit<Build, "fingerprints"> & { fingerprintCount: number }; path: string };
type Missing = { engine: string; status: "unavailable"; error: string; path?: string };

function pickJobs(engines?: string[]): Job[] {
  const found = discover().installations;
  const failures = Object.keys(configuration().installations ?? {}).filter(name => !found.some(installation => installation.aliases.includes(name)));
  if (!engines?.length) return [...found.map(installation => ({ name: installation.aliases[0] ?? installation.path, installation })), ...failures.map(name => ({ name }))];
  return [...new Set(engines)].map(name => ({ name, installation: found.find(i => i.aliases.includes(name) || i.path === name) }));
}

export async function smokeApi(request: SmokeRequest) {
  const jobs = pickJobs(request.engines);
  const outcomes: (Result | Missing)[] = [];
  for (let i = 0; i < jobs.length; i += 2) {
    outcomes.push(...await Promise.all(jobs.slice(i, i + 2).map(async ({ name, installation }): Promise<Result | Missing> => {
      if (!installation) return { engine: name, status: "unavailable", error: "No usable installation for this name. Check the configured engine path." };
      try {
        const snapshot = await snapshotForInstallation(installation);
        const { fingerprints, ...build } = snapshot.build;
        return { engine: name, path: installation.path, build: { ...build, fingerprintCount: Object.keys(fingerprints).length },
          ...smokeSignature(snapshot, request.fullName, request.member, request.assembly) };
      } catch (error) {
        return { engine: name, status: "unavailable", path: installation.path, error: (error as Error).message };
      }
    })));
  }
  const verified = outcomes.filter(result => result.status !== "unavailable");
  const builds = new Set(verified.map(result => result.build.id));
  const signatures = new Set(verified.map(result => result.status === "present" ? `${result.status}:${result.signature}` : result.status));
  const complete = outcomes.length > 0 && outcomes.length === verified.length;
  return { scope: "installed API metadata", fullName: request.fullName, member: request.member,
    verdict: signatures.size > 1 ? "differences-found" : complete && builds.size > 1 ? "consistent" : "insufficient-coverage",
    complete, distinctBuilds: builds.size, outcomes,
    runtime: "For behavioral parity, run the same controlled reproduction separately on each available build. These checks read metadata without launching the editor." };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const { values } = parseArgs({ options: { type: { type: "string" }, member: { type: "string" },
      assembly: { type: "string" }, engine: { type: "string", multiple: true } } });
    if (!values.type) throw new Error("Usage: npm run smoke:api -- --type Sandbox.Rigidbody [--engine release --engine staging]");
    const report = await smokeApi({ fullName: values.type, member: values.member, assembly: values.assembly, engines: values.engine });
    console.log(JSON.stringify(report, null, 2));
    if (report.verdict === "differences-found") process.exitCode = 1;
    else if (report.verdict === "insufficient-coverage" || !report.complete) process.exitCode = 2;
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 2;
  }
}
