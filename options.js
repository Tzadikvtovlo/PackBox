document.addEventListener('DOMContentLoaded', () => {
  const keys = [
    'theme', 'show019', 'showStickTotal', 'showStickCurrent',
    'autoFetch019', 'fetch019Mode', 'stickQuota', 'stickUrl', 'stickPassword', 'gasUrl', 'userEmail'
  ];

  chrome.storage.local.get(keys, (data) => {
    if (data.theme) document.getElementById('theme').value = data.theme;

    document.getElementById('show019').checked = data.show019 !== false;
    document.getElementById('showStickTotal').checked = data.showStickTotal !== false;
    document.getElementById('showStickCurrent').checked = data.showStickCurrent !== false;

    if (data.autoFetch019) document.getElementById('autoFetch019').value = data.autoFetch019;
    document.getElementById('fetch019Mode').value = data.fetch019Mode || 'hybrid';

    document.getElementById('stickQuota').value = data.stickQuota || '100';
    document.getElementById('stickUrl').value = data.stickUrl || '';
    document.getElementById('stickPassword').value = data.stickPassword || '';
    if (data.gasUrl) document.getElementById('gasUrl').value = data.gasUrl;
    if (data.userEmail) document.getElementById('userEmail').value = data.userEmail;
  });

  const manifest = chrome.runtime.getManifest();
  const versionInput = document.getElementById('installedVersion');
  versionInput.value = `v${manifest.version}`;

  const emailInput = document.getElementById('userEmail');
  emailInput.addEventListener('input', function(e) {
    if (e.data === '@' && this.value.endsWith('@')) {
      this.value = this.value + 'gmail.com';
      this.setSelectionRange(this.value.length - 9, this.value.length);
    }
  });

  const saveBtn = document.getElementById('saveBtn');
  const allInputs = document.querySelectorAll('input, select');
  allInputs.forEach(input => {
    input.addEventListener('input', () => saveBtn.classList.add('unsaved-changes'));
    input.addEventListener('change', () => saveBtn.classList.add('unsaved-changes'));
  });

  document.getElementById('saveBtn').addEventListener('click', () => {
    const themeVal = document.getElementById('theme').value;

    const dataToSave = {
      theme: themeVal,
      show019: document.getElementById('show019').checked,
      showStickTotal: document.getElementById('showStickTotal').checked,
      showStickCurrent: document.getElementById('showStickCurrent').checked,
      autoFetch019: document.getElementById('autoFetch019').value,
      fetch019Mode: document.getElementById('fetch019Mode').value || 'hybrid',
      stickQuota: document.getElementById('stickQuota').value || '100',
      stickUrl: document.getElementById('stickUrl').value.trim(),
      stickPassword: document.getElementById('stickPassword').value,
      gasUrl: document.getElementById('gasUrl').value.trim(),
      userEmail: emailInput.value.trim()
    };

    localStorage.setItem('PackBox_Theme', themeVal);

    chrome.storage.local.set(dataToSave, () => {
      saveBtn.classList.remove('unsaved-changes');
      saveBtn.innerHTML = '<span>נשמר!</span>';

      setTimeout(() => {
        window.location.reload();
      }, 600);
    });
  });

  document.getElementById('backBtn').addEventListener('click', () => {
    window.location.href = 'index.html';
  });

  versionInput.addEventListener('click', () => {
    const origText = versionInput.value;
    versionInput.value = "בודק...";
    chrome.runtime.sendMessage({ action: 'check-updates-now' }, () => {
      chrome.storage.local.get(['updateAvailable', 'latestVersion'], (d) => {
        if (d.updateAvailable) {
          alert(`עדכון זמין! גרסה חדשה: v${d.latestVersion}\nבדוק בחלון הראשי כדי להוריד.`);
          versionInput.value = `v${d.latestVersion} זמין!`;
        } else {
          alert("הגרסה המותקנת מעודכנת.");
          versionInput.value = origText;
        }
      });
    });
  });

  document.getElementById('exportBtn').addEventListener('click', () => {
    chrome.storage.local.get(null, (allData) => {
      const jsonStr = JSON.stringify(allData, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'PackBox_Backup.json';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });
  });

  document.getElementById('importBtn').addEventListener('click', () => {
    document.getElementById('importFile').click();
  });

  document.getElementById('importFile').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const importedData = JSON.parse(event.target.result);
        if (importedData.theme) localStorage.setItem('PackBox_Theme', importedData.theme);
        chrome.storage.local.set(importedData, () => {
          alert("הנתונים שוחזרו! העמוד יתרענן כעת.");
          window.location.reload();
        });
      } catch (err) {
        alert("קובץ שגוי או פגום.");
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  });

  document.querySelectorAll('.email-copy').forEach(el => {
    el.addEventListener('click', (e) => {
      navigator.clipboard.writeText(e.target.innerText);
      const originalText = e.target.innerText;
      e.target.innerText = "הועתק!";
      setTimeout(() => e.target.innerText = originalText, 1500);
    });
  });
});
