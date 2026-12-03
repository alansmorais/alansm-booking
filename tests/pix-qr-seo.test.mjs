import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = path.resolve(import.meta.dirname, "..");

test("pix-qr: renders a valid SVG QR code for an EMVCo Pix BR Code payload", () => {
  const code = fs.readFileSync(path.join(ROOT, "public/pix-qr.js"), "utf8");
  const sandbox = { window: {}, TextEncoder };
  vm.runInNewContext(code, sandbox);

  assert.equal(typeof sandbox.window.BookingPixQr?.renderPixQrSvg, "function");
  const sampleBrCode = "00020126330014br.gov.bcb.pix011134776327880520400005303986540520.005802BR5920ALAN DA SILVA MORAIS6013SAO SEBASTIAO62150511ASMTEST12346304ABCD";
  const svg = sandbox.window.BookingPixQr.renderPixQrSvg(sampleBrCode, 200);
  assert.ok(svg.startsWith("<svg "));
  assert.ok(svg.includes('width="200"'));
  assert.ok(svg.includes("<path "));
  assert.ok(svg.endsWith("</svg>"));
});

test("seo: public/index.html contains canonical, OG/Twitter tags, and valid JSON-LD schemas", () => {
  const html = fs.readFileSync(path.join(ROOT, "public/index.html"), "utf8");
  assert.match(html, /<link rel="canonical" href="https:\/\/alansmsolutions\.com\/bookei\/"/);
  assert.match(html, /<meta name="robots" content="index, follow/);
  assert.match(html, /<meta property="og:title"/);
  assert.match(html, /<meta property="og:description"/);
  assert.match(html, /<meta property="og:image"/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image"/);

  const ldMatches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.ok(ldMatches.length >= 1, "Expected JSON-LD structured data block");

  const nodes = ldMatches.flatMap((m) => {
    const data = JSON.parse(m[1]);
    return Array.isArray(data["@graph"]) ? data["@graph"] : [data];
  });
  const appSchema = nodes.find((x) => x["@type"] === "SoftwareApplication");
  const faqSchema = nodes.find((x) => x["@type"] === "FAQPage");
  assert.ok(appSchema, "Missing SoftwareApplication JSON-LD");
  assert.equal(appSchema.offers.price, "20.00");
  assert.equal(appSchema.offers.priceCurrency, "BRL");
  assert.ok(faqSchema && Array.isArray(faqSchema.mainEntity) && faqSchema.mainEntity.length >= 3, "Missing FAQPage JSON-LD");
});
