const fs = require("fs");
const vm = require("vm");
const assert = require("assert");
const path = require("path");

const base = path.resolve(__dirname, "..");

const ctx = {
  globalThis: null,
  window: {},
  TextEncoder,
  URL,
  console,
  Uint8ClampedArray
};
ctx.globalThis = ctx;

vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(base, "lib/qrcode.min.js"), "utf8"), ctx);
vm.runInContext(fs.readFileSync(path.join(base, "lib/jsQR.min.js"), "utf8"), ctx);
vm.runInContext(fs.readFileSync(path.join(base, "utils.js"), "utf8"), ctx);

const U = ctx.OmniQRUtils;
assert(U && typeof U.decodeRgbaAll === "function", "OmniQRUtils missing");

// Case 1-3: URL, Chinese UTF-8, WeChat URL
[
  { payload: "https://example.com/omni-qr/demo", expectedKind: "url" },
  { payload: "全能二维码 HKR Studio 纯本地离线测试 2026", expectedKind: "text" },
  { payload: "https://u.wechat.com/kTestCode123", expectedKind: "app" }
].forEach((tc, i) => {
  const mat = U.generateQRMatrix(tc.payload, "M");
  const rgba = U.renderMatrixToRgba(mat, 280, 4);
  const hits = U.decodeRgbaAll(rgba.data, rgba.width, rgba.height, { multiTile: false });
  assert.strictEqual(hits.length, 1, `Case ${i + 1} expected 1 hit`);
  assert.strictEqual(hits[0].text, tc.payload, `Case ${i + 1} mismatch`);
  const info = U.classifyPayload(hits[0].text);
  assert.strictEqual(info.kind, tc.expectedKind, `Case ${i + 1} kind mismatch`);
  console.log(`PASS [${i + 1}/14] ${tc.expectedKind}:`, hits[0].text);
});

// Case 4: Wi-Fi with S: first
{
  const payload = "WIFI:S:HomeWiFi;T:WPA;P:123456;;";
  const rgba = U.renderMatrixToRgba(U.generateQRMatrix(payload, "M"), 280, 4);
  const hits = U.decodeRgbaAll(rgba.data, rgba.width, rgba.height, { multiTile: false });
  assert.strictEqual(hits[0] && hits[0].text, payload);
  const info = U.classifyPayload(hits[0].text);
  assert.strictEqual(info.kind, "wifi");
  assert.strictEqual(info.ssid, "HomeWiFi");
  assert.strictEqual(info.password, "123456");
  assert.strictEqual(info.auth, "WPA");
  console.log("PASS [4/14] Wi-Fi (S: first):", info.ssid, "/", info.password);
}

// Case 5: Wi-Fi with T:nopass first
{
  const payload = "WIFI:T:nopass;S:GuestNet;P:;;";
  const info = U.classifyPayload(payload);
  assert.strictEqual(info.kind, "wifi");
  assert.strictEqual(info.ssid, "GuestNet");
  assert.strictEqual(info.password, "");
  assert.strictEqual(info.auth, "无密码");
  console.log("PASS [5/14] Wi-Fi (T:nopass first):", info.ssid, "/", info.auth);
}

// Case 6: Wi-Fi escaped chars & H:true
{
  const payload = "WIFI:T:WPA;S:My\\;Net\\:1;P:A\\:B\\\\C;H:true;;";
  const info = U.classifyPayload(payload);
  assert.strictEqual(info.ssid, "My;Net:1");
  assert.strictEqual(info.password, "A:B\\C");
  assert.strictEqual(info.hidden, true);
  console.log("PASS [6/14] Wi-Fi escaped & hidden:", info.ssid, "/", info.password);
}

// Case 7: isRestrictedPageUrl
{
  assert.strictEqual(U.isRestrictedPageUrl(""), true);
  assert.strictEqual(U.isRestrictedPageUrl("edge://extensions"), true);
  assert.strictEqual(U.isRestrictedPageUrl("extension://abc/page.html"), true);
  assert.strictEqual(U.isRestrictedPageUrl("https://microsoftedge.microsoft.com/addons/detail/xyz"), true);
  assert.strictEqual(U.isRestrictedPageUrl("https://chromewebstore.google.com/detail/xyz"), true);
  assert.strictEqual(U.isRestrictedPageUrl("https://www.bing.com"), false);
  console.log("PASS [7/14] isRestrictedPageUrl verified");
}

// Case 8: computeSafeCropRect
{
  const normal = U.computeSafeCropRect({ left: 100, top: 50, width: 200, height: 100 }, 1000, 800, 2000, 1600, 0);
  assert.strictEqual(normal.sx, 200);
  assert.strictEqual(normal.sy, 100);
  assert.strictEqual(normal.sw, 400);
  assert.strictEqual(normal.sh, 200);

  const neg = U.computeSafeCropRect({ left: -20, top: 10, width: 100, height: 60 }, 1000, 800, 2000, 1600, 0);
  assert.strictEqual(neg.sx, 0);
  assert.strictEqual(neg.sy, 20);
  assert.strictEqual(neg.sw, 160);
  assert.strictEqual(neg.sh, 120);

  const off = U.computeSafeCropRect({ left: 1100, top: 10, width: 100, height: 100 }, 1000, 800, 2000, 1600, 8);
  assert.strictEqual(off, null);
  console.log("PASS [8/14] computeSafeCropRect clamping & off-screen checks verified");
}

function blitQr(dst, dstW, qr, ox, oy) {
  for (let y = 0; y < qr.height; y++) {
    for (let x = 0; x < qr.width; x++) {
      const si = (y * qr.width + x) * 4;
      const di = ((oy + y) * dstW + (ox + x)) * 4;
      dst[di] = qr.data[si];
      dst[di + 1] = qr.data[si + 1];
      dst[di + 2] = qr.data[si + 2];
      dst[di + 3] = 255;
    }
  }
}

// Case 9: Small corner QR inside 1920x1080
{
  const W = 1920, H = 1080;
  const page = new Uint8ClampedArray(W * H * 4);
  page.fill(245);
  const qr = U.renderMatrixToRgba(U.generateQRMatrix("https://example.com/corner", "M"), 120, 4);
  blitQr(page, W, qr, 1720, 880);
  const hits = U.decodeRgbaAll(page, W, H, { multiTile: true });
  assert(hits.some((h) => h.text === "https://example.com/corner"), "Case 9 failed");
  console.log("PASS [9/14] 1920x1080 small corner QR decoded");
}

// Case 10: Two side-by-side QR codes on 1280x720
{
  const t0 = Date.now();
  const W = 1280, H = 720;
  const page = new Uint8ClampedArray(W * H * 4);
  page.fill(255);
  const qrLeft = U.renderMatrixToRgba(U.generateQRMatrix("https://example.com/qr-left", "M"), 180, 4);
  const qrRight = U.renderMatrixToRgba(U.generateQRMatrix("https://example.com/qr-right", "M"), 180, 4);
  blitQr(page, W, qrLeft, 120, 220);
  blitQr(page, W, qrRight, 900, 220);
  const hits = U.decodeRgbaAll(page, W, H, { multiTile: true });
  const elapsed = Date.now() - t0;
  const texts = hits.map((h) => h.text);
  assert(texts.includes("https://example.com/qr-left"), "Case 10 missing left QR");
  assert(texts.includes("https://example.com/qr-right"), "Case 10 missing right QR");
  console.log(`PASS [10/14] Two-QR page decoded BOTH in ${elapsed}ms`);
}

// Case 11: Low-contrast gray & inverted dark-mode QR
{
  const qr = U.renderMatrixToRgba(U.generateQRMatrix("https://example.com/contrast-test", "M"), 200, 4);
  const low = new Uint8ClampedArray(qr.data.length);
  const inv = new Uint8ClampedArray(qr.data.length);
  for (let i = 0; i < qr.data.length; i += 4) {
    const isDark = qr.data[i] < 128;
    const lv = isDark ? 155 : 210;
    low[i] = lv; low[i + 1] = lv; low[i + 2] = lv; low[i + 3] = 255;

    const iv = 255 - qr.data[i];
    inv[i] = iv; inv[i + 1] = iv; inv[i + 2] = iv; inv[i + 3] = 255;
  }
  const lowHits = U.decodeRgbaAll(low, qr.width, qr.height, { multiTile: false });
  const invHits = U.decodeRgbaAll(inv, qr.width, qr.height, { multiTile: false });
  assert.strictEqual(lowHits[0] && lowHits[0].text, "https://example.com/contrast-test");
  assert.strictEqual(invHits[0] && invHits[0].text, "https://example.com/contrast-test");
  console.log("PASS [11/14] Low-contrast & Inverted dark-mode QR decoded");
}

// Case 12: Transparent background PNG QR (rgba(0,0,0,0) bg + black opaque modules)
{
  const qr = U.renderMatrixToRgba(U.generateQRMatrix("https://example.com/transparent-png", "M"), 220, 4);
  const trans = new Uint8ClampedArray(qr.data.length);
  for (let i = 0; i < qr.data.length; i += 4) {
    const isDark = qr.data[i] < 128;
    if (isDark) {
      trans[i] = 0; trans[i + 1] = 0; trans[i + 2] = 0; trans[i + 3] = 255;
    } else {
      // Transparent black rgba(0,0,0,0) — classic bug case!
      trans[i] = 0; trans[i + 1] = 0; trans[i + 2] = 0; trans[i + 3] = 0;
    }
  }
  const hits = U.decodeRgbaAll(trans, qr.width, qr.height, { multiTile: false });
  assert.strictEqual(hits[0] && hits[0].text, "https://example.com/transparent-png", "Transparent PNG QR failed");
  console.log("PASS [12/14] Transparent PNG QR composited & decoded:", hits[0].text);
}

// Case 13: Long vertical mobile screenshot (1080x6000) with QR at y=4600
{
  const t0 = Date.now();
  const W = 1080, H = 6000;
  const page = new Uint8ClampedArray(W * H * 4);
  page.fill(248);
  const qr = U.renderMatrixToRgba(U.generateQRMatrix("https://example.com/long-scroll", "M"), 260, 4);
  blitQr(page, W, qr, 410, 4600);
  const hits = U.decodeRgbaAll(page, W, H, { multiTile: true });
  const elapsed = Date.now() - t0;
  assert(hits.some((h) => h.text === "https://example.com/long-scroll"), "Long-strip QR failed");
  console.log(`PASS [13/14] 1080x6000 long screenshot QR decoded in ${elapsed}ms`);
}

// Case 14: Bilingual i18n parity & non-empty check + placeholder check
{
  const zh = JSON.parse(fs.readFileSync(path.join(base, "_locales/zh_CN/messages.json"), "utf8"));
  const en = JSON.parse(fs.readFileSync(path.join(base, "_locales/en/messages.json"), "utf8"));
  const zhKeys = Object.keys(zh);
  const enKeys = Object.keys(en);
  for (const k of zhKeys) {
    assert(en[k] && typeof en[k].message === "string" && en[k].message.trim().length > 0, `Empty or missing EN i18n key: ${k}`);
  }
  for (const k of enKeys) {
    assert(zh[k] && typeof zh[k].message === "string" && zh[k].message.trim().length > 0, `Empty or missing zh_CN i18n key: ${k}`);
  }
  assert(zh.tagFoundCount.message.includes("$1") && en.tagFoundCount.message.includes("$1"), "tagFoundCount missing $1");
  console.log(`PASS [14/14] i18n non-empty parity verified (${zhKeys.length} keys in zh_CN and en)`);
}

console.log("ALL 14 UNIT TESTS PASSED");
