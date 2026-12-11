// 全能二维码 (OmniQR) — 纯本地离线共享工具模块
(function (root) {
  const STORAGE_KEYS = {
    SETTINGS: "omniqr_settings_v1",
    HISTORY: "omniqr_history_v1"
  };

  const DEFAULT_SETTINGS = {
    autoOpenUrl: false,
    defaultEc: "M",
    defaultSize: 512
  };

  const MAX_AREA_PIXELS = 2560 * 1440;
  const MAX_LONG_SHORT_EDGE = 960;
  const MAX_LONG_SEGMENTS = 12;

  let detectorChecked = false;
  let cachedDetector = null;

  function tr(key, fallback) {
    try {
      if (typeof chrome !== "undefined" && chrome.i18n && chrome.i18n.getMessage) {
        const msg = chrome.i18n.getMessage(key);
        if (msg) return msg;
      }
    } catch (_) {
      // 忽略非扩展测试环境异常
    }
    return fallback;
  }

  function getQrcodeConstructor() {
    if (typeof root.qrcode === "function") return root.qrcode;
    return null;
  }

  function encodeUtf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") {
      return Array.from(new TextEncoder().encode(String(str)));
    }
    const utf8 = unescape(encodeURIComponent(String(str)));
    const arr = [];
    for (let i = 0; i < utf8.length; i++) {
      arr.push(utf8.charCodeAt(i));
    }
    return arr;
  }

  /**
   * 检查浏览器系统页面或扩展商店页（受浏览器保护，不支持内容脚本注入）
   */
  function isRestrictedPageUrl(url) {
    const raw = String(url || "").trim();
    if (!raw) return true;
    if (/^(edge|chrome|chrome-extension|extension|about|view-source|devtools):/i.test(raw)) {
      return true;
    }
    try {
      const u = new URL(raw);
      const host = u.hostname.toLowerCase();
      if (host === "chromewebstore.google.com") return true;
      if (host === "chrome.google.com" && u.pathname.startsWith("/webstore")) return true;
      if (host === "microsoftedge.microsoft.com" && u.pathname.startsWith("/addons")) return true;
    } catch (_) {
      return true;
    }
    return false;
  }

  /**
   * 纯计算安全裁切坐标：先在视口坐标系内钳制起止点，避免负坐标导致选区整体偏移或越界
   */
  function computeSafeCropRect(rect, viewportW, viewportH, imgW, imgH, pad = 0) {
    if (!rect || viewportW <= 0 || viewportH <= 0 || imgW <= 0 || imgH <= 0) {
      return null;
    }
    const rLeft = Number(rect.left);
    const rTop = Number(rect.top);
    const rRight = rect.right !== undefined ? Number(rect.right) : rLeft + Number(rect.width || 0);
    const rBottom = rect.bottom !== undefined ? Number(rect.bottom) : rTop + Number(rect.height || 0);

    const x1 = Math.max(0, Math.min(viewportW, rLeft - pad));
    const y1 = Math.max(0, Math.min(viewportH, rTop - pad));
    const x2 = Math.max(0, Math.min(viewportW, rRight + pad));
    const y2 = Math.max(0, Math.min(viewportH, rBottom + pad));

    const cssW = x2 - x1;
    const cssH = y2 - y1;
    if (cssW < 8 || cssH < 8) return null;

    const scaleX = imgW / viewportW;
    const scaleY = imgH / viewportH;
    const sx = Math.max(0, Math.min(imgW - 1, Math.round(x1 * scaleX)));
    const sy = Math.max(0, Math.min(imgH - 1, Math.round(y1 * scaleY)));
    const ex = Math.max(sx, Math.min(imgW, Math.round(x2 * scaleX)));
    const ey = Math.max(sy, Math.min(imgH, Math.round(y2 * scaleY)));
    const sw = ex - sx;
    const sh = ey - sy;

    if (sw < 8 || sh < 8) return null;
    return { sx, sy, sw, sh };
  }

  /**
   * 使用本地 qrcode-generator 生成锐利无模糊的二维码矩阵与 Canvas
   */
  function generateQRMatrix(text, ecLevel = "M") {
    const qrFn = getQrcodeConstructor();
    if (!qrFn) throw new Error("qrcode-generator 未加载");
    qrFn.stringToBytes = encodeUtf8Bytes;
    const validEc = ["L", "M", "Q", "H"].includes(ecLevel) ? ecLevel : "M";
    const qr = qrFn(0, validEc);
    qr.addData(String(text || ""), "Byte");
    qr.make();
    const count = qr.getModuleCount();
    const modules = [];
    for (let r = 0; r < count; r++) {
      const row = [];
      for (let c = 0; c < count; c++) {
        row.push(qr.isDark(r, c));
      }
      modules.push(row);
    }
    return { count, modules };
  }

  function renderMatrixToRgba(matrix, targetSize = 240, quietModules = 4) {
    const totalModules = matrix.count + quietModules * 2;
    const cell = Math.max(2, Math.floor(targetSize / totalModules));
    const actualSize = totalModules * cell;
    const data = new Uint8ClampedArray(actualSize * actualSize * 4);
    data.fill(255);

    for (let r = 0; r < matrix.count; r++) {
      const row = matrix.modules[r];
      for (let c = 0; c < matrix.count; c++) {
        if (!row[c]) continue;
        const startY = (r + quietModules) * cell;
        const startX = (c + quietModules) * cell;
        for (let dy = 0; dy < cell; dy++) {
          const rowOffset = (startY + dy) * actualSize * 4;
          for (let dx = 0; dx < cell; dx++) {
            const idx = rowOffset + (startX + dx) * 4;
            data[idx] = 17;
            data[idx + 1] = 24;
            data[idx + 2] = 39;
            data[idx + 3] = 255;
          }
        }
      }
    }
    return { width: actualSize, height: actualSize, data };
  }

  function makeQRCanvas(text, size = 240, ecLevel = "M", canvasEl = null) {
    const matrix = generateQRMatrix(text, ecLevel);
    const totalModules = matrix.count + 8;
    const cell = Math.max(2, Math.floor(size / totalModules));
    const drawSize = totalModules * cell;

    const canvas = canvasEl || document.createElement("canvas");
    canvas.width = drawSize;
    canvas.height = drawSize;
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, drawSize, drawSize);
    ctx.fillStyle = "#111827";

    for (let r = 0; r < matrix.count; r++) {
      for (let c = 0; c < matrix.count; c++) {
        if (matrix.modules[r][c]) {
          ctx.fillRect((c + 4) * cell, (r + 4) * cell, cell, cell);
        }
      }
    }
    return canvas;
  }

  /**
   * 透明底混合为纯白背景（修复透明 PNG 黑码点被当作全黑图导致无法识别的问题）
   */
  function flattenAlphaOnWhite(rgba) {
    let hasAlpha = false;
    for (let i = 3; i < rgba.length; i += 4) {
      if (rgba[i] < 255) {
        hasAlpha = true;
        break;
      }
    }
    if (!hasAlpha) return rgba;

    const out = new Uint8ClampedArray(rgba.length);
    for (let i = 0; i < rgba.length; i += 4) {
      const a = rgba[i + 3];
      if (a === 255) {
        out[i] = rgba[i];
        out[i + 1] = rgba[i + 1];
        out[i + 2] = rgba[i + 2];
        out[i + 3] = 255;
      } else if (a === 0) {
        out[i] = 255;
        out[i + 1] = 255;
        out[i + 2] = 255;
        out[i + 3] = 255;
      } else {
        const inv = 255 - a;
        out[i] = Math.round((rgba[i] * a + 255 * inv) / 255);
        out[i + 1] = Math.round((rgba[i + 1] * a + 255 * inv) / 255);
        out[i + 2] = Math.round((rgba[i + 2] * a + 255 * inv) / 255);
        out[i + 3] = 255;
      }
    }
    return out;
  }

  function boostContrastImageData(rgba, width, height) {
    const out = new Uint8ClampedArray(rgba.length);
    let minL = 255;
    let maxL = 0;
    for (let i = 0; i < rgba.length; i += 4) {
      const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
      if (lum < minL) minL = lum;
      if (lum > maxL) maxL = lum;
    }
    const span = Math.max(1, maxL - minL);
    for (let i = 0; i < rgba.length; i += 4) {
      const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
      const norm = Math.round(((lum - minL) / span) * 255);
      out[i] = norm;
      out[i + 1] = norm;
      out[i + 2] = norm;
      out[i + 3] = 255;
    }
    return { data: out, width, height };
  }

  function runJsQR(rgba, width, height) {
    if (typeof root.jsQR !== "function") return null;
    try {
      const res = root.jsQR(rgba, width, height, { inversionAttempts: "attemptBoth" });
      if (res && typeof res.data === "string" && res.data.length > 0) {
        return { text: res.data, format: "qr_code" };
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  function cropRgba(srcData, srcW, srcH, sx, sy, sw, sh) {
    const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(sx)));
    const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(sy)));
    const w = Math.max(1, Math.min(srcW - x0, Math.floor(sw)));
    const h = Math.max(1, Math.min(srcH - y0, Math.floor(sh)));
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const srcOffset = ((y0 + y) * srcW + x0) * 4;
      const dstOffset = y * w * 4;
      out.set(srcData.subarray(srcOffset, srcOffset + w * 4), dstOffset);
    }
    return { data: out, width: w, height: h };
  }

  function addUniqueResult(list, seen, hit) {
    if (!hit || !hit.text) return;
    if (seen.has(hit.text)) return;
    seen.add(hit.text);
    list.push({ text: hit.text, format: hit.format || "qr_code" });
  }

  function scanGridWithJsQR(srcRgba, width, height, cols, rows, results, seen) {
    const cellW = width / cols;
    const cellH = height / rows;
    const padX = cellW * 0.15;
    const padY = cellH * 0.15;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const sx = Math.max(0, c * cellW - padX);
        const sy = Math.max(0, r * cellH - padY);
        const ex = Math.min(width, (c + 1) * cellW + padX);
        const ey = Math.min(height, (r + 1) * cellH + padY);
        const tile = cropRgba(srcRgba, width, height, sx, sy, ex - sx, ey - sy);
        addUniqueResult(results, seen, runJsQR(tile.data, tile.width, tile.height));
      }
    }
  }

  function scanLongStripSegments(srcRgba, width, height, results, seen) {
    const vertical = height > width;
    const shortEdge = Math.min(width, height);
    const longEdge = Math.max(width, height);
    const segLen = Math.min(longEdge, Math.max(320, Math.round(shortEdge * 1.4)));
    const naturalStep = Math.max(160, Math.round(segLen * 0.8));
    const maxRange = Math.max(0, longEdge - segLen);
    const neededCount = maxRange === 0 ? 1 : Math.floor(maxRange / naturalStep) + 2;
    const step =
      neededCount <= MAX_LONG_SEGMENTS
        ? naturalStep
        : Math.ceil(maxRange / Math.max(1, MAX_LONG_SEGMENTS - 1));

    for (let i = 0, pos = 0; i < MAX_LONG_SEGMENTS && pos < longEdge; i++, pos += step) {
      const start = Math.min(pos, maxRange);
      const len = Math.min(segLen, longEdge - start);
      const tile = vertical
        ? cropRgba(srcRgba, width, height, 0, start, width, len)
        : cropRgba(srcRgba, width, height, start, 0, len, height);
      addUniqueResult(results, seen, runJsQR(tile.data, tile.width, tile.height));
      if (start + segLen >= longEdge) break;
    }
  }

  /**
   * 纯 RGBA 多码扫描：透明白底合成 + 常规网格 / 长图分段扫描 + 复用全局对比度拉伸兜底
   */
  function decodeRgbaAll(rgba, width, height, options = {}) {
    const multiTile = Boolean(options && options.multiTile);
    const flat = flattenAlphaOnWhite(rgba);
    const results = [];
    const seen = new Set();

    const isLongStrip = height > width * 2.2 || width > height * 2.2;

    if (isLongStrip && multiTile) {
      scanLongStripSegments(flat, width, height, results, seen);
      if (results.length === 0 && width * height <= 8000000) {
        const boosted = boostContrastImageData(flat, width, height);
        scanLongStripSegments(boosted.data, width, height, results, seen);
      }
      return results;
    }

    // 1. 原图全帧直扫
    addUniqueResult(results, seen, runJsQR(flat, width, height));

    // 2. 分块多码扫描（2x2 与 3x2 重叠网格）
    if (multiTile && Math.max(width, height) >= 480) {
      scanGridWithJsQR(flat, width, height, 2, 2, results, seen);
      scanGridWithJsQR(flat, width, height, 3, 2, results, seen);
    }

    // 3. 若仍未命中，计算一次全局对比度拉伸并复用于全图和 2x2 分块
    if (results.length === 0) {
      const boosted = boostContrastImageData(flat, width, height);
      addUniqueResult(results, seen, runJsQR(boosted.data, boosted.width, boosted.height));
      if (results.length === 0 && multiTile && Math.max(width, height) >= 480) {
        scanGridWithJsQR(boosted.data, boosted.width, boosted.height, 2, 2, results, seen);
      }
    }

    return results;
  }

  async function getCachedBarcodeDetector() {
    if (detectorChecked) return cachedDetector;
    detectorChecked = true;
    if (typeof root.BarcodeDetector !== "function") return null;
    try {
      const supported = await root.BarcodeDetector.getSupportedFormats();
      const preferred = [
        "qr_code",
        "code_128",
        "ean_13",
        "ean_8",
        "upc_a",
        "code_39",
        "data_matrix"
      ].filter((f) => supported.includes(f));
      if (preferred.length > 0) {
        cachedDetector = new root.BarcodeDetector({ formats: preferred });
      }
    } catch (_) {
      cachedDetector = null;
    }
    return cachedDetector;
  }

  function createWhiteScaledCanvas(srcCanvas, targetW, targetH, smooth = true) {
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(targetW));
    out.height = Math.max(1, Math.round(targetH));
    const ctx = out.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingEnabled = smooth;
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(srcCanvas, 0, 0, out.width, out.height);
    return out;
  }

  /**
   * 多策略离线解码（返回所有唯一码结果）：
   * 缓存 BarcodeDetector（支持条形码与多码） -> 智能缩放（保护4K小码与手机长截图） -> 离线多块解码
   */
  async function decodeCanvasAll(canvas, options = {}) {
    if (!canvas || canvas.width < 8 || canvas.height < 8) return [];
    const multiTile = Boolean(options && options.multiTile);
    const results = [];
    const seen = new Set();

    const detector = await getCachedBarcodeDetector();
    if (detector) {
      try {
        const detected = await detector.detect(canvas);
        if (Array.isArray(detected)) {
          for (const item of detected) {
            if (item && item.rawValue) {
              addUniqueResult(results, seen, {
                text: item.rawValue,
                format: item.format || "barcode"
              });
            }
          }
        }
      } catch (_) {
        // 回退到 jsQR
      }
    }

    // 智能缩放：长截图仅按短边限幅，常规超大图按总面积（2560x1440 ≈ 3.7MP）温和缩放
    let scanCanvas = canvas;
    const w = canvas.width;
    const h = canvas.height;
    const isLongStrip = h > w * 2.2 || w > h * 2.2;

    if (isLongStrip) {
      const shortEdge = Math.min(w, h);
      if (shortEdge > MAX_LONG_SHORT_EDGE) {
        const scale = MAX_LONG_SHORT_EDGE / shortEdge;
        scanCanvas = createWhiteScaledCanvas(canvas, w * scale, h * scale, true);
      }
    } else if (w * h > MAX_AREA_PIXELS) {
      const scale = Math.sqrt(MAX_AREA_PIXELS / (w * h));
      scanCanvas = createWhiteScaledCanvas(canvas, w * scale, h * scale, true);
    }

    const ctx = scanCanvas.getContext("2d", { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, scanCanvas.width, scanCanvas.height);

    const rgbaHits = decodeRgbaAll(imgData.data, scanCanvas.width, scanCanvas.height, { multiTile });
    for (const hit of rgbaHits) addUniqueResult(results, seen, hit);

    // 尺寸较小时放大 2 倍再试（白底铺垫）
    if (results.length === 0 && Math.min(scanCanvas.width, scanCanvas.height) < 260) {
      const up = createWhiteScaledCanvas(
        scanCanvas,
        scanCanvas.width * 2,
        scanCanvas.height * 2,
        false
      );
      const uctx = up.getContext("2d", { willReadFrequently: true });
      const upData = uctx.getImageData(0, 0, up.width, up.height);
      const upHits = decodeRgbaAll(upData.data, up.width, up.height, { multiTile: false });
      for (const hit of upHits) addUniqueResult(results, seen, hit);
    }

    return results;
  }

  /**
   * 智能识别内容类型：网址 / Wi-Fi / 微信支付宝协议码 / 纯文本（支持双语 i18n）
   */
  function classifyPayload(rawText) {
    const text = String(rawText || "").trim();
    if (!text) {
      return { kind: "text", label: tr("labelEmpty", "空内容"), text: "" };
    }

    if (/^WIFI:/i.test(text)) {
      const body = text.replace(/^WIFI:/i, "");
      const getField = (key) => {
        const m = body.match(new RegExp("(?:^|;)" + key + ":((?:\\\\.|[^;])*)", "i"));
        return m ? m[1].replace(/\\([\\;,:"])/g, "$1") : "";
      };
      const rawType = getField("T");
      let auth = rawType || "WPA";
      if (/^nopass$/i.test(rawType)) auth = tr("wifiOpen", "无密码");
      const hidden = /^true$/i.test(getField("H"));
      return {
        kind: "wifi",
        label: tr("labelWifi", "Wi-Fi 配置"),
        ssid: getField("S") || tr("wifiUnnamed", "未命名网络"),
        password: getField("P"),
        auth,
        hidden,
        text
      };
    }

    const lower = text.toLowerCase();
    const isAppProtocol =
      /^(weixin|alipays|mqqapi|taobao|tbopen):\/\//i.test(text) ||
      lower.startsWith("https://u.wechat.com/") ||
      lower.startsWith("http://u.wechat.com/") ||
      lower.startsWith("https://qr.alipay.com/") ||
      lower.startsWith("http://qr.alipay.com/") ||
      lower.startsWith("https://qm.qq.com/") ||
      lower.startsWith("https://wx.qq.com/");

    if (isAppProtocol) {
      return {
        kind: "app",
        label: tr("labelApp", "App 专属码"),
        hint: tr("hintAppScan", "该码通常需用对应手机 App（微信/支付宝/QQ等）扫码打开"),
        isHttpUrl: /^https?:\/\//i.test(text),
        text
      };
    }

    if (/^https?:\/\//i.test(text)) {
      return {
        kind: "url",
        label: tr("labelUrl", "网页链接"),
        isHttpUrl: true,
        text
      };
    }

    return {
      kind: "text",
      label: tr("labelText", "文本 / 条码内容"),
      isHttpUrl: false,
      text
    };
  }

  function hasChromeStorage() {
    return (
      typeof chrome !== "undefined" &&
      chrome.storage &&
      chrome.storage.local &&
      typeof chrome.storage.local.get === "function"
    );
  }

  function getLastError() {
    return typeof chrome !== "undefined" && chrome.runtime ? chrome.runtime.lastError : null;
  }

  async function getSettings() {
    if (!hasChromeStorage()) return Object.assign({}, DEFAULT_SETTINGS);
    return new Promise((resolve) => {
      chrome.storage.local.get([STORAGE_KEYS.SETTINGS], (res) => {
        if (getLastError() || !res) {
          resolve(Object.assign({}, DEFAULT_SETTINGS));
          return;
        }
        resolve(Object.assign({}, DEFAULT_SETTINGS, res[STORAGE_KEYS.SETTINGS] || {}));
      });
    });
  }

  async function saveSettings(partial) {
    const merged = Object.assign({}, await getSettings(), partial || {});
    if (!hasChromeStorage()) return merged;
    return new Promise((resolve) => {
      chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: merged }, () => {
        void getLastError();
        resolve(merged);
      });
    });
  }

  async function getHistory() {
    if (!hasChromeStorage()) return [];
    return new Promise((resolve) => {
      chrome.storage.local.get([STORAGE_KEYS.HISTORY], (res) => {
        if (getLastError() || !res) {
          resolve([]);
          return;
        }
        const list = res[STORAGE_KEYS.HISTORY];
        resolve(Array.isArray(list) ? list : []);
      });
    });
  }

  async function addHistory(entry) {
    const cleanText = String((entry && entry.text) || "").trim();
    if (!cleanText) return [];
    const list = await getHistory();
    const action = entry.action === "gen" ? "gen" : "scan";
    if (list.length > 0 && list[0].text === cleanText && list[0].action === action) {
      return list;
    }
    const next = [
      {
        id: Date.now() + "_" + Math.random().toString(36).slice(2, 7),
        action,
        text: cleanText,
        format: entry.format || "qr_code",
        time: Date.now()
      },
      ...list.filter((item) => !(item.text === cleanText && item.action === action))
    ].slice(0, 50);

    if (!hasChromeStorage()) return next;
    return new Promise((resolve) => {
      chrome.storage.local.set({ [STORAGE_KEYS.HISTORY]: next }, () => {
        void getLastError();
        resolve(next);
      });
    });
  }

  async function removeHistory(id) {
    const list = (await getHistory()).filter((item) => item.id !== id);
    if (!hasChromeStorage()) return list;
    return new Promise((resolve) => {
      chrome.storage.local.set({ [STORAGE_KEYS.HISTORY]: list }, () => {
        void getLastError();
        resolve(list);
      });
    });
  }

  async function clearHistory() {
    if (!hasChromeStorage()) return [];
    return new Promise((resolve) => {
      chrome.storage.local.set({ [STORAGE_KEYS.HISTORY]: [] }, () => {
        void getLastError();
        resolve([]);
      });
    });
  }

  root.OmniQRUtils = {
    DEFAULT_SETTINGS,
    isRestrictedPageUrl,
    computeSafeCropRect,
    flattenAlphaOnWhite,
    generateQRMatrix,
    renderMatrixToRgba,
    makeQRCanvas,
    cropRgba,
    decodeRgbaAll,
    decodeCanvasAll,
    classifyPayload,
    getSettings,
    saveSettings,
    getHistory,
    addHistory,
    removeHistory,
    clearHistory
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
