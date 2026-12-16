document.addEventListener('DOMContentLoaded', async () => {
  const prefs = await chrome.storage.local.get([
    'show019', 'showStickTotal', 'showStickCurrent', 'autoFetch019',
    'stickQuota', 'stickUrl', 'stickPassword', 'last019Data', 'last019Update', 'isFetching019', 'fetching019StartedAt', 'updateAvailable'
  ]);

  if (prefs.show019 !== false) document.getElementById('card019').style.display = 'block';
  if (prefs.showStickTotal !== false) document.getElementById('cardStickTotal').style.display = 'block';
  if (prefs.showStickCurrent !== false) document.getElementById('cardStickCurrent').style.display = 'block';

  if (prefs.updateAvailable) {
    const alertBox = document.getElementById('updateAlertBox');
    alertBox.style.display = 'block';
    alertBox.addEventListener('click', () => { window.open('https://github.com/Tzadikvtovlo/PackBox/releases/latest/download/PackBox.zip', '_blank'); });
  }

  document.getElementById('navOptions').addEventListener('click', () => {
    chrome.tabs.getCurrent((tab) => {
      if(tab) { window.location.href = 'options.html'; }
      else { chrome.tabs.create({ url: 'options.html' }); window.close(); }
    });
  });

  document.getElementById('navFullTab').addEventListener('click', () => {
    chrome.tabs.create({ url: 'index.html' });
    window.close();
  });

  document.getElementById('navSidePanel').addEventListener('click', () => {
    chrome.tabs.getCurrent((tab) => {
      const windowIdToUse = tab ? tab.windowId : chrome.windows.WINDOW_ID_CURRENT;
      chrome.runtime.sendMessage({ action: 'open-side-panel', windowId: windowIdToUse });
      if (!tab) window.close();
    });
  });

  document.querySelectorAll('.email-copy').forEach(el => {
    el.addEventListener('click', (e) => {
      navigator.clipboard.writeText(e.target.innerText);
      const originalText = e.target.innerText;
      e.target.innerText = "הועתק!";
      setTimeout(() => e.target.innerText = originalText, 1500);
    });
  });

  // ================= L O G I C : 0 1 9 =================
  const loader019 = document.getElementById('loader019');
  
  function render019(data, lastTime) {
    if (data && data.remaining !== undefined) {
      document.getElementById('p019Remaining').innerText = data.remaining + " GB";
      document.getElementById('p019Used').innerText = data.used + " GB";
      document.getElementById('p019Total').innerText = data.total + " GB";
      const percent = (data.used / data.total) * 100;
      document.getElementById('p019Progress').style.width = Math.min(percent, 100) + "%";
      
      const t = new Date(lastTime);
      document.getElementById('p019LastUpdate').innerText = "מעודכן ל: " + t.toLocaleString('he-IL');
    }
  }

  if (prefs.last019Data) render019(prefs.last019Data, prefs.last019Update);
  const isFreshFetching = prefs.isFetching019 && (!prefs.fetching019StartedAt || (Date.now() - prefs.fetching019StartedAt) < 120000);
  if (isFreshFetching) loader019.style.display = 'flex';

  if (prefs.autoFetch019 === 'auto' && !isFreshFetching && prefs.show019 !== false) {
    loader019.style.display = 'flex';
    chrome.runtime.sendMessage({ action: 'fetch-019' });
  }

  document.getElementById('refresh019Btn').addEventListener('click', () => {
    loader019.style.display = 'flex';
    chrome.runtime.sendMessage({ action: 'fetch-019' });
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.isFetching019 && changes.isFetching019.newValue === false) {
      loader019.style.display = 'none';
      chrome.storage.local.get(['last019Data', 'last019Update'], d => { if (d.last019Data) render019(d.last019Data, d.last019Update); });
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === '019-fetch-complete') {
      loader019.style.display = 'none';
      if (msg.success) {
        chrome.storage.local.get(['last019Data', 'last019Update'], d => render019(d.last019Data, d.last019Update));
      } else {
        alert("שגיאה במשיכת נתוני 019:\n" + msg.error);
      }
    }
  });

  // ================= L O G I C : S T I C K =================
  function formatBytes(bytes) {
    bytes = Number(bytes); if (!bytes || isNaN(bytes)) return "0 MB";
    const sizes = ['בייטים', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return (bytes / Math.pow(1024, i)).toFixed(2) + ' ' + sizes[i];
  }

  function formatDuration(seconds) {
    seconds = Number(seconds); if (!seconds || isNaN(seconds)) return "0 דקות";
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    if (hrs > 0) return `${hrs} שעות ו-${mins} דק'`;
    return `${mins} דקות`;
  }

  async function sha256Hex(str) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  async function getHuaweiPasswordHash(username, password, token) {
    const hash1 = await sha256Hex(password);
    const b64_1 = btoa(hash1);
    const hash2 = await sha256Hex(username + b64_1 + token);
    return btoa(hash2);
  }

  function updateStickStatus(msg) {
    document.querySelectorAll('.stick-status').forEach(el => el.innerText = msg);
  }

  async function fetchStick() {
    updateStickStatus("מתחבר לסטיק...");
    const stickUrl = prefs.stickUrl || "http://192.168.8.1";
    const stickPwd = prefs.stickPassword || "admin";
    let modemIp = "192.168.8.1";
    try { modemIp = new URL(stickUrl).hostname || stickUrl; } catch(e){}

    try {
      const tokRes = await fetch(`http://${modemIp}/api/webserver/SesTokInfo`);
      const tokXml = await tokRes.text();
      const parser = new DOMParser();
      const tokDoc = parser.parseFromString(tokXml, "text/xml");
      const token = tokDoc.querySelector("TokInfo")?.textContent || "";

      let statRes = await fetch(`http://${modemIp}/api/monitoring/traffic-statistics`, {
        headers: token ? { "__RequestVerificationToken": token } : {}
      });
      let statXml = await statRes.text();

      if (statXml.includes("<error>")) {
        updateStickStatus("מתבצעת התחברות עם סיסמה...");
        const pwdHash = await getHuaweiPasswordHash("admin", stickPwd, token);
        const loginXml = `<?xml version="1.0" encoding="UTF-8"?><request><Username>admin</Username><Password>${pwdHash}</Password><password_type>4</password_type></request>`;
        const loginRes = await fetch(`http://${modemIp}/api/user/login`, {
          method: "POST",
          headers: { "__RequestVerificationToken": token, "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" },
          body: loginXml
        });
        const loginResult = await loginRes.text();
        if (loginResult.includes("<error>")) throw new Error("שגיאת התחברות לסטיק - בדוק סיסמה בהגדרות");

        statRes = await fetch(`http://${modemIp}/api/monitoring/traffic-statistics`);
        statXml = await statRes.text();
      }

      const doc = parser.parseFromString(statXml, "text/xml");
      const curDown = Number(doc.querySelector("CurrentDownload")?.textContent || 0);
      const curUp = Number(doc.querySelector("CurrentUpload")?.textContent || 0);
      const curTime = Number(doc.querySelector("CurrentConnectTime")?.textContent || 0);
      const totDown = Number(doc.querySelector("TotalDownload")?.textContent || 0);
      const totUp = Number(doc.querySelector("TotalUpload")?.textContent || 0);
      const totTime = Number(doc.querySelector("TotalConnectTime")?.textContent || 0);

      document.getElementById("curDown").innerText = formatBytes(curDown);
      document.getElementById("curUp").innerText = formatBytes(curUp);
      document.getElementById("curTotal").innerText = formatBytes(curDown + curUp);
      document.getElementById("curTime").innerText = formatDuration(curTime);

      document.getElementById("totDown").innerText = formatBytes(totDown);
      document.getElementById("totUp").innerText = formatBytes(totUp);
      
      const totalBytes = totDown + totUp;
      document.getElementById("totTotal").innerText = formatBytes(totalBytes);
      document.getElementById("totTime").innerText = formatDuration(totTime);

      // חישוב אחוז פס התקדמות (לפי הנפח שהוזן ב-GB)
      const quotaGB = Number(prefs.stickQuota || 100);
      const quotaBytes = quotaGB * 1024 * 1024 * 1024;
      const stickPercent = (totalBytes / quotaBytes) * 100;
      document.getElementById('totProgress').style.width = Math.min(stickPercent, 100) + "%";

      updateStickStatus("הנתונים נמשכו בהצלחה!");
    } catch (err) {
      updateStickStatus("שגיאה: " + err.message);
    }
  }

  if (prefs.showStickTotal !== false || prefs.showStickCurrent !== false) {
    fetchStick();
    document.querySelectorAll('.stick-refresher').forEach(btn => btn.addEventListener('click', fetchStick));
  }
});