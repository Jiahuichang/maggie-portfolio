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

  async function locate() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch('https://api.country.is/', {
        signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer'
      });
      if (response.ok) {
        const { country } = await response.json();
        if (/^[A-Z]{2}$/.test(country)) {
          const language = country === 'TW' ? zh : 'en';
          save(detected, language);
          return language;
        }
      }
    } catch { /* English is the fallback when location is unavailable. */ }
    finally { clearTimeout(timer); }
    return 'en';
  }

  // Start resolving the language before the browser parses any page content.
  const initial = read(preference) || read(detected);
  const languageReady = initial ? Promise.resolve(initial) : locate();
  const reveal = () => root.style.removeProperty('visibility');
  if (initial !== 'en') root.style.visibility = 'hidden';

  async function loadDictionary() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch('/zh-TW.json?v=2', { signal: controller.signal });
      if (!response.ok) return null;
      return await response.json();
    } catch { return null; }
    finally { clearTimeout(timeout); }
  }
  const ready = languageReady.then(async language => {
    if (language === zh) return loadDictionary();
    return null;
  });

  document.addEventListener('DOMContentLoaded', async () => {
    try {
      await initialize();
    } finally {
      reveal();
    }
  }, { once: true });

  async function initialize() {
    const switcher = document.createElement('div');
    switcher.className = 'language-switch';
    switcher.setAttribute('role', 'group');
    switcher.setAttribute('aria-label', 'Language / 語言');
    switcher.innerHTML = '<button type="button" lang="en" aria-label="English">EN</button><button type="button" lang="zh-TW" aria-label="繁體中文">繁中</button>';
    document.querySelector('.w-nav-menu').after(switcher);

    // Remember the exact English original, including whitespace around inline links.
    const originals = new WeakMap();
    let dictionary;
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
    let revision = 0;
    async function apply(language, manual = false) {
      const request = ++revision;
      if (language === zh && !dictionary) {
        dictionary = await loadDictionary();
        if (!dictionary) return;
      }
      if (request !== revision) return;
      if (manual) save(preference, language);
      observer.disconnect();
      root.lang = language;
      if (dictionary) visit(root);
      for (const button of switcher.children) {
        button.setAttribute('aria-pressed', String(button.lang === language));
      }
      if (language === zh) observer.observe(root, {
        subtree: true, childList: true, attributeFilter: attributes
      });
    }
    for (const button of switcher.children) {
      button.addEventListener('click', () => apply(button.lang, true));
    }
    window.addEventListener('pageshow', event => {
      if (event.persisted) apply(read(preference) || read(detected) || 'en');
    });
    dictionary = await ready;
    if (!revision) await apply(dictionary ? zh : 'en');
  }
})();
