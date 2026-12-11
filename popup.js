// 全能二维码 (OmniQR) — Popup 交互逻辑
(function () {
  const U = window.OmniQRUtils;

  const tabs = document.querySelectorAll(".tab");
  const panels = document.querySelectorAll(".panel");
  const toggleSettingsBtn = document.getElementById("toggleSettingsBtn");
  const settingsBar = document.getElementById("settingsBar");
  const autoOpenCheckbox = document.getElementById("autoOpenCheckbox");
  const sizeSelect = document.getElementById("sizeSelect");

  const genCanvas = document.getElementById("genCanvas");
  const genPlaceholder = document.getElementById("genPlaceholder");
  const genError = document.getElementById("genError");
  const genInput = document.getElementById("genInput");
  const usePageUrlBtn = document.getElementById("usePageUrlBtn");
  const ecSelect = document.getElementById("ecSelect");
  const copyQrImgBtn = document.getElementById("copyQrImgBtn");
  const downloadQrBtn = document.getElementById("downloadQrBtn");

  const areaScanBtn = document.getElementById("areaScanBtn");
  const fullPageScanBtn = document.getElementById("fullPageScanBtn");
  const dropZone = document.getElementById("dropZone");
  const fileInput = document.getElementById("fileInput");
  const scanResultBox = document.getElementById("scanResultBox");
  const scanResultType = document.getElementById("scanResultType");
  const scanStatusNote = document.getElementById("scanStatusNote");
  const scanResultContent = document.getElementById("scanResultContent");
  const scanResultActions = document.getElementById("scanResultActions");

  const historyList = document.getElementById("historyList");
  const clearHistoryBtn = document.getElementById("clearHistoryBtn");

  let activeTabUrl = "";

  function tr(key, fallback, subs) {
    try {
      if (typeof chrome !== "undefined" && chrome.i18n && chrome.i18n.getMessage) {
        const msg = chrome.i18n.getMessage(key, subs);
        if (msg) return msg;
      }
    } catch (_) {
      // 忽略预览环境异常
    }
    let out = fallback;
    if (Array.isArray(subs)) {
      subs.forEach((v, i) => {
        out = out.replace("$" + (i + 1), String(v));
      });
    }
    return out;
  }

  function applyI18n() {
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const val = tr(el.dataset.i18n, "");
      if (val) el.textContent = val;
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const val = tr(el.dataset.i18nPlaceholder, "");
      if (val) el.placeholder = val;
    });
    document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
      const val = tr(el.dataset.i18nAria, "");
      if (val) el.setAttribute("aria-label", val);
    });
  }

  function switchTab(target) {
    tabs.forEach((t) => t.classList.toggle("active", t.dataset.tab === target));
    panels.forEach((p) => p.classList.toggle("active", p.id === "panel-" + target));
    if (target === "history") {
      renderHistory();
    }
  }

  tabs.forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  toggleSettingsBtn.addEventListener("click", () => {
    settingsBar.classList.toggle("hidden");
  });

  autoOpenCheckbox.addEventListener("change", async () => {
    await U.saveSettings({ autoOpenUrl: autoOpenCheckbox.checked });
  });

  sizeSelect.addEventListener("change", async () => {
    const val = parseInt(sizeSelect.value, 10);
    if ([256, 512, 1024].includes(val)) {
      await U.saveSettings({ defaultSize: val });
    }
  });

  function setTimedFeedback(btn, tempText) {
    const orig = btn.dataset.origLabel || btn.textContent;
    btn.dataset.origLabel = orig;
    btn.textContent = tempText;
    clearTimeout(btn._resetTimer);
    btn._resetTimer = setTimeout(() => {
      btn.textContent = orig;
    }, 1400);
  }

  function openExternalUrl(url) {
    if (!/^https?:\/\//i.test(url)) return;
    if (typeof chrome !== "undefined" && chrome.tabs && chrome.tabs.create) {
      chrome.tabs.create({ url }, () => {
        void (chrome.runtime && chrome.runtime.lastError);
      });
    } else {
      window.open(url, "_blank", "noopener");
    }
  }

  function renderQR() {
    const text = genInput.value.trim();
    genError.classList.add("hidden");
    if (!text) {
      genCanvas.classList.add("hidden");
      genPlaceholder.classList.remove("hidden");
      return;
    }
    try {
      U.makeQRCanvas(text, 204, ecSelect.value, genCanvas);
      genCanvas.classList.remove("hidden");
      genPlaceholder.classList.add("hidden");
    } catch (_) {
      genCanvas.classList.add("hidden");
      genPlaceholder.classList.add("hidden");
      genError.textContent = tr("msgTextTooLong", "内容过长，请精简文本或调低纠错等级");
      genError.classList.remove("hidden");
    }
  }

  let genTimer = null;
  genInput.addEventListener("input", () => {
    clearTimeout(genTimer);
    genTimer = setTimeout(renderQR, 120);
  });

  ecSelect.addEventListener("change", () => {
    U.saveSettings({ defaultEc: ecSelect.value });
    renderQR();
  });

  usePageUrlBtn.addEventListener("click", () => {
    if (activeTabUrl) {
      genInput.value = activeTabUrl;
      renderQR();
    } else {
      setTimedFeedback(usePageUrlBtn, tr("msgNoPageUrl", "当前页无网址"));
    }
  });

  downloadQrBtn.addEventListener("click", async () => {
    const text = genInput.value.trim();
    if (!text) return;
    try {
      const settings = await U.getSettings();
      const exportSize = [256, 512, 1024].includes(settings.defaultSize) ? settings.defaultSize : 512;
      const hi = U.makeQRCanvas(text, exportSize, ecSelect.value);
      const a = document.createElement("a");
      a.href = hi.toDataURL("image/png");
      a.download = "OmniQR_" + Date.now() + ".png";
      a.click();
      await U.addHistory({ action: "gen", text, format: "qr_code" });
    } catch (_) {
      genError.textContent = tr("msgDownloadFail", "无法生成下载图片");
      genError.classList.remove("hidden");
    }
  });

  copyQrImgBtn.addEventListener("click", async () => {
    const text = genInput.value.trim();
    if (!text) return;
    try {
      if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
        setTimedFeedback(copyQrImgBtn, tr("msgUnsupported", "不支持"));
        return;
      }
      const hi = U.makeQRCanvas(text, 400, ecSelect.value);
      const blob = await new Promise((resolve) => hi.toBlob(resolve, "image/png"));
      if (!blob) {
        setTimedFeedback(copyQrImgBtn, tr("msgFailed", "失败"));
        return;
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setTimedFeedback(copyQrImgBtn, tr("msgCopied", "已复制"));
      await U.addHistory({ action: "gen", text, format: "qr_code" });
    } catch (_) {
      setTimedFeedback(copyQrImgBtn, tr("msgUnsupported", "不支持"));
    }
  });

  async function copyText(str) {
    try {
      await navigator.clipboard.writeText(str);
      return true;
    } catch (_) {
      return false;
    }
  }

  function showScanMessage(tagLabel, message) {
    scanResultBox.classList.remove("hidden");
    scanResultType.textContent = tagLabel;
    scanStatusNote.textContent = "";
    scanResultContent.className = "result-text";
    scanResultContent.style.whiteSpace = "normal";
    scanResultContent.textContent = message;
    scanResultActions.innerHTML = "";
  }

  async function displayScanResults(results) {
    const valid = Array.isArray(results) ? results.filter((r) => r && r.text) : [];
    if (valid.length === 0) {
      showScanMessage(tr("tagNotFound", "未识别"), tr("msgNotFoundPopup", "未在图片或画面中检测到清晰的二维码或条形码。"));
      return;
    }

    for (const item of valid) {
      await U.addHistory({ action: "scan", text: item.text, format: item.format });
    }

    if (valid.length === 1) {
      const decoded = valid[0];
      const info = U.classifyPayload(decoded.text);
      const settings = await U.getSettings();

      if (settings.autoOpenUrl && info.kind === "url" && typeof chrome !== "undefined" && chrome.tabs) {
        chrome.tabs.create({ url: info.text }, () => {
          void (chrome.runtime && chrome.runtime.lastError);
        });
        return;
      }

      scanResultBox.classList.remove("hidden");
      scanResultType.textContent = info.label;
      scanStatusNote.textContent = "";
      scanResultContent.className = "result-text";
      scanResultActions.innerHTML = "";

      if (info.kind === "wifi") {
        const lines = [
          `${tr("wifiSsid", "网络")}: ${info.ssid}`,
          `${tr("wifiPwd", "密码")}: ${info.password || tr("wifiNoPwd", "(无密码)")}`,
          `${tr("wifiAuth", "加密")}: ${info.auth}`
        ];
        if (info.hidden) {
          lines.push(`${tr("wifiHidden", "隐藏网络")}: ${tr("yes", "是")}`);
        }
        scanResultContent.textContent = lines.join("\n");
        scanResultContent.style.whiteSpace = "pre-line";
      } else {
        scanResultContent.style.whiteSpace = "normal";
        scanResultContent.textContent = info.text;
      }

      if (info.kind === "text") {
        const ok = await copyText(info.text);
        if (ok) scanStatusNote.textContent = tr("msgCopied", "已复制");
      } else if (info.hint) {
        scanStatusNote.textContent = tr("msgNeedAppShort", "需手机 App 打开");
      }

      if (info.isHttpUrl) {
        const openBtn = document.createElement("button");
        openBtn.className = "btn btn-primary";
        openBtn.textContent = tr("btnOpenTab", "新标签打开");
        openBtn.addEventListener("click", () => openExternalUrl(info.text));
        scanResultActions.appendChild(openBtn);
      }

      const cpBtn = document.createElement("button");
      cpBtn.className = info.isHttpUrl ? "btn" : "btn btn-primary";
      cpBtn.textContent =
        info.kind === "wifi" && info.password
          ? tr("btnCopyWifiPwd", "复制 Wi-Fi 密码")
          : tr("btnCopyContent", "复制内容");
      cpBtn.addEventListener("click", async () => {
        const val = info.kind === "wifi" && info.password ? info.password : info.text;
        const ok = await copyText(val);
        setTimedFeedback(cpBtn, ok ? tr("msgCopied", "已复制") : tr("msgFailed", "失败"));
      });
      scanResultActions.appendChild(cpBtn);
      return;
    }

    scanResultBox.classList.remove("hidden");
    scanResultType.textContent = tr("tagFoundCount", "识别到 $1 个", [String(valid.length)]);
    scanStatusNote.textContent = "";
    scanResultContent.className = "";
    scanResultContent.innerHTML = "";
    scanResultActions.innerHTML = "";

    const list = document.createElement("div");
    list.className = "multi-result-list";
    valid.forEach((item) => {
      const info = U.classifyPayload(item.text);
      const row = document.createElement("div");
      row.className = "multi-result-item";

      const top = document.createElement("div");
      top.className = "multi-result-top";

      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = info.label;

      const ops = document.createElement("div");
      ops.className = "multi-result-ops";

      if (info.isHttpUrl) {
        const openBtn = document.createElement("button");
        openBtn.className = "btn-link";
        openBtn.textContent = tr("btnOpen", "打开");
        openBtn.addEventListener("click", () => openExternalUrl(info.text));
        ops.appendChild(openBtn);
      }

      const cpBtn = document.createElement("button");
      cpBtn.className = "btn-link";
      cpBtn.textContent = tr("btnCopy", "复制");
      cpBtn.addEventListener("click", async () => {
        const ok = await copyText(info.text);
        setTimedFeedback(cpBtn, ok ? tr("msgCopied", "已复制") : tr("msgFailed", "失败"));
      });
      ops.appendChild(cpBtn);

      top.appendChild(tag);
      top.appendChild(ops);

      const txt = document.createElement("div");
      txt.className = "multi-result-txt";
      txt.textContent = info.text;

      row.appendChild(top);
      row.appendChild(txt);
      list.appendChild(row);
    });

    scanResultContent.appendChild(list);
  }

  async function decodeImageSourceAll(srcUrl, options = {}) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = async () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0);
        const res = await U.decodeCanvasAll(c, options);
        resolve(res);
      };
      img.onerror = () => resolve([]);
      img.src = srcUrl;
    });
  }

  async function handleFileOrBlob(file) {
    if (!file) return;
    showScanMessage(tr("tagScanning", "识别中"), tr("msgScanningImg", "正在本地离线解码，请稍候..."));
    const url = URL.createObjectURL(file);
    try {
      const res = await decodeImageSourceAll(url, { multiTile: true });
      await displayScanResults(res);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  dropZone.addEventListener("click", () => fileInput.click());
  dropZone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener("change", (e) => {
    if (e.target.files && e.target.files[0]) {
      handleFileOrBlob(e.target.files[0]);
    }
    fileInput.value = "";
  });

  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("dragover");
  });
  dropZone.addEventListener("dragleave", () => dropZone.classList.remove("dragover"));
  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("dragover");
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
      switchTab("scan");
      handleFileOrBlob(e.dataTransfer.files[0]);
    }
  });

  document.addEventListener("paste", (e) => {
    const dt = e.clipboardData;
    const items = dt && dt.items;
    if (!items) return;

    // 若焦点在文本输入框且剪贴板含纯文本，保留正常文本粘贴体验，不强行跳到识图页
    if (document.activeElement === genInput && dt.types && Array.from(dt.types).includes("text/plain")) {
      return;
    }

    for (const item of items) {
      if (item.type && item.type.startsWith("image/")) {
        const blob = item.getAsFile();
        if (blob) {
          switchTab("scan");
          handleFileOrBlob(blob);
          return;
        }
      }
    }
  });

  areaScanBtn.addEventListener("click", () => {
    if (typeof chrome === "undefined" || !chrome.runtime) {
      showScanMessage(tr("tagTip", "提示"), tr("msgNeedExtEnv", "请在浏览器扩展环境中运行此操作。"));
      return;
    }
    chrome.runtime.sendMessage({ type: "START_AREA_SCAN" }, (res) => {
      if (chrome.runtime.lastError) {
        showScanMessage(tr("tagTip", "提示"), chrome.runtime.lastError.message || tr("msgAreaUnsupported", "当前页面不支持框选，可使用下方贴图或扫可见画面功能。"));
        return;
      }
      if (res && res.ok) {
        window.close();
      } else {
        showScanMessage(tr("tagTip", "提示"), (res && res.error) || tr("msgAreaUnsupported", "当前页面不支持框选，可使用下方贴图或扫可见画面功能。"));
      }
    });
  });

  fullPageScanBtn.addEventListener("click", () => {
    if (typeof chrome === "undefined" || !chrome.runtime) {
      showScanMessage(tr("tagTip", "提示"), tr("msgNeedExtEnv", "请在浏览器扩展环境中运行此操作。"));
      return;
    }
    showScanMessage(tr("tagScanning", "识别中"), tr("msgScanningTab", "正在截取并扫描当前可见画面，请稍候..."));
    chrome.runtime.sendMessage({ type: "CAPTURE_TAB" }, async (res) => {
      if (chrome.runtime.lastError || !res || !res.ok || !res.dataUrl) {
        showScanMessage(tr("titleCaptureFail", "截图失败"), tr("msgCaptureRestricted", "无法读取当前标签页画面（系统设置页通常受浏览器保护）。"));
        return;
      }
      const decodedList = await decodeImageSourceAll(res.dataUrl, { multiTile: true });
      await displayScanResults(decodedList);
    });
  });

  function formatShortTime(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    if (d.toDateString() === now.toDateString()) {
      return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  async function renderHistory() {
    const list = await U.getHistory();
    historyList.innerHTML = "";
    if (list.length === 0) {
      const empty = document.createElement("div");
      empty.className = "history-empty";
      empty.textContent = tr("historyEmpty", "暂无记录");
      historyList.appendChild(empty);
      return;
    }
    const clickTip = tr("tooltipClickGen", "点击重新生成二维码");
    list.forEach((item) => {
      const row = document.createElement("div");
      row.className = "history-item";

      const tag = document.createElement("span");
      tag.className = "tag";
      tag.textContent = item.action === "gen" ? tr("tagGen", "生成") : tr("tagScan", "识别");

      const main = document.createElement("div");
      main.className = "history-main";
      main.title = clickTip + "\n" + item.text;
      main.addEventListener("click", () => {
        genInput.value = item.text;
        renderQR();
        switchTab("gen");
      });

      const txt = document.createElement("div");
      txt.className = "history-text";
      txt.textContent = item.text;

      const tm = document.createElement("div");
      tm.className = "history-time";
      tm.textContent = formatShortTime(item.time);

      main.appendChild(txt);
      if (tm.textContent) main.appendChild(tm);

      const ops = document.createElement("div");
      ops.className = "history-ops";

      if (/^https?:\/\//i.test(item.text)) {
        const open = document.createElement("button");
        open.className = "btn-link";
        open.textContent = tr("btnOpen", "打开");
        open.addEventListener("click", () => openExternalUrl(item.text));
        ops.appendChild(open);
      }

      const toQr = document.createElement("button");
      toQr.className = "btn-link";
      toQr.textContent = tr("btnToQr", "生码");
      toQr.addEventListener("click", () => {
        genInput.value = item.text;
        renderQR();
        switchTab("gen");
      });
      ops.appendChild(toQr);

      const cp = document.createElement("button");
      cp.className = "btn-link";
      cp.textContent = tr("btnCopy", "复制");
      cp.addEventListener("click", async () => {
        const ok = await copyText(item.text);
        setTimedFeedback(cp, ok ? tr("msgCopied", "已复制") : tr("msgFailed", "失败"));
      });

      const del = document.createElement("button");
      del.className = "btn-link danger";
      del.textContent = tr("btnDelete", "删");
      del.addEventListener("click", async () => {
        await U.removeHistory(item.id);
        renderHistory();
      });

      ops.appendChild(cp);
      ops.appendChild(del);

      row.appendChild(tag);
      row.appendChild(main);
      row.appendChild(ops);
      historyList.appendChild(row);
    });
  }

  clearHistoryBtn.addEventListener("click", async () => {
    await U.clearHistory();
    renderHistory();
  });

  async function init() {
    applyI18n();
    const settings = await U.getSettings();
    autoOpenCheckbox.checked = Boolean(settings.autoOpenUrl);
    if (["L", "M", "Q", "H"].includes(settings.defaultEc)) {
      ecSelect.value = settings.defaultEc;
    }
    if ([256, 512, 1024].includes(settings.defaultSize)) {
      sizeSelect.value = String(settings.defaultSize);
    }

    if (typeof chrome !== "undefined" && chrome.tabs && chrome.tabs.query) {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabsRes) => {
        if (chrome.runtime && chrome.runtime.lastError) {
          renderQR();
          return;
        }
        const t = tabsRes && tabsRes[0];
        if (t && t.url && !U.isRestrictedPageUrl(t.url)) {
          activeTabUrl = t.url;
          genInput.value = t.url;
        } else {
          activeTabUrl = "";
          genInput.value = "";
        }
        renderQR();
      });
    } else {
      activeTabUrl = "";
      genInput.value = "";
      renderQR();
    }
  }

  init();
})();
