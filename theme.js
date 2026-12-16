(function applyTheme() {
  const themes = {
    purple: {
      '--primary': '#1e3a8a', '--purple-main': '#6b21a8', '--purple-hover': '#581c87',
      '--bg': '#faf5ff', '--surface': '#ffffff', '--border': '#e9d5ff',
      '--accent-light': '#f3e8ff', '--accent-border': '#d8b4fe', '--accent-focus': '#c084fc', '--shadow-rgb': '107, 33, 168'
    },
    blue: {
      '--primary': '#0f172a', '--purple-main': '#2563eb', '--purple-hover': '#1d4ed8',
      '--bg': '#eff6ff', '--surface': '#ffffff', '--border': '#bfdbfe',
      '--accent-light': '#dbeafe', '--accent-border': '#93c5fd', '--accent-focus': '#60a5fa', '--shadow-rgb': '37, 99, 235'
    },
    green: {
      '--primary': '#064e3b', '--purple-main': '#16a34a', '--purple-hover': '#15803d',
      '--bg': '#f0fdf4', '--surface': '#ffffff', '--border': '#bbf7d0',
      '--accent-light': '#dcfce7', '--accent-border': '#86efac', '--accent-focus': '#4ade80', '--shadow-rgb': '22, 163, 74'
    },
    yellow: {
      '--primary': '#713f12', '--purple-main': '#ca8a04', '--purple-hover': '#a16207',
      '--bg': '#fefce8', '--surface': '#ffffff', '--border': '#fef08a',
      '--accent-light': '#fef9c3', '--accent-border': '#fde047', '--accent-focus': '#facc15', '--shadow-rgb': '202, 138, 4'
    }
  };

  // קריאה סינכרונית מ-localStorage מונעת לחלוטין את אפקט ההבהוב הסגול!
  const selectedTheme = localStorage.getItem('PackBox_Theme') || 'purple';
  const themeColors = themes[selectedTheme] || themes.purple;
  
  for (const [key, value] of Object.entries(themeColors)) {
    document.documentElement.style.setProperty(key, value);
  }

  // גיבוי א-סינכרוני מ-Chrome Storage
  chrome.storage.local.get(['theme'], (data) => {
    if (data.theme && data.theme !== selectedTheme) {
      localStorage.setItem('PackBox_Theme', data.theme);
      const tc = themes[data.theme] || themes.purple;
      for (const [key, value] of Object.entries(tc)) {
        document.documentElement.style.setProperty(key, value);
      }
    }
  });
})();