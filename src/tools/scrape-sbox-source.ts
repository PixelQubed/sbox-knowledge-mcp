import { chromium } from "playwright";

const url = process.argv[2];
if (!url) {
  console.error("Usage: tsx scrape-sbox-source.ts <sbox-game-source-url> [file-path]");
  process.exit(1);
}

const filePath = process.argv[3];

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  try {
    if (filePath) {
      // Full URL with file param
      const pageUrl = url.includes("?file=")
        ? url
        : `${url}?file=${encodeURIComponent(filePath)}`;

      await page.goto(pageUrl, { waitUntil: "networkidle", timeout: 45000 });

      // Wait for code content to render — Blazor loads it asynchronously
      try {
        await page.waitForSelector("code, pre", { timeout: 15000 });
      } catch {
        // Code might appear differently
      }
      await page.waitForTimeout(2000);

      const code = await page.evaluate(() => {
        const blocks = document.querySelectorAll("code, pre, .view-lines .view-line");
        return [...blocks]
          .map((el) => (el as HTMLElement).innerText)
          .join("\n");
      });

      if (code.trim().length > 10) {
        const lang = guessLanguage(filePath);
        console.log(
          `# ${filePath}\n\`\`\`${lang}\n${code.slice(0, 30000)}\n\`\`\``
        );
      } else {
        console.log(
          `# ${filePath}\nCould not extract source — file may be empty, binary, or not found.`
        );
      }
    } else {
      await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
      await page.waitForTimeout(3000);

      const projectTitle = (await page.title()).split(" - ")[0].trim();

      const files = await page.evaluate(() => {
        const fileLinks = document.querySelectorAll("a[href*='?file=']");
        return [...fileLinks].map((el) => ({
          href: el.getAttribute("href") ?? "",
          label:
            el.querySelector(".label")?.textContent?.trim() ??
            el.textContent?.trim() ??
            "",
          icon: el.querySelector(".icon")?.textContent?.trim() ?? "",
          doc: el.getAttribute("title") ?? "",
        }));
      });

      const sourceFiles = files.filter(
        (f) => f.href.includes("?file=") && f.label && f.label.length > 1
      );

      console.log(`# ${projectTitle}\n## Source: ${url}\n`);
      console.log(`${sourceFiles.length} files\n`);

      const byDir = new Map<string, typeof sourceFiles>();
      for (const f of sourceFiles) {
        const dir = f.label.includes("/")
          ? f.label.substring(0, f.label.lastIndexOf("/"))
          : ".";
        if (!byDir.has(dir)) byDir.set(dir, []);
        byDir.get(dir)!.push(f);
      }

      for (const [dir, dirFiles] of [...byDir].sort()) {
        console.log(`### ${dir}/`);
        for (const f of dirFiles.slice(0, 100)) {
          const name = f.label.includes("/")
            ? f.label.substring(f.label.lastIndexOf("/") + 1)
            : f.label;
          const docSummary = f.doc ? ` — ${f.doc.slice(0, 120)}` : "";
          console.log(`- ${name}${docSummary}`);
        }
        console.log();
      }
    }
  } finally {
    await browser.close();
  }
}

function guessLanguage(filename: string): string {
  const ext = filename.split(".").pop()?.toLowerCase();
  const map: Record<string, string> = {
    cs: "csharp",
    razor: "csharp",
    xaml: "xml",
    scss: "scss",
    css: "css",
    js: "javascript",
    ts: "typescript",
    json: "json",
    html: "html",
    md: "markdown",
    svg: "xml",
    csproj: "xml",
  };
  return map[ext ?? ""] ?? "";
}

main().catch((err) => {
  console.error("Failed to scrape source:", err.message);
  process.exit(1);
});
