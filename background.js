// 全能二维码 (OmniQR) — MV3 Service Worker
const MENU_IDS = {
  SCAN_IMAGE: "omniqr-scan-image",
  SCAN_AREA: "omniqr-scan-area",
  GEN_LINK: "omniqr-gen-link",
  GEN_SELECTION: "omniqr-gen-selection",
  GEN_PAGE: "omniqr-gen-page"
};

function t(key, fallback) {
  try {
    const msg = chrome.i18n.getMessage(key);
    return msg || fallback;
  } catch (_) {
    return fallback;
  }
}

function setupContextMenus() {
  chrome.contextMenus.removeAll(() => {
    void chrome.runtime.lastError;
    const menus = [
      { id: MENU_IDS.SCAN_IMAGE, title: t("menuScanImage", "识别此图片中的二维码"), contexts: ["image"] },
      { id: MENU_IDS.SCAN_AREA, title: t("menuScanArea", "框选网页区域识别二维码 (Alt+Q)"), contexts: ["page", "video", "frame", "image"] },
      { id: MENU_IDS.GEN_LINK, title: t("menuGenLink", "生成此链接的二维码"), contexts: ["link"] },
      { id: MENU_IDS.GEN_SELECTION, title: t("menuGenSelection", "将选中文字生成二维码"), contexts: ["selection"] },
      { id: MENU_IDS.GEN_PAGE, title: t("menuGenPage", "生成当前网页二维码"), contexts: ["page"] }
    ];
    for (const item of menus) {
      chrome.contextMenus.create(item, () => {
        void chrome.runtime.lastError;
      });
    }
  });
}

chrome.runtime.onInstalled.addListener(() => {
  setupContextMenus();
});

chrome.runtime.onStartup.addListener(() => {
  setupContextMenus();
});

function isRestrictedUrl(url) {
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

async function pingTabContent(tabId) {
  return new Promise((resolve) => {
    try {
      chrome.tabs.sendMessage(tabId, { type: "OMNIQR_PING" }, (res) => {
        if (chrome.runtime.lastError) {
          resolve(false);
          return;
        }
        resolve(Boolean(res && res.ok));
      });
    } catch (_) {
      resolve(false);
    }
  });
}

async function ensureContentInjected(tabId) {
  const alreadyLoaded = await pingTabContent(tabId);
  if (alreadyLoaded) return;
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["lib/jsQR.min.js", "lib/qrcode.min.js", "utils.js", "content.js"]
  });
}

async function sendToTab(tab, payload) {
  if (!tab || !tab.id || isRestrictedUrl(tab.url)) {
    return { ok: false, error: t("errRestrictedPage", "当前受保护页面或系统页不支持网页内弹窗，可点击右上角插件图标识别当前画面或粘贴截图。") };
  }
  try {
    await ensureContentInjected(tab.id);
    await chrome.tabs.sendMessage(tab.id, payload);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : t("errInjectFail", "页面脚本注入失败") };
  }
}

async function startAreaScanForTab(tab) {
  return sendToTab(tab, { type: "START_AREA_SELECT" });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab || !tab.id) return;

  if (info.menuItemId === MENU_IDS.SCAN_IMAGE) {
    let screenshotUrl = null;
    try {
      screenshotUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
    } catch (_) {
      screenshotUrl = null;
    }
    await sendToTab(tab, {
      type: "SCAN_RIGHT_CLICKED_IMAGE",
      srcUrl: info.srcUrl || "",
      screenshotUrl
    });
    return;
  }

  if (info.menuItemId === MENU_IDS.SCAN_AREA) {
    await startAreaScanForTab(tab);
    return;
  }

  if (info.menuItemId === MENU_IDS.GEN_LINK && info.linkUrl) {
    await sendToTab(tab, {
      type: "SHOW_GENERATED_QR",
      text: info.linkUrl,
      title: t("titleLinkQr", "链接二维码")
    });
    return;
  }

  if (info.menuItemId === MENU_IDS.GEN_SELECTION && info.selectionText) {
    await sendToTab(tab, {
      type: "SHOW_GENERATED_QR",
      text: info.selectionText,
      title: t("titleSelectionQr", "选中文本二维码")
    });
    return;
  }

  if (info.menuItemId === MENU_IDS.GEN_PAGE && (info.pageUrl || tab.url)) {
    await sendToTab(tab, {
      type: "SHOW_GENERATED_QR",
      text: info.pageUrl || tab.url,
      title: t("titlePageQr", "当前网页二维码")
    });
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "area-scan") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) await startAreaScanForTab(tab);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  if (msg.type === "CAPTURE_TAB") {
    (async () => {
      try {
        let winId = sender && sender.tab ? sender.tab.windowId : undefined;
        if (winId === undefined) {
          const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
          winId = activeTab ? activeTab.windowId : undefined;
        }
        const dataUrl = await chrome.tabs.captureVisibleTab(winId, { format: "png" });
        sendResponse({ ok: true, dataUrl });
      } catch (err) {
        sendResponse({ ok: false, error: err && err.message ? err.message : t("errCaptureFail", "截图失败") });
      }
    })();
    return true;
  }

  if (msg.type === "START_AREA_SCAN") {
    (async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const res = await startAreaScanForTab(tab);
      sendResponse(res);
    })();
    return true;
  }

  if (msg.type === "OPEN_TAB") {
    const raw = String(msg.url || "").trim();
    if (/^https?:\/\//i.test(raw)) {
      chrome.tabs.create({ url: raw }, () => {
        void chrome.runtime.lastError;
      });
      sendResponse({ ok: true });
    } else {
      sendResponse({ ok: false, error: t("errHttpOnly", "仅支持打开 http/https 链接") });
    }
    return false;
  }

  return false;
});
