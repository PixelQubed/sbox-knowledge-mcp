import { chromium } from "playwright";

const SCHEMA_URL = "https://sbox.game/api/schema";

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  try {
    await page.goto(SCHEMA_URL, { waitUntil: "networkidle", timeout: 30000 });

    // Wait for the "Download api.json" link/button to appear
    const link = await page.waitForSelector(
      'a:has-text("Download api.json"), button:has-text("Download api.json"), a:has-text("api.json")',
      { timeout: 15000 }
    );

    const href = await link.getAttribute("href");
    if (href) {
      const url = new URL(href, SCHEMA_URL).href;
      console.log(url);
    } else {
      // Some buttons trigger a JS download — try clicking and intercepting
      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 10000 }),
        link.click(),
      ]);
      console.log(download.url());
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("Failed to fetch download link:", err.message);
  process.exit(1);
});
