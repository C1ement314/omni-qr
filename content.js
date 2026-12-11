// 全能二维码 (OmniQR) — 网页内框选扫码与极简浮窗（Shadow DOM 完全隔离样式）
(function () {
  if (window.__OMNI_QR_CONTENT_LOADED__) return;
  window.__OMNI_QR_CONTENT_LOADED__ = true;

  const U = window.OmniQRUtils;
  let lastTarget = null;
  let hostEl = null;
  let shadow = null;
  let activeOverlay = null;
  let overlayCleanup = null;
  let activeCard = null;
  let cardEscHandler = null;

  function tr(key, fallback, subs) {
    try {
      const msg = chrome.i18n.getMessage(key, subs);
      if (msg) return msg;
    } catch (_) {
      // 忽略异常走兜底文案
    }
    let out = fallback;
    if (Array.isArray(subs)) {
      subs.forEach((v, i) => {
        out = out.replace("$" + (i + 1), String(v));
      });
    }
    return out;
  }

  document.addEventListener(
    "contextmenu",
    (ev) => {
      const path = typeof ev.composedPath === "function" ? ev.composedPath() : null;
      lastTarget = (path && path.length > 0 ? path[0] : ev.target) || null;
    },
    true
  );

  function ensureShadow() {
    if (hostEl && document.documentElement.contains(hostEl) && shadow) {
      return shadow;
    }
    hostEl = document.createElement("div");
    hostEl.id = "omniqr-shadow-host";
    hostEl.style.all = "initial";
    hostEl.style.position = "fixed";
    hostEl.style.top = "0";
    hostEl.style.left = "0";
    hostEl.style.width = "0";
    hostEl.style.height = "0";
    hostEl.style.zIndex = "2147483647";
    shadow = hostEl.attachShadow({ mode: "open" });

    const style = document.createElement("style");
    style.textContent = `
      :host { all: initial; font-family: "Segoe UI", "Microsoft YaHei", sans-serif; }
      * { box-sizing: border-box; font-family: "Segoe UI", "Microsoft YaHei", sans-serif; }

      .oqr-overlay {
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.28);
        cursor: crosshair;
        z-index: 2147483647;
        user-select: none;
      }
      .oqr-hint {
        position: fixed;
        top: 16px;
        left: 50%;
        transform: translateX(-50%);
        background: #FFFFFF;
        color: #1F2328;
        border: 1px solid #D0D7DE;
        border-radius: 4px;
        padding: 6px 14px;
        font-size: 13px;
        line-height: 1.4;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.14);
        pointer-events: none;
      }
      .oqr-box {
        position: fixed;
        border: 1.5px solid #0969DA;
        background: rgba(9, 105, 218, 0.10);
        display: none;
        pointer-events: none;
      }

      .oqr-card {
        position: fixed;
        top: 18px;
        right: 18px;
        width: 336px;
        max-width: calc(100vw - 24px);
        background: #FFFFFF;
        color: #1F2328;
        border: 1px solid #D0D7DE;
        border-radius: 6px;
        box-shadow: 0 3px 12px rgba(0, 0, 0, 0.14);
        z-index: 2147483647;
        font-size: 13px;
        line-height: 1.45;
        overflow: hidden;
      }
      .oqr-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 8px 12px;
        background: #F6F7F8;
        border-bottom: 1px solid #E5E7EB;
        font-weight: 600;
        color: #1F2328;
      }
      .oqr-tag {
        font-size: 11px;
        font-weight: 500;
        color: #57606A;
        background: #FFFFFF;
        border: 1px solid #D8DCE3;
        border-radius: 3px;
        padding: 1px 6px;
        margin-left: 6px;
      }
      .oqr-close {
        border: none;
        background: transparent;
        color: #57606A;
        cursor: pointer;
        font-size: 16px;
        line-height: 1;
        padding: 2px 6px;
        border-radius: 4px;
      }
      .oqr-close:hover { background: #E5E7EB; color: #1F2328; }

      .oqr-body { padding: 12px; }
      .oqr-text-box {
        background: #F6F8FA;
        border: 1px solid #D8DCE3;
        border-radius: 4px;
        padding: 8px 10px;
        font-size: 12.5px;
        color: #1F2328;
        word-break: break-all;
        max-height: 140px;
        overflow-y: auto;
        user-select: text;
      }
      .oqr-wifi-row {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        padding: 4px 0;
        border-bottom: 1px solid #EAEEF2;
        font-size: 12.5px;
      }
      .oqr-wifi-row:last-child { border-bottom: none; }
      .oqr-wifi-k { color: #57606A; flex-shrink: 0; }
      .oqr-wifi-v { color: #1F2328; font-weight: 600; word-break: break-all; user-select: text; }

      .oqr-note {
        margin-top: 8px;
        font-size: 12px;
        color: #57606A;
      }
      .oqr-actions {
        display: flex;
        gap: 8px;
        margin-top: 10px;
        flex-wrap: wrap;
      }
      .oqr-btn {
        border: 1px solid #D0D7DE;
        background: #FFFFFF;
        color: #1F2328;
        border-radius: 4px;
        padding: 5px 12px;
        font-size: 12.5px;
        cursor: pointer;
        line-height: 1.4;
      }
      .oqr-btn:hover { background: #F3F4F6; }
      .oqr-btn-primary {
        border-color: #0969DA;
        background: #0969DA;
        color: #FFFFFF;
      }
      .oqr-btn-primary:hover { background: #0859B8; }
      .oqr-btn-sm {
        padding: 2px 8px;
        font-size: 12px;
      }

      .oqr-qr-wrap {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
      }
      .oqr-qr-wrap canvas {
        border: 1px solid #E5E7EB;
        border-radius: 4px;
        width: auto;
        height: auto;
        max-width: 220px;
        image-rendering: pixelated;
      }

      .oqr-multi-list {
        max-height: 240px;
        overflow-y: auto;
        border: 1px solid #D8DCE3;
        border-radius: 4px;
        background: #FFFFFF;
      }
      .oqr-multi-item {
        padding: 8px 10px;
        border-bottom: 1px solid #EAEEF2;
      }
      .oqr-multi-item:last-child { border-bottom: none; }
      .oqr-multi-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        margin-bottom: 4px;
      }
      .oqr-multi-ops {
        display: flex;
        gap: 4px;
      }
      .oqr-multi-txt {
        font-size: 12px;
        color: #1F2328;
        word-break: break-all;
        user-select: text;
      }
    `;
    shadow.appendChild(style);
    document.documentElement.appendChild(hostEl);
    return shadow;
  }

  function removeCard() {
    if (cardEscHandler) {
      window.removeEventListener("keydown", cardEscHandler, true);
      cardEscHandler = null;
    }
    if (activeCard && activeCard.parentNode) {
      activeCard.parentNode.removeChild(activeCard);
    }
    activeCard = null;
  }

  function removeOverlay() {
    if (typeof overlayCleanup === "function") {
      const fn = overlayCleanup;
      overlayCleanup = null;
      fn();
    }
    if (activeOverlay && activeOverlay.parentNode) {
      activeOverlay.parentNode.removeChild(activeOverlay);
    }
    activeOverlay = null;
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {
      // 回退到隐藏文本域复制
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "0";
      ta.style.left = "0";
      ta.style.width = "1px";
      ta.style.height = "1px";
      ta.style.opacity = "0";
      ta.style.pointerEvents = "none";
      document.body.appendChild(ta);
      ta.select();
      const ok = Boolean(document.execCommand("copy"));
      document.body.removeChild(ta);
      return ok;
    } catch (_) {
      return false;
    }
  }

  function setTimedFeedback(btn, tempText) {
    const orig = btn.dataset.origLabel || btn.textContent;
    btn.dataset.origLabel = orig;
    btn.textContent = tempText;
    clearTimeout(btn._resetTimer);
    btn._resetTimer = setTimeout(() => {
      btn.textContent = orig;
    }, 1500);
  }

  function sendMsg(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(res || { ok: false });
        });
      } catch (err) {
        resolve({ ok: false, error: err && err.message ? err.message : "Extension context invalidated" });
      }
    });
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Image load failed"));
      img.src = url;
    });
  }

  function imageToWhiteCanvas(img) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0);
    return canvas;
  }

  // 使用不含滚动条的 clientWidth/clientHeight 配合安全边界钳制计算裁切区域，并铺白底防透明 PNG 变全黑
  function cropDataUrlToCanvas(dataUrl, rect, pad = 0) {
    return loadImage(dataUrl).then((img) => {
      const vpW = Math.max(1, document.documentElement.clientWidth || window.innerWidth);
      const vpH = Math.max(1, document.documentElement.clientHeight || window.innerHeight);
      const crop = U.computeSafeCropRect(rect, vpW, vpH, img.width, img.height, pad);
      if (!crop) return null;

      const canvas = document.createElement("canvas");
      canvas.width = crop.sw;
      canvas.height = crop.sh;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, crop.sw, crop.sh);
      ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.sw, crop.sh);
      return canvas;
    });
  }

  function createCardFrame(titleText, tagText) {
    const root = ensureShadow();
    removeCard();

    const card = document.createElement("div");
    card.className = "oqr-card";

    const head = document.createElement("div");
    head.className = "oqr-head";

    const titleWrap = document.createElement("div");
    const spanTitle = document.createElement("span");
    spanTitle.textContent = titleText;
    titleWrap.appendChild(spanTitle);
    if (tagText) {
      const spanTag = document.createElement("span");
      spanTag.className = "oqr-tag";
      spanTag.textContent = tagText;
      titleWrap.appendChild(spanTag);
    }

    const closeBtn = document.createElement("button");
    closeBtn.className = "oqr-close";
    closeBtn.type = "button";
    closeBtn.textContent = "×";
    closeBtn.title = tr("btnCloseEsc", "关闭 (ESC)");
    closeBtn.addEventListener("click", removeCard);

    head.appendChild(titleWrap);
    head.appendChild(closeBtn);

    const body = document.createElement("div");
    body.className = "oqr-body";

    card.appendChild(head);
    card.appendChild(body);
    root.appendChild(card);
    activeCard = card;

    cardEscHandler = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        removeCard();
      }
    };
    window.addEventListener("keydown", cardEscHandler, true);

    return { card, body };
  }

  function showMessageCard(titleText, messageText, allowAreaRetry = false) {
    const { body } = createCardFrame(tr("extName", "全能二维码"), titleText);
    const box = document.createElement("div");
    box.className = "oqr-text-box";
    box.textContent = messageText;
    body.appendChild(box);

    const actions = document.createElement("div");
    actions.className = "oqr-actions";

    if (allowAreaRetry) {
      const retryBtn = document.createElement("button");
      retryBtn.className = "oqr-btn oqr-btn-primary";
      retryBtn.textContent = tr("btnRetryArea", "改为框选识别");
      retryBtn.addEventListener("click", () => {
        removeCard();
        startAreaSelection();
      });
      actions.appendChild(retryBtn);
    }

    const okBtn = document.createElement("button");
    okBtn.className = "oqr-btn";
    okBtn.textContent = tr("btnClose", "关闭");
    okBtn.addEventListener("click", removeCard);
    actions.appendChild(okBtn);
    body.appendChild(actions);
  }

  async function renderSingleResult(decoded) {
    const settings = await U.getSettings();
    const info = U.classifyPayload(decoded.text);

    if (settings.autoOpenUrl && info.kind === "url") {
      await sendMsg({ type: "OPEN_TAB", url: info.text });
      return;
    }

    const { body } = createCardFrame(tr("titleResult", "识别结果"), info.label);

    if (info.kind === "wifi") {
      const box = document.createElement("div");
      box.className = "oqr-text-box";
      const rows = [
        [tr("wifiSsid", "网络名称"), info.ssid],
        [tr("wifiPwd", "密码"), info.password || tr("wifiNoPwd", "(无密码)")],
        [tr("wifiAuth", "加密方式"), info.auth]
      ];
      if (info.hidden) {
        rows.push([tr("wifiHidden", "隐藏网络"), tr("yes", "是")]);
      }
      rows.forEach(([k, v]) => {
        const row = document.createElement("div");
        row.className = "oqr-wifi-row";
        const kEl = document.createElement("span");
        kEl.className = "oqr-wifi-k";
        kEl.textContent = k;
        const vEl = document.createElement("span");
        vEl.className = "oqr-wifi-v";
        vEl.textContent = v;
        row.appendChild(kEl);
        row.appendChild(vEl);
        box.appendChild(row);
      });
      body.appendChild(box);

      const actions = document.createElement("div");
      actions.className = "oqr-actions";
      if (info.password) {
        const copyPwd = document.createElement("button");
        copyPwd.className = "oqr-btn oqr-btn-primary";
        copyPwd.textContent = tr("btnCopyWifiPwd", "复制 Wi-Fi 密码");
        copyPwd.addEventListener("click", async () => {
          const ok = await copyText(info.password);
          setTimedFeedback(copyPwd, ok ? tr("msgCopiedPwd", "已复制密码") : tr("msgCopyFail", "复制失败"));
        });
        actions.appendChild(copyPwd);
      }
      const copyRaw = document.createElement("button");
      copyRaw.className = "oqr-btn";
      copyRaw.textContent = tr("btnCopyRaw", "复制原始内容");
      copyRaw.addEventListener("click", async () => {
        const ok = await copyText(info.text);
        setTimedFeedback(copyRaw, ok ? tr("msgCopied", "已复制") : tr("msgCopyFail", "复制失败"));
      });
      actions.appendChild(copyRaw);
      body.appendChild(actions);
      return;
    }

    const box = document.createElement("div");
    box.className = "oqr-text-box";
    box.textContent = info.text;
    body.appendChild(box);

    let autoCopied = false;
    if (info.kind === "text") {
      autoCopied = await copyText(info.text);
    }

    if (info.hint || autoCopied) {
      const note = document.createElement("div");
      note.className = "oqr-note";
      note.textContent = info.hint || tr("msgAutoCopied", "已自动复制到剪贴板");
      body.appendChild(note);
    }

    const actions = document.createElement("div");
    actions.className = "oqr-actions";

    if (info.isHttpUrl) {
      const openBtn = document.createElement("button");
      openBtn.className = "oqr-btn oqr-btn-primary";
      openBtn.textContent = tr("btnOpenTab", "新标签打开");
      openBtn.addEventListener("click", () => {
        sendMsg({ type: "OPEN_TAB", url: info.text });
      });
      actions.appendChild(openBtn);
    }

    const copyBtn = document.createElement("button");
    copyBtn.className = "oqr-btn" + (info.isHttpUrl ? "" : " oqr-btn-primary");
    copyBtn.textContent = tr("btnCopyContent", "复制内容");
    copyBtn.addEventListener("click", async () => {
      const ok = await copyText(info.text);
      setTimedFeedback(copyBtn, ok ? tr("msgCopied", "已复制") : tr("msgCopyFail", "复制失败"));
    });
    actions.appendChild(copyBtn);

    body.appendChild(actions);
  }

  async function handleDecodedResults(results) {
    const valid = Array.isArray(results) ? results.filter((r) => r && r.text) : [];
    if (valid.length === 0) {
      showMessageCard(
        tr("titleNoResult", "未识别到内容"),
        tr("msgNoResult", "未能从所选区域或图片中检测到清晰的二维码 / 条形码，可点击下方按钮手动框选放大区域。"),
        true
      );
      return;
    }

    for (const item of valid) {
      await U.addHistory({ action: "scan", text: item.text, format: item.format });
    }

    if (valid.length === 1) {
      await renderSingleResult(valid[0]);
      return;
    }

    const { body } = createCardFrame(
      tr("titleResult", "识别结果"),
      tr("tagFoundCount", "识别到 $1 个", [String(valid.length)])
    );
    const list = document.createElement("div");
    list.className = "oqr-multi-list";

    valid.forEach((item) => {
      const info = U.classifyPayload(item.text);
      const row = document.createElement("div");
      row.className = "oqr-multi-item";

      const top = document.createElement("div");
      top.className = "oqr-multi-top";

      const tag = document.createElement("span");
      tag.className = "oqr-tag";
      tag.style.marginLeft = "0";
      tag.textContent = info.label;

      const ops = document.createElement("div");
      ops.className = "oqr-multi-ops";

      if (info.isHttpUrl) {
        const openBtn = document.createElement("button");
        openBtn.className = "oqr-btn oqr-btn-primary oqr-btn-sm";
        openBtn.textContent = tr("btnOpen", "打开");
        openBtn.addEventListener("click", () => {
          sendMsg({ type: "OPEN_TAB", url: info.text });
        });
        ops.appendChild(openBtn);
      }

      const cpBtn = document.createElement("button");
      cpBtn.className = "oqr-btn oqr-btn-sm";
      cpBtn.textContent = tr("btnCopy", "复制");
      cpBtn.addEventListener("click", async () => {
        const ok = await copyText(info.text);
        setTimedFeedback(cpBtn, ok ? tr("msgCopied", "已复制") : tr("msgCopyFail", "失败"));
      });
      ops.appendChild(cpBtn);

      top.appendChild(tag);
      top.appendChild(ops);

      const txt = document.createElement("div");
      txt.className = "oqr-multi-txt";
      txt.textContent = info.text;

      row.appendChild(top);
      row.appendChild(txt);
      list.appendChild(row);
    });

    body.appendChild(list);
  }

  async function showGeneratedCard(text, titleText) {
    const clean = String(text || "").trim();
    if (!clean) return;
    const settings = await U.getSettings();
    const ec = settings.defaultEc || "M";
    const dlSize = settings.defaultSize || 512;

    let canvas;
    try {
      canvas = U.makeQRCanvas(clean, 220, ec);
    } catch (_) {
      showMessageCard(tr("titleGenFail", "生成失败"), tr("msgTextTooLong", "文本过长，超出单个二维码最大容量。"));
      return;
    }

    await U.addHistory({ action: "gen", text: clean, format: "qr_code" });

    const { body } = createCardFrame(tr("extName", "全能二维码"), titleText || tr("tagGenerated", "已生成"));
    const wrap = document.createElement("div");
    wrap.className = "oqr-qr-wrap";
    wrap.appendChild(canvas);

    const txtBox = document.createElement("div");
    txtBox.className = "oqr-text-box";
    txtBox.style.width = "100%";
    txtBox.style.maxHeight = "72px";
    txtBox.textContent = clean;
    wrap.appendChild(txtBox);

    const actions = document.createElement("div");
    actions.className = "oqr-actions";
    actions.style.width = "100%";

    const dlBtn = document.createElement("button");
    dlBtn.className = "oqr-btn oqr-btn-primary";
    dlBtn.textContent = tr("btnDownloadPng", "下载 PNG");
    dlBtn.addEventListener("click", () => {
      const hiRes = U.makeQRCanvas(clean, dlSize, ec);
      const a = document.createElement("a");
      a.href = hiRes.toDataURL("image/png");
      a.download = "OmniQR_" + Date.now() + ".png";
      a.click();
    });

    const cpBtn = document.createElement("button");
    cpBtn.className = "oqr-btn";
    cpBtn.textContent = tr("btnCopyContent", "复制内容");
    cpBtn.addEventListener("click", async () => {
      const ok = await copyText(clean);
      setTimedFeedback(cpBtn, ok ? tr("msgCopied", "已复制") : tr("msgCopyFail", "复制失败"));
    });

    actions.appendChild(dlBtn);
    actions.appendChild(cpBtn);
    wrap.appendChild(actions);
    body.appendChild(wrap);
  }

  function startAreaSelection() {
    const root = ensureShadow();
    removeOverlay();
    removeCard();

    const overlay = document.createElement("div");
    overlay.className = "oqr-overlay";

    const hint = document.createElement("div");
    hint.className = "oqr-hint";
    hint.textContent = tr("msgDragHint", "拖动鼠标框选二维码区域，按 ESC 取消");

    const box = document.createElement("div");
    box.className = "oqr-box";

    overlay.appendChild(hint);
    overlay.appendChild(box);
    root.appendChild(overlay);
    activeOverlay = overlay;

    let startX = 0;
    let startY = 0;
    let dragging = false;

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        removeOverlay();
      }
    };

    const onMouseMove = (e) => {
      if (!dragging) return;
      const left = Math.min(startX, e.clientX);
      const top = Math.min(startY, e.clientY);
      const width = Math.abs(e.clientX - startX);
      const height = Math.abs(e.clientY - startY);
      box.style.left = left + "px";
      box.style.top = top + "px";
      box.style.width = width + "px";
      box.style.height = height + "px";
    };

    const onMouseUp = async (e) => {
      if (!dragging) return;
      dragging = false;
      const left = Math.min(startX, e.clientX);
      const top = Math.min(startY, e.clientY);
      const width = Math.abs(e.clientX - startX);
      const height = Math.abs(e.clientY - startY);
      removeOverlay();

      if (width < 12 || height < 12) return;

      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const cap = await sendMsg({ type: "CAPTURE_TAB" });
      if (!cap || !cap.ok || !cap.dataUrl) {
        showMessageCard(
          tr("titleCaptureFail", "截图失败"),
          tr("msgCaptureFail", "无法截取当前网页画面，请重试或改用插件弹窗粘贴截图识别。")
        );
        return;
      }
      try {
        const canvas = await cropDataUrlToCanvas(cap.dataUrl, { left, top, width, height }, 0);
        if (!canvas) {
          showMessageCard(tr("titleNoResult", "未识别到内容"), tr("msgAreaTooSmall", "框选区域过小或位于可见视口之外，请重新框选。"), true);
          return;
        }
        const results = await U.decodeCanvasAll(canvas, { multiTile: false });
        await handleDecodedResults(results);
      } catch (_) {
        showMessageCard(tr("titleScanFail", "识别失败"), tr("msgDecodeErr", "图片解码过程中出现异常，请重试。"), true);
      }
    };

    overlayCleanup = () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("mousemove", onMouseMove, true);
      window.removeEventListener("mouseup", onMouseUp, true);
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("mousemove", onMouseMove, true);
    window.addEventListener("mouseup", onMouseUp, true);

    overlay.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      box.style.left = startX + "px";
      box.style.top = startY + "px";
      box.style.width = "0px";
      box.style.height = "0px";
      box.style.display = "block";
    });
  }

  function isElementVisible(el) {
    if (!el || typeof el.getBoundingClientRect !== "function") return null;
    const r = el.getBoundingClientRect();
    const vpW = document.documentElement.clientWidth || window.innerWidth;
    const vpH = document.documentElement.clientHeight || window.innerHeight;
    if (r.width < 12 || r.height < 12) return null;
    if (r.right <= 0 || r.bottom <= 0 || r.left >= vpW || r.top >= vpH) return null;
    return r;
  }

  function matchImgUrl(im, srcUrl, targetPath) {
    if (!srcUrl) return false;
    if (im.currentSrc === srcUrl || im.src === srcUrl) return true;
    return Boolean(targetPath && targetPath !== "/" && im.src && im.src.includes(targetPath));
  }

  function collectShadowImages(rootNode, acc = []) {
    const all = rootNode.querySelectorAll("*");
    for (const el of all) {
      if (el.shadowRoot) {
        const imgs = el.shadowRoot.querySelectorAll("img");
        for (const im of imgs) acc.push(im);
        collectShadowImages(el.shadowRoot, acc);
      }
    }
    return acc;
  }

  function findVisibleImgBySrc(srcUrl) {
    let targetPath = "";
    if (srcUrl) {
      try {
        targetPath = new URL(srcUrl).pathname;
      } catch (_) {
        targetPath = "";
      }
    }

    // 校验 lastTarget 确实为目标图片/画布（防止 Shadow Host 或透明遮罩容器误命中）
    if (lastTarget) {
      const vr = isElementVisible(lastTarget);
      if (vr) {
        const tag = String(lastTarget.tagName || "").toUpperCase();
        if (tag === "IMG") {
          if (!srcUrl || matchImgUrl(lastTarget, srcUrl, targetPath)) {
            return { el: lastTarget, rect: vr };
          }
        } else if (!srcUrl && (tag === "CANVAS" || tag === "SVG")) {
          return { el: lastTarget, rect: vr };
        }
      }
    }

    if (!srcUrl) return null;

    // 优先浅层扫描页面普通 <img>
    const shallowImgs = document.querySelectorAll("img");
    for (const im of shallowImgs) {
      if (im.currentSrc === srcUrl || im.src === srcUrl) {
        const r = isElementVisible(im);
        if (r) return { el: im, rect: r };
      }
    }
    if (targetPath && targetPath !== "/") {
      for (const im of shallowImgs) {
        if (im.src && im.src.includes(targetPath)) {
          const r = isElementVisible(im);
          if (r) return { el: im, rect: r };
        }
      }
    }

    // 仅浅层未命中时再遍历开放 Shadow DOM
    const shadowImgs = collectShadowImages(document);
    for (const im of shadowImgs) {
      if (matchImgUrl(im, srcUrl, targetPath)) {
        const r = isElementVisible(im);
        if (r) return { el: im, rect: r };
      }
    }

    return null;
  }

  async function scanRightClickedImage(srcUrl, screenshotUrl) {
    let results = [];
    const hitImg = findVisibleImgBySrc(srcUrl);

    // 策略1：纯本地 data:/blob: 链接直接铺白底解码（零网络请求）
    if (srcUrl && /^(data|blob):/i.test(srcUrl)) {
      try {
        const img = await loadImage(srcUrl);
        results = await U.decodeCanvasAll(imageToWhiteCanvas(img), { multiTile: false });
      } catch (_) {
        results = [];
      }
    }

    // 策略2：页面内已加载且同源允许读取的 <img> 直接原生分辨率解码（先铺白底，零网络请求）
    if (
      results.length === 0 &&
      hitImg &&
      hitImg.el &&
      hitImg.el.tagName === "IMG" &&
      hitImg.el.complete &&
      hitImg.el.naturalWidth > 0
    ) {
      try {
        const c = imageToWhiteCanvas(hitImg.el);
        const ctx = c.getContext("2d", { willReadFrequently: true });
        // 若跨域污染，getImageData 会抛 SecurityError，安全捕获后直接走策略3截图裁切
        ctx.getImageData(0, 0, 1, 1);
        results = await U.decodeCanvasAll(c, { multiTile: false });
      } catch (_) {
        results = [];
      }
    }

    // 策略3：从标签页可见截图中按安全钳制边界裁切识别
    if (results.length === 0 && screenshotUrl) {
      if (hitImg && hitImg.rect) {
        try {
          const cropped = await cropDataUrlToCanvas(screenshotUrl, hitImg.rect, 8);
          if (cropped) {
            results = await U.decodeCanvasAll(cropped, { multiTile: false });
          }
        } catch (_) {
          results = [];
        }
      }

      // 策略4：全屏截图多块扫描兜底
      if (results.length === 0) {
        try {
          const fullImg = await loadImage(screenshotUrl);
          results = await U.decodeCanvasAll(imageToWhiteCanvas(fullImg), { multiTile: true });
        } catch (_) {
          results = [];
        }
      }
    }

    await handleDecodedResults(results);
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return false;
    if (msg.type === "OMNIQR_PING") {
      sendResponse({ ok: true });
      return false;
    }
    if (msg.type === "START_AREA_SELECT") {
      startAreaSelection();
    } else if (msg.type === "SCAN_RIGHT_CLICKED_IMAGE") {
      scanRightClickedImage(msg.srcUrl, msg.screenshotUrl);
    } else if (msg.type === "SHOW_GENERATED_QR") {
      showGeneratedCard(msg.text, msg.title);
    }
    return false;
  });
})();
