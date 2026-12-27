/**
 * SIRadSINJAI — Shared Light Liquid Glass, Universal NumberFlow, Smooth Transitions & Superadmin Role Guard
 * Loaded across ALL modules (Beranda, Modul 1-2, Modul 3-4, Modul 5, Jasa, Admin).
 */
(function (global) {
  'use strict';

  const SUPERADMIN_KEY = 'radrekap_superadmin_v1';
  const MOOD_KEY = 'radrekap_ambient_mood_v1';
  const LIQUID_MIGRATED_KEY = 'radrekap_liquid_default_v1';

  /* -------------------------------------------------------------------------
   * 1. SUPERADMIN VISIBILITY GUARD (Hide Modul Jasa & Admin unless superadmin)
   * ------------------------------------------------------------------------- */
  function isSuperadmin() {
    try {
      return sessionStorage.getItem(SUPERADMIN_KEY) === '1' || localStorage.getItem(SUPERADMIN_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function applyRoleVisibility() {
    const ok = isSuperadmin();
    document.documentElement.classList.toggle('is-superadmin', ok);
    if (document.body) {
      document.body.classList.toggle('is-superadmin', ok);
    }
    document.querySelectorAll('.superadmin-only').forEach((el) => {
      el.classList.toggle('hidden', !ok);
    });
  }

  /* -------------------------------------------------------------------------
   * 2. LIGHT LIQUID GLASS AMBIENT ORBS & DEFAULT THEME (ONE-TIME MIGRATION)
   * ------------------------------------------------------------------------- */
  function resolveBaseMood() {
    let mood = 'liquid';
    try {
      if (!localStorage.getItem(LIQUID_MIGRATED_KEY)) {
        localStorage.setItem(MOOD_KEY, 'liquid');
        localStorage.setItem(LIQUID_MIGRATED_KEY, '1');
      }
      mood = localStorage.getItem(MOOD_KEY) || 'liquid';
    } catch (e) {}
    return mood;
  }

  function ensureLiquidOrbs() {
    const mood = resolveBaseMood();
    document.documentElement.setAttribute('data-mood', mood);
    if (!document.body) return;
    document.body.setAttribute('data-mood', mood);

    if (!document.querySelector('.lg-orb-layer') && !document.querySelector('.ambient-orb')) {
      const layer = document.createElement('div');
      layer.className = 'lg-orb-layer no-print';
      layer.setAttribute('aria-hidden', 'true');
      layer.innerHTML = '<div class="lg-orb lg-orb-1"></div><div class="lg-orb lg-orb-2"></div><div class="lg-orb lg-orb-3"></div>';
      document.body.insertBefore(layer, document.body.firstChild);
    }
    if (!document.getElementById('siradNavProgress')) {
      const bar = document.createElement('div');
      bar.id = 'siradNavProgress';
      document.body.appendChild(bar);
    }
  }

  /* -------------------------------------------------------------------------
   * 3. ZERO-BLINK SMOOTH NAVIGATION & HOVER PREFETCH BETWEEN MODULES
   * ------------------------------------------------------------------------- */
  let isNavigating = false;
  const prefetchedUrls = new Set();

  function prefetchUrl(href) {
    if (!href || prefetchedUrls.has(href)) return;
    prefetchedUrls.add(href);
    try {
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.as = 'document';
      link.href = href;
      document.head.appendChild(link);
    } catch (e) {}
  }

  function navigate(url) {
    if (!url || isNavigating) return;
    if (global.SiradDrive && typeof global.SiradDrive.navigate === 'function') {
      global.SiradDrive.navigate(url);
      return;
    }
    isNavigating = true;
    const bar = document.getElementById('siradNavProgress');
    if (bar) {
      bar.style.opacity = '1';
      bar.style.width = '82%';
    }
    window.location.href = url;
  }

  function bindSmoothLinks() {
    document.addEventListener('pointerenter', (e) => {
      const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      const href = a.getAttribute('href') || '';
      if (href && !href.startsWith('#') && !href.startsWith('http://') && !href.startsWith('https://') && !href.startsWith('javascript:')) {
        prefetchUrl(a.href);
      }
    }, true);

    document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      if (a.target === '_blank' || a.hasAttribute('download')) return;
      const href = a.getAttribute('href') || '';
      if (!href || href.startsWith('#') || href.startsWith('javascript:') || href.startsWith('mailto:') || href.startsWith('http://') || href.startsWith('https://')) {
        return;
      }
      // Instant visual active feedback on the exact navbar module tab clicked
      if (a.closest('header')) {
        const navGroup = a.parentElement;
        if (navGroup && navGroup.children.length > 2) {
          Array.from(navGroup.children).forEach((el) => {
            el.classList.remove('bg-lime-600', 'bg-indigo-600', 'bg-rose-600', 'bg-emerald-600', 'text-white', 'shadow-sm');
            if (!el.classList.contains('text-indigo-700') && !el.classList.contains('text-rose-700') && !el.classList.contains('text-emerald-700')) {
              el.classList.add('text-lime-900');
            }
          });
          let activeBg = 'bg-lime-600';
          if (href.includes('Modular_2')) activeBg = 'bg-indigo-600';
          else if (href.includes('Modular_3.html')) activeBg = 'bg-rose-600';
          else if (href.includes('Modular_4_Admin')) activeBg = 'bg-emerald-600';
          a.classList.remove('text-lime-900', 'text-indigo-700', 'text-rose-700', 'text-emerald-700', 'hover:bg-lime-50', 'hover:bg-indigo-50', 'hover:bg-rose-50', 'hover:bg-emerald-50');
          a.classList.add(activeBg, 'text-white', 'shadow-sm');
        }
      }
      const bar = document.getElementById('siradNavProgress');
      if (bar) {
        bar.style.opacity = '1';
        bar.style.width = '85%';
      }
    });

    window.addEventListener('pageshow', () => {
      isNavigating = false;
      const bar = document.getElementById('siradNavProgress');
      if (bar) { bar.style.width = '0'; bar.style.opacity = '0'; }
    });
  }

  /* -------------------------------------------------------------------------
   * 4. UNIVERSAL NUMBERFLOW ENGINE (WORKS AUTOMATICALLY ACROSS ALL MODULES)
   * ------------------------------------------------------------------------- */
  const DIGITS_HTML = '0123456789'.split('').map((d) => `<span class="nf-digit">${d}</span>`).join('');
  const NUMERIC_DISPLAY_RE = /^\s*(Rp\s*)?[-+]?\d[\d.,/]*(\s*(%|mnt|menit|staf|item|berkas|alat|unit|tindakan|kunjungan|pasien|key|dataset|orang|jam|periksa|\/hr|\/tgl|\/bln|\/mgg))?\s*$/i;
  let nfObserver = null;

  function renderRawString(el, text, fast) {
    if (!el) return;
    const clean = String(text || '').trim();
    if (!clean || !/\d/.test(clean)) return;
    const hasRoot = Boolean(el.querySelector('.nf-root'));
    if (hasRoot && el.dataset.nfLast === clean) return;

    const chars = clean.split('');
    const sig = chars.map((c) => (/\d/.test(c) ? 'D' : c)).join('');
    const needRebuild = !hasRoot || el.dataset.nfSig !== sig;

    el.dataset.nfLast = clean;
    el.dataset.nfSig = sig;

    if (needRebuild) {
      const inner = chars.map((ch, idx) => {
        if (/\d/.test(ch)) {
          return `<span class="nf-slot" data-slot="${idx}"><span class="nf-reel${fast ? ' nf-fast' : ''}" style="transform:translate3d(0,0,0)">${DIGITS_HTML}</span></span>`;
        }
        return `<span class="nf-sep">${ch}</span>`;
      }).join('');
      el.innerHTML = `<span class="nf-root">${inner}</span>`;
      if (nfObserver) nfObserver.takeRecords();
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          chars.forEach((ch, idx) => {
            if (/\d/.test(ch)) {
              const reel = el.querySelector(`.nf-slot[data-slot="${idx}"] .nf-reel`);
              if (reel) reel.style.transform = `translate3d(0, ${-Number(ch) * 1.15}em, 0)`;
            }
          });
        });
      });
    } else {
      chars.forEach((ch, idx) => {
        if (/\d/.test(ch)) {
          const reel = el.querySelector(`.nf-slot[data-slot="${idx}"] .nf-reel`);
          if (reel) reel.style.transform = `translate3d(0, ${-Number(ch) * 1.15}em, 0)`;
        }
      });
    }
  }

  function renderNumber(elOrId, num, opts) {
    const el = typeof elOrId === 'string' ? document.getElementById(elOrId) : elOrId;
    if (!el) return;
    opts = opts || {};
    if (opts.rawString !== undefined) {
      renderRawString(el, opts.rawString, Boolean(opts.fast));
      return;
    }
    const decimals = opts.decimals ?? 0;
    const n = Number.isFinite(Number(num)) ? Number(num) : 0;
    const formatted = n.toLocaleString('id-ID', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    renderRawString(el, (opts.prefix || '') + formatted + (opts.suffix || ''), Boolean(opts.fast));
  }

  const KPI_ID_RE = /(kpi|stat|sum|finOmzet|finTotal|shift(Pagi|Siang|Malam)Count|audit.*Rows|repStat.*Val|jaspel.*Total|akred.*(Pct|Rate|Score|Count|Total|Cnt|Val|Open))/i;
  const KPI_QUERY = '[id*="kpi" i], [id*="Kpi"], [id^="stat"], [id^="sum"], [id^="finOmzet"], [id^="finTotal"], [id^="shift"], [id^="audit"], [id^="repStat"], [id*="akred"], .nf-auto';

  function isKpiTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION' || tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TD' || tag === 'TH' || tag === 'BUTTON' || tag === 'A') {
      return false;
    }
    if (el.dataset && (el.dataset.nfSkip === '1' || el.dataset.nfManual === '1')) return false;
    if (el.closest && el.closest('table, svg, canvas, form, #tvOverlay')) return false;
    // Skip container elements that hold child tags (except an existing .nf-root)
    if (el.children.length > 0 && !el.querySelector(':scope > .nf-root')) return false;
    const id = el.id || '';
    const cls = typeof el.className === 'string' ? el.className : '';
    return cls.includes('nf-auto') || KPI_ID_RE.test(id);
  }

  function upgradeKpiElement(el) {
    if (!isKpiTarget(el)) return;
    if (el.querySelector('.nf-root')) return;
    const txt = (el.textContent || '').trim();
    if (NUMERIC_DISPLAY_RE.test(txt)) {
      renderRawString(el, txt, false);
    }
  }

  function scanAllKpis() {
    if (document.body && document.body.dataset.disableAutoNf === '1') return;
    document.querySelectorAll(KPI_QUERY).forEach(upgradeKpiElement);
  }

  function startAutoNumberFlow() {
    if (document.body && document.body.dataset.disableAutoNf === '1') return;
    scanAllKpis();
    setTimeout(scanAllKpis, 120);
    setTimeout(scanAllKpis, 500);

    nfObserver = new MutationObserver((mutations) => {
      const touched = new Set();
      for (const m of mutations) {
        let target = m.target;
        if (target && target.nodeType === 3) target = target.parentElement;
        if (!target || target.nodeType !== 1) continue;
        if (target.closest && target.closest('.nf-root')) continue;
        if (isKpiTarget(target)) touched.add(target);
      }
      touched.forEach((el) => {
        if (!el.querySelector('.nf-root')) {
          const txt = (el.textContent || '').trim();
          if (NUMERIC_DISPLAY_RE.test(txt)) {
            renderRawString(el, txt, false);
          }
        }
      });
    });

    if (document.body) {
      nfObserver.observe(document.body, { childList: true, characterData: true, subtree: true });
    }
  }

  // Run pre-paint mood migration immediately when script loads in <head>
  resolveBaseMood();

  function boot() {
    ensureLiquidOrbs();
    applyRoleVisibility();
    bindSmoothLinks();
    startAutoNumberFlow();
    window.addEventListener('storage', (ev) => {
      if (ev.key === SUPERADMIN_KEY) applyRoleVisibility();
      if (ev.key === MOOD_KEY && ev.newValue) {
        document.documentElement.setAttribute('data-mood', ev.newValue);
        if (document.body) document.body.setAttribute('data-mood', ev.newValue);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  global.SiradUI = {
    isSuperadmin,
    applyRoleVisibility,
    navigate,
    scanAllKpis,
    NumberFlow: { render: renderNumber, renderRaw: renderRawString }
  };
})(window);
