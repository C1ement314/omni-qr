# 隐私政策 / Privacy Policy — 全能二维码 (OmniQR)

最后更新 / Last Updated: 2026-12-11

---

## 中文说明

**全能二维码 (OmniQR)** 是一款 100% 纯本地离线运行的浏览器扩展程序（Manifest V3），由 HKR Studio 维护。我们高度重视您的隐私与数据安全：

1. **不收集、不上传任何个人数据**：本扩展不会收集、记录、出售或向任何第三方服务器上传您的浏览历史、网页地址、剪切板内容、图片截图、生成的二维码内容或任何个人身份信息。
2. **零外部网络请求**：所有二维码与条形码的生成、页面框选裁切和图片解码操作均完全在您的本地浏览器内存中完成，不依赖任何外部在线接口，也不接入任何第三方统计或广告 SDK。
3. **权限最小化使用说明**：
   - `contextMenus`：用于在右键菜单添加“识别二维码 / 生成二维码”快捷入口。
   - `activeTab` & `scripting`：仅在您主动点击右键菜单、按下快捷键（如 `Alt+Q`）或点击扩展弹窗“扫当前可见画面”时，对当前活动标签页进行一次性截图识别或展示极简浮窗，不在后台静默读取或跟踪其他网页内容。
   - `storage`：仅用于将您的偏好设置（如导出尺寸、纠错等级、网址自动打开开关）与最近最多 50 条扫码/生码记录保存在本地浏览器的 `chrome.storage.local` 中，您可随时在扩展“历史”页点击【清空历史】一键删除。
4. **联系方式**：如对本扩展或隐私政策有任何疑问，请通过扩展商店开发者支持页面或项目 GitHub Issues 与我们联系。

---

## English Version

**OmniQR (全能二维码)** is a 100% offline, local-first Microsoft Edge / Chrome browser extension (Manifest V3) maintained by HKR Studio. Your privacy is respected by design:

1. **Zero Data Collection**: OmniQR does not collect, track, store remotely, sell, or transmit your browsing history, page URLs, clipboard items, screenshots, QR payloads, or any personally identifiable information to any external server.
2. **Zero External Network Requests**: All QR code and barcode encoding/decoding, region cropping, and payload parsing are executed exclusively inside your local browser memory. The extension contains no analytics, telemetry, or advertising SDKs.
3. **Minimal Permissions**:
   - `contextMenus`: Adds right-click actions for scanning images and generating QR codes from links, selected text, or the current page.
   - `activeTab` & `scripting`: Activated strictly upon explicit user interaction (clicking a context menu item, pressing `Alt+Q`, or triggering a popup scan) to capture/decode the current tab or display the minimal overlay card.
   - `storage`: Stores user preferences and up to 50 recent local history items strictly in your local browser storage (`chrome.storage.local`), which you can clear at any time in the History tab.
4. **Contact**: If you have questions about this privacy policy, please reach out via the store listing support contact or the project's GitHub repository.
