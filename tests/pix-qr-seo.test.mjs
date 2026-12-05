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

test("seo-pl: public/index.pl.html has native Polish SEO, hreflang, BLIK menu, and 20 PLN JSON-LD", () => {
  const html = fs.readFileSync(path.join(ROOT, "public/index.pl.html"), "utf8");
  assert.match(html, /<html lang="pl">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/alansmsolutions\.com\/rezerwacje\/"/);
  assert.match(html, /hreflang="pl" href="https:\/\/alansmsolutions\.com\/rezerwacje\/"/);
  assert.match(html, /hreflang="pt-BR" href="https:\/\/alansmsolutions\.com\/bookei\/"/);
  assert.match(html, /Plan i BLIK/);
  assert.match(html, /<script src="\.\/i18n\.js"><\/script>/);

  const ldMatches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  const nodes = ldMatches.flatMap((m) => {
    const data = JSON.parse(m[1]);
    return Array.isArray(data["@graph"]) ? data["@graph"] : [data];
  });
  const appSchema = nodes.find((x) => x["@type"] === "SoftwareApplication");
  const faqSchema = nodes.find((x) => x["@type"] === "FAQPage");
  assert.ok(appSchema, "Missing Polish SoftwareApplication JSON-LD");
  assert.equal(appSchema.offers.price, "20.00");
  assert.equal(appSchema.offers.priceCurrency, "PLN");
  assert.equal(appSchema.inLanguage, "pl");
  assert.ok(faqSchema && faqSchema.mainEntity.length >= 3, "Missing Polish FAQPage JSON-LD");
});

test("i18n: detects Polish market on /rezerwacje/ and Brazilian market on /bookei/", () => {
  const code = fs.readFileSync(path.join(ROOT, "public/i18n.js"), "utf8");

  const plSandbox = {
    window: { location: { pathname: "/rezerwacje/", search: "" } },
    document: { documentElement: { lang: "pl" } },
    URLSearchParams
  };
  vm.runInNewContext(code, plSandbox);
  assert.equal(plSandbox.window.BookingI18n.isPl, true);
  assert.equal(plSandbox.window.BookingI18n.market, "pl");
  assert.equal(plSandbox.window.BookingI18n.defaultCurrency, "PLN");
  assert.equal(plSandbox.window.BookingI18n.defaultTimezone, "Europe/Warsaw");

  const brSandbox = {
    window: { location: { pathname: "/bookei/", search: "" } },
    document: { documentElement: { lang: "pt-BR" } },
    URLSearchParams
  };
  vm.runInNewContext(code, brSandbox);
  assert.equal(brSandbox.window.BookingI18n.isPl, false);
  assert.equal(brSandbox.window.BookingI18n.market, "br");
  assert.equal(brSandbox.window.BookingI18n.defaultCurrency, "BRL");
  assert.equal(brSandbox.window.BookingI18n.defaultTimezone, "America/Sao_Paulo");
});
