/**
 * Detects embedded in-app browsers (WhatsApp, Instagram, Facebook, Telegram, Snapchat, WebViews)
 * where Google OAuth blocks sign-in with `403 disallowed_useragent`, and builds an "Open in Chrome" URL.
 */

export type InAppBrowserInfo = {
  isInApp: boolean;
  appName: string | null;
  platform: "android" | "ios" | "other";
};

const KNOWN_IN_APP_PATTERNS: ReadonlyArray<{ pattern: RegExp; name: string }> = [
  { pattern: /Instagram/i, name: "Instagram" },
  { pattern: /FBAN|FBAV|FB_IAB|Messenger/i, name: "Facebook" },
  { pattern: /WhatsApp/i, name: "WhatsApp" },
  { pattern: /Snapchat/i, name: "Snapchat" },
  { pattern: /Telegram/i, name: "Telegram" },
  { pattern: /LinkedInApp/i, name: "LinkedIn" },
  { pattern: /\bLine\//i, name: "Line" },
  { pattern: /MicroMessenger/i, name: "WeChat" },
  { pattern: /Twitter|TwitterAndroid/i, name: "X / Twitter" },
  { pattern: /BytedanceWebview|TikTok|musical_ly/i, name: "TikTok" },
  { pattern: /Pinterest/i, name: "Pinterest" },
];

export function detectInAppBrowser(userAgent: string): InAppBrowserInfo {
  const ua = userAgent || "";
  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const platform: InAppBrowserInfo["platform"] = isAndroid ? "android" : isIOS ? "ios" : "other";

  for (const { pattern, name } of KNOWN_IN_APP_PATTERNS) {
    if (pattern.test(ua)) {
      return { isInApp: true, appName: name, platform };
    }
  }

  // Generic Android WebView marker (`; wv)` or `Version/x.y Chrome/...` inside Android WebView)
  if (isAndroid && (/;\s*wv\)/i.test(ua) || (/\bVersion\/\d+\.\d+/i.test(ua) && /\bChrome\/\d+/i.test(ua)))) {
    return { isInApp: true, appName: null, platform };
  }

  // Generic iOS WKWebView: AppleWebKit without Safari/ or third-party iOS browser markers (CriOS/FxiOS/EdgiOS)
  if (
    isIOS &&
    /AppleWebKit/i.test(ua) &&
    !/Safari\//i.test(ua) &&
    !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua)
  ) {
    return { isInApp: true, appName: null, platform };
  }

  return { isInApp: false, appName: null, platform };
}

export function buildOpenInChromeUrl(currentUrl: string, userAgent = ""): string {
  try {
    const u = new URL(currentUrl);
    const scheme = u.protocol.replace(":", "") || "https";
    const hostAndPath = `${u.host}${u.pathname}${u.search}${u.hash}`;
    const info = detectInAppBrowser(userAgent);
    if (info.platform === "android") {
      return `intent://${hostAndPath}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(currentUrl)};end`;
    }
    if (info.platform === "ios") {
      return `${scheme === "http" ? "googlechrome" : "googlechromes"}://${hostAndPath}`;
    }
    return currentUrl;
  } catch {
    return currentUrl;
  }
}

export function isGoogleDisallowedUserAgentError(raw: string): boolean {
  return /disallowed_useragent|use secure browsers|403.*disallowed|embedded.*browser|webview/i.test(raw);
}
