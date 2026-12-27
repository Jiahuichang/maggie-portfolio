(() => {
  const preference = 'portfolio.language';
  const detected = 'portfolio.ipLanguage';
  const zh = 'zh-TW';
  const root = document.documentElement;
  const read = (key) => {
    try {
      const value = (key === preference ? localStorage : sessionStorage).getItem(key);
      return [zh, 'en'].includes(value) ? value : null;
    } catch { return null; }
  };
  const save = (key, value) => {
    try { (key === preference ? localStorage : sessionStorage).setItem(key, value); }
    catch { /* The current page still works without storage. */ }
  };

  // Storefront country is independent of the visitor's language preference.
  const regionKey = 'portfolio.country';
  const validCountry = code => typeof code === 'string' && /^[A-Z]{2}$/.test(code);
  let region;
  try { region = sessionStorage.getItem(regionKey); } catch {}
  if (!validCountry(region)) region = null;

  async function locate() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch('https://api.country.is/', {
        signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer'
      });
      if (response.ok) {
        const { country } = await response.json();
        if (validCountry(country)) {
          try { sessionStorage.setItem(regionKey, country); } catch {}
          region = country;
          const language = country === 'TW' ? zh : 'en';
          save(detected, language);
          return language;
        }
      }
    } catch { /* English is the fallback when location is unavailable. */ }
    finally { clearTimeout(timer); }
    return 'en';
  }

  // Reuse the dictionary synchronously on navigation. Keep its version in
  // sync with the script URL so updated copy replaces the previous cache.
  const version = new URL(document.currentScript.src).search;
  const cacheKey = 'portfolio.translations';
  const initial = read(preference) || read(detected);
  let dictionary;
  if (initial === zh) {
    try {
      const cached = JSON.parse(sessionStorage.getItem(cacheKey));
      if (cached?.version === version) dictionary = cached.messages;
    } catch { /* Storage unavailable or invalid. Fetch a fresh copy. */ }
  }

  async function loadDictionary() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch('/zh-TW.json' + version, { signal: controller.signal });
      if (!response.ok) return null;
      const messages = await response.json();
      try { sessionStorage.setItem(cacheKey, JSON.stringify({ version, messages })); }
      catch { /* This page can still use the fetched messages. */ }
      return messages;
    } catch { return null; }
    finally { clearTimeout(timeout); }
  }
  // Remember the exact English original, including whitespace around inline links.
  const originals = new WeakMap();
  function translate(node, key) {
    const value = key ? node.getAttribute(key) : node.data;
    if (!value) return;
    const saved = originals.get(node) || {};
    const source = saved[key]?.translated === value ? saved[key].source : value;
    const phrase = source.trim().replace(/\s+/g, ' ');
    const translation = dictionary?.[phrase];
    if (typeof translation !== 'string') return;
    const translated = source.replace(source.trim(), translation);
    saved[key] = { source, translated };
    originals.set(node, saved);
    const next = root.lang === zh ? translated : source;
    if (value === next) return;
    if (key) node.setAttribute(key, next);
    else node.data = next;
  }

  const attributes = ['aria-label', 'placeholder', 'title', 'alt'];
  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE) translate(node, '');
    else if (node.nodeType === Node.ELEMENT_NODE && !node.matches('script,style,textarea,.language-switch,[translate=no]')) {
      for (const key of attributes) if (node.hasAttribute(key)) translate(node, key);
      node.childNodes.forEach(visit);
    }
  }

  // Keep interactive feedback, galleries and menu labels in the selected language.
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') translate(record.target, record.attributeName);
      else record.addedNodes.forEach(visit);
    }
  });
  function render(language) {
    observer.disconnect();
    root.lang = language;
    if (dictionary) visit(root);
    if (dictionary) observer.observe(root, {
      subtree: true, childList: true, attributeFilter: attributes
    });
  }

  // On warm navigation translate the incoming DOM before each paint, just
  // like the English source. Only a cold visit needs asynchronous setup.
  async function prepare() {
    if (initial === 'en') return;
    if (dictionary) {
      render(zh);
      return;
    }
    root.style.visibility = 'hidden';
    try {
      const language = initial || await locate();
      if (language === zh) {
        dictionary = await loadDictionary();
        if (dictionary) render(zh);
      }
    } finally {
      root.style.removeProperty('visibility');
    }
  }
  const ready = prepare();
  document.addEventListener('DOMContentLoaded', async () => {
    const links = document.querySelector('[data-store-links]');
    if (!links) return;
    // Reuse the initial lookup, even if storage is unavailable.
    if (!initial) await ready;
    else if (!region) await locate();
    if (!region) return;
    for (const link of links.querySelectorAll('a')) {
      const url = new URL(link.href);
      if (url.hostname === 'apps.apple.com') {
        url.pathname = '/' + region.toLowerCase() + url.pathname;
      } else if (url.hostname === 'play.google.com') {
        url.searchParams.set('gl', region);
      }
      link.href = url.href;
    }
  }, { once: true });

  document.addEventListener('DOMContentLoaded', async () => {
    await ready;
    const switcher = document.createElement('div');
    switcher.className = 'language-switch';
    switcher.setAttribute('role', 'group');
    switcher.setAttribute('aria-label', 'Language / 語言');
    switcher.innerHTML = '<button type="button" lang="en" aria-label="English">EN</button><button type="button" lang="zh-TW" aria-label="繁體中文">繁中</button>';
    document.querySelector('.w-nav-menu').after(switcher);

    let revision = 0;
    async function apply(language, manual = false) {
      const request = ++revision;
      if (language === zh && !dictionary) {
        dictionary = await loadDictionary();
        if (!dictionary) return;
      }
      if (request !== revision) return;
      if (manual) save(preference, language);
      render(language);
      updateButtons();
    }
    function updateButtons() {
      for (const button of switcher.children) {
        button.setAttribute('aria-pressed', String(button.lang === root.lang));
      }
    }
    for (const button of switcher.children) {
      button.addEventListener('click', () => apply(button.lang, true));
    }
    window.addEventListener('pageshow', event => {
      if (event.persisted) apply(read(preference) || read(detected) || 'en');
    });
    updateButtons();
  }, { once: true });
})();
