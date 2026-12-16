const GITHUB_UPDATE_ALARM = 'checkGitHubUpdates';

chrome.runtime.onInstalled.addListener(() => {
  setupAlarms();
  checkForUpdates();
  clearStaleFetchingFlag();
});

chrome.runtime.onStartup.addListener(() => {
  setupAlarms();
  checkForUpdates();
  clearStaleFetchingFlag();
});

async function clearStaleFetchingFlag() {
  const data = await chrome.storage.local.get(['isFetching019', 'fetching019StartedAt']);
  if (data.isFetching019) {
    const age = Date.now() - (data.fetching019StartedAt || 0);
    if (!data.fetching019StartedAt || age > 120000) {
      await chrome.storage.local.set({ isFetching019: false });
    }
  }
}

function setupAlarms() {
  chrome.alarms.get(GITHUB_UPDATE_ALARM, (alarm) => {
    if (!alarm) {
      chrome.alarms.create(GITHUB_UPDATE_ALARM, { periodInMinutes: 120 });
    }
  });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === GITHUB_UPDATE_ALARM) {
    checkForUpdates();
  }
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'fetch-019') {
    fetch019DataInBackground();
    sendResponse({ status: "started" });
    return true;
  }
  if (request.action === 'open-side-panel') {
    chrome.sidePanel.open({ windowId: request.windowId }).catch(console.error);
    sendResponse({ status: "opened" });
    return true;
  }
  if (request.action === 'check-updates-now') {
    checkForUpdates().then(() => sendResponse({ status: "done" }));
    return true;
  }
});

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function startKeepAlive() {
  return setInterval(() => {
    chrome.runtime.getPlatformInfo(() => {});
  }, 20000);
}

async function fetchJsonSafe(url) {
  const response = await fetch(url, { cache: 'no-store' });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`שגיאת HTTP ${response.status} מגוגל סקריפט`);
  }
  let json;
  try {
    json = JSON.parse(text);
  } catch (e) {
    if (text.includes('accounts.google.com') || text.includes('ServiceLogin')) {
      throw new Error("סקריפט הגוגל (GAS) דורש הרשאת גישה ציבורית ('כל אחד' / Anyone).");
    }
    throw new Error("תגובה לא תקינה מסקריפט הגוגל (התקבל HTML במקום JSON).");
  }
  return json;
}

function parseSurfFromHtml(html) {
  if (!html || typeof html !== 'string') return null;
  const idx = html.indexOf('boxi_takingsurf');
  if (idx === -1) return null;
  const chunk = html.substring(idx, idx + 1400);
  const spMatch = chunk.match(/data-startpoint=["']([\d.,]+)["']/i);
  const epMatch = chunk.match(/data-endpoint=["']([\d.,]+)["']/i);
  if (!spMatch || !epMatch) return null;
  const used = parseFloat(spMatch[1].replace(',', '.'));
  const total = parseFloat(epMatch[1].replace(',', '.'));
  if (isNaN(used) || isNaN(total) || total <= 0) return null;
  return {
    used,
    total,
    remaining: parseFloat((total - used).toFixed(2))
  };
}

function isHtmlIncapsulaChallenge(html) {
  if (!html || typeof html !== 'string') return false;
  if (html.includes('Incapsula incident ID')) return true;
  if (html.includes('_Incapsula_Resource') && !html.includes('boxi_') && !html.includes('firstLogin') && html.length < 5000) {
    return true;
  }
  return false;
}

function isHtmlLoggedOut(html) {
  if (!html || typeof html !== 'string') return true;
  return html.includes('firstLogin') || html.includes('data_arr[contact]') || html.includes('login_box');
}

async function fetch019ViaGas(gasUrl, userEmail) {
  const emailParam = userEmail ? `&email=${encodeURIComponent(userEmail)}` : '';
  const fetchUrl = `${gasUrl}?mode=full&t=${Date.now()}${emailParam}`;
  const json = await fetchJsonSafe(fetchUrl);
  if (json.error) {
    throw new Error(json.error);
  }
  if (json.used === undefined || json.total === undefined) {
    throw new Error("התקבלה תשובה חסרה מסקריפט הגוגל.");
  }
  return json;
}

async function waitForTabReady(tabId, timeoutMs = 18000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await sleep(600);
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        func: () => {
          const html = document.documentElement ? document.documentElement.outerHTML : '';
          const bodyText = document.body ? document.body.innerText.trim() : '';
          const hasMainIframe = !!document.getElementById('main-iframe');
          const hasIncapsulaOnly = html.includes('_Incapsula_Resource') && !html.includes('boxi_') && !html.includes('firstLogin') && bodyText.length < 40;
          const isReady = document.readyState === 'complete' && !hasMainIframe && !hasIncapsulaOnly &&
            (!!document.getElementById('boxi_takingsurf') ||
             !!document.getElementById('boxi_lobby') ||
             !!document.querySelector('form, input[name="contact"], input[name="data_arr[contact]"], .side_menu') ||
             bodyText.length > 80);
          return {
            isReady,
            hasMainIframe,
            url: location.href,
            hasSurf: !!document.getElementById('boxi_takingsurf'),
            hasLoggedOutMarker: html.includes('firstLogin') || html.includes('data_arr[contact]') || html.includes('login_box')
          };
        }
      });
      if (results && results[0] && results[0].result && results[0].result.isReady) {
        return results[0].result;
      }
    } catch (e) {}
  }
  throw new Error("אתר 019 לא נטען בזמן או נתקע בבדיקת האבטחה (Incapsula) גם בדפדפן.");
}

async function fetchSurfInTab(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: async () => {
      function extract(html) {
        const idx = html.indexOf('boxi_takingsurf');
        if (idx === -1) return null;
        const chunk = html.substring(idx, idx + 1400);
        const spMatch = chunk.match(/data-startpoint=["']([\d.,]+)["']/i);
        const epMatch = chunk.match(/data-endpoint=["']([\d.,]+)["']/i);
        if (!spMatch || !epMatch) return null;
        const used = parseFloat(spMatch[1].replace(',', '.'));
        const total = parseFloat(epMatch[1].replace(',', '.'));
        if (isNaN(used) || isNaN(total) || total <= 0) return null;
        return { used, total, remaining: parseFloat((total - used).toFixed(2)) };
      }

      const currentParsed = extract(document.documentElement.outerHTML);
      if (currentParsed) return { ok: true, data: currentParsed };

      const urls = [
        'https://019mobile.co.il/userarea/cellular/home/',
        'https://019mobile.co.il/userarea/cellular/0',
        'https://019mobile.co.il/userarea/cellular/'
      ];
      for (const u of urls) {
        try {
          const r = await fetch(u, { credentials: 'include', cache: 'no-store' });
          const txt = await r.text();
          const parsed = extract(txt);
          if (parsed) return { ok: true, data: parsed };
          if (txt.includes('firstLogin') || txt.includes('data_arr[contact]')) {
            return { needLogin: true };
          }
        } catch (e) {}
      }
      return { needLogin: false, ok: false };
    }
  });
  return results && results[0] ? results[0].result : { ok: false };
}

async function postApiInTab(tabId, formFields) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    args: [formFields],
    func: async (fields) => {
      const body = new URLSearchParams(fields).toString();
      const res = await fetch('https://019mobile.co.il/userarea/ajax/api/', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest'
        },
        body
      });
      const text = await res.text();
      return { status: res.status, text };
    }
  });
  return results && results[0] ? results[0].result : null;
}

async function fetch019ViaHybrid(gasUrl, userEmail) {
  const fastUrls = [
    'https://019mobile.co.il/userarea/cellular/home/',
    'https://019mobile.co.il/userarea/cellular/0'
  ];
  for (const u of fastUrls) {
    try {
      const res = await fetch(u, { credentials: 'include', cache: 'no-store' });
      const html = await res.text();
      if (!isHtmlIncapsulaChallenge(html)) {
        const parsed = parseSurfFromHtml(html);
        if (parsed) {
          return { ...parsed, source: 'hybrid_browser_fast' };
        }
        if (isHtmlLoggedOut(html)) break;
      }
    } catch (e) {}
  }

  let tabId = null;
  try {
    const tab = await chrome.tabs.create({
      url: 'https://019mobile.co.il/userarea/',
      active: false
    });
    tabId = tab.id;

    await waitForTabReady(tabId, 18000);

    const alreadyInCheck = await fetchSurfInTab(tabId);
    if (alreadyInCheck && alreadyInCheck.ok && alreadyInCheck.data) {
      return { ...alreadyInCheck.data, source: 'hybrid_browser_tab' };
    }

    const emailParam = userEmail ? `&email=${encodeURIComponent(userEmail)}` : '';
    const prepJson = await fetchJsonSafe(`${gasUrl}?mode=prep_otp&t=${Date.now()}${emailParam}`);

    if (prepJson.error) {
      throw new Error(prepJson.error);
    }
    if (prepJson.used !== undefined && prepJson.total !== undefined && !prepJson.version) {
      return { ...prepJson, source: 'gas_legacy_fallback' };
    }
    if (!prepJson.ok || !prepJson.version || prepJson.version < 2) {
      throw new Error("כדי להשתמש במצב היברידי יש לעדכן ולפרוס מחדש את סקריפט הגוגל (GAS v2).");
    }

    const contactEmail = userEmail || prepJson.email;
    if (!contactEmail) {
      throw new Error("לא נמצא אימייל לשליחת קוד האימות מ-019.");
    }

    const r1 = await postApiInTab(tabId, {
      'request': 'login',
      'action': 'firstLogin',
      'data_arr[action]': '1',
      'data_arr[contact]': contactEmail
    });
    if (!r1 || !r1.text) {
      throw new Error("אין תגובה משרת 019 בשלב שליחת קוד האימות.");
    }
    let j1 = {};
    try { j1 = JSON.parse(r1.text); } catch (e) {}
    if (!j1.token || j1.success !== 'y') {
      throw new Error(j1.error || "לא התקבל Token משרת 019.");
    }

    const otpJson = await fetchJsonSafe(
      `${gasUrl}?mode=get_otp&since=${encodeURIComponent(prepJson.since || 0)}&t=${Date.now()}`
    );
    if (otpJson.error) {
      throw new Error(otpJson.error);
    }
    if (!otpJson.otp) {
      throw new Error("סקריפט הגוגל לא החזיר קוד אימות.");
    }

    const r2 = await postApiInTab(tabId, {
      'request': 'login',
      'action': 'secend_login',
      'data_arr[token]': j1.token,
      'data_arr[codeInsert]': otpJson.otp
    });
    if (!r2 || !r2.text) {
      throw new Error("אין תגובה משרת 019 בשלב אימות הקוד.");
    }
    let j2 = {};
    try { j2 = JSON.parse(r2.text); } catch (e) {}
    if (j2.valid !== 'y') {
      throw new Error(j2.error || "קוד האימות נדחה ע\"י שרת 019.");
    }

    await sleep(900);
    const finalSurf = await fetchSurfInTab(tabId);
    if (finalSurf && finalSurf.ok && finalSurf.data) {
      return { ...finalSurf.data, source: 'hybrid_browser_login' };
    }

    throw new Error("ההתחברות בדפדפן הצליחה אך לא נמצאו נתוני גלישה בדף 019.");
  } finally {
    if (tabId !== null) {
      chrome.tabs.remove(tabId).catch(() => {});
    }
  }
}

async function fetch019DataInBackground() {
  const existing = await chrome.storage.local.get(['isFetching019', 'fetching019StartedAt']);
  if (existing.isFetching019 && existing.fetching019StartedAt && (Date.now() - existing.fetching019StartedAt) < 120000) {
    return;
  }

  await chrome.storage.local.set({
    isFetching019: true,
    fetching019StartedAt: Date.now(),
    last019Error: null
  });

  const keepAliveTimer = startKeepAlive();
  try {
    const data = await chrome.storage.local.get(['gasUrl', 'userEmail', 'fetch019Mode']);
    const gasUrl = data.gasUrl ? data.gasUrl.trim() : '';
    const userEmail = data.userEmail ? data.userEmail.trim() : '';
    const mode = data.fetch019Mode || 'hybrid';

    if (!gasUrl) {
      throw new Error("לא הוגדר קישור לסקריפט גוגל של 019. אנא עדכן בהגדרות.");
    }

    const result = (mode === 'gas')
      ? await fetch019ViaGas(gasUrl, userEmail)
      : await fetch019ViaHybrid(gasUrl, userEmail);

    await chrome.storage.local.set({
      isFetching019: false,
      last019Data: {
        used: result.used,
        total: result.total,
        remaining: result.remaining
      },
      last019Source: result.source || mode,
      last019Update: Date.now(),
      last019Error: null
    });
    chrome.runtime.sendMessage({ action: '019-fetch-complete', success: true }).catch(() => {});
  } catch (error) {
    const errMsg = error && error.message ? error.message : String(error);
    await chrome.storage.local.set({
      isFetching019: false,
      last019Error: errMsg
    });
    chrome.runtime.sendMessage({ action: '019-fetch-complete', success: false, error: errMsg }).catch(() => {});
  } finally {
    clearInterval(keepAliveTimer);
  }
}

async function checkForUpdates() {
  try {
    const response = await fetch('https://api.github.com/repos/Tzadikvtovlo/PackBox/releases/latest');
    if (!response.ok) return;
    const data = await response.json();

    const localVersion = chrome.runtime.getManifest().version;
    const remoteVersion = data.tag_name ? data.tag_name.replace(/^v/i, '').trim() : localVersion;

    if (isNewerVersion(localVersion, remoteVersion)) {
      chrome.storage.local.set({ updateAvailable: true, latestVersion: remoteVersion });
    } else {
      chrome.storage.local.set({ updateAvailable: false });
    }
  } catch (error) {
    console.error("PackBox Update Check Error:", error);
  }
}

function isNewerVersion(local, remote) {
  const localNum = parseFloat(local);
  const remoteNum = parseFloat(remote);
  if (isNaN(localNum) || isNaN(remoteNum)) return false;
  const localBase = Math.floor(localNum * 10);
  const remoteBase = Math.floor(remoteNum * 10);
  return remoteBase > localBase;
}
