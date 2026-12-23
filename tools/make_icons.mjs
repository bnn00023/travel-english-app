import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(join(process.env.PLAYWRIGHT_CORE_DIR, "package.json"))("playwright-core");
const SIZES = [192, 512];

const markup = size => `<!DOCTYPE html>
<body style="margin:0">
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 512 512">
<rect width="512" height="512" fill="#0b6e79"/>
<path d="M136 150h240a36 36 0 0 1 36 36v124a36 36 0 0 1-36 36H262l-70 58v-58h-56a36 36 0 0 1-36-36V186a36 36 0 0 1 36-36z" fill="#ffffff"/>
<text x="256" y="286" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="112" font-weight="700" fill="#0b6e79">Aa</text>
</svg>
</body>`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage();
for (const size of SIZES) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(markup(size));
  await page.screenshot({ path: join(root, "icons", `icon-${size}.png`) });
}
await browser.close();
console.log(`icons: ${SIZES.join("、")} 已產生`);
