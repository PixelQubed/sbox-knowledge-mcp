import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "fs";
import { resolve, join, dirname } from "path";
import { fileURLToPath } from "url";
import type { DocEntry, DocSection, DocsIndex } from "../index/schema.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..", "..");
const docsRoot = resolve(rootDir, "docs", "sbox-docs", "docs");
const outputPath = resolve(rootDir, "index", "docs.json");

function parseFrontmatter(content: string): {
  frontmatter: Record<string, string>;
  body: string;
} {
  const frontmatter: Record<string, string> = {};
  let body = content;

  const m = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (m) {
    const fm = m[1];
    for (const line of fm.split("\n")) {
      const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
      if (kv) frontmatter[kv[1].trim()] = kv[2].trim().replace(/^["']|["']$/g, "");
    }
    body = content.slice(m[0].length);
  }
  return { frontmatter, body };
}

function splitSections(title: string, body: string): DocSection[] {
  // Split on headings (## or ###), keep the intro (before first heading) as its own section
  const lines = body.split("\n");
  const sections: DocSection[] = [];
  let currentHeading = title;
  let currentLines: string[] = [];

  const flush = () => {
    const content = currentLines.join("\n").trim();
    if (content) {
      sections.push({ heading: currentHeading, content });
    }
    currentLines = [];
  };

  for (const line of lines) {
    const hm = line.match(/^#{1,4}\s+([^\r\n]+)/);
    if (hm) {
      flush();
      currentHeading = hm[1].trim();
    } else {
      currentLines.push(line);
    }
  }
  flush();

  if (sections.length === 0) {
    sections.push({ heading: title, content: body.trim() });
  }
  return sections;
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...walk(full));
    } else if (entry.endsWith(".md")) {
      out.push(full);
    }
  }
  return out;
}

function main() {
  if (!existsSync(docsRoot)) {
    console.error(
      `sbox-docs not found at ${docsRoot}. Clone it first:\n  git clone --depth 1 https://github.com/Facepunch/sbox-docs docs/sbox-docs`
    );
    process.exit(1);
  }

  const mdFiles = walk(docsRoot).filter((f) => !f.includes("node_modules"));
  const docs: DocEntry[] = [];
  let sectionCount = 0;

  for (const file of mdFiles) {
    const rel = file.replace(docsRoot + "\\", "").replace(docsRoot + "/", "");
    const id = rel.replace(/\.md$/, "").replace(/\\/g, "/");
    const category = id.split("/")[0] ?? "";

    const raw = readFileSync(file, "utf-8");
    const { frontmatter, body } = parseFrontmatter(raw);

    // Title: frontmatter title > first H1 > filename
    let title = frontmatter.title ?? "";
    if (!title) {
      const h1 = body.match(/^#\s+(.+)$/m);
      title = h1 ? h1[1].trim() : id.split("/").pop() ?? id;
    }

    const sections = splitSections(title, body);
    sectionCount += sections.length;

    docs.push({
      id,
      title,
      category,
      path: rel.replace(/\\/g, "/"),
      icon: frontmatter.icon,
      sections,
    });
  }

  docs.sort((a, b) => a.id.localeCompare(b.id));

  const index: DocsIndex = {
    version: "1.0.0",
    builtAt: new Date().toISOString(),
    source: "https://github.com/Facepunch/sbox-docs",
    docs,
    docCount: docs.length,
    sectionCount,
  };

  writeFileSync(outputPath, JSON.stringify(index, null, 2));
  console.log(
    `Wrote docs index: ${docs.length} docs, ${sectionCount} sections → ${outputPath}`
  );
}

main();
