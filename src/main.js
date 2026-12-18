// NOVA Observatory — Bundled ES Module Entry Point
import './js/tween-setup.js';
import './styles/tailwind.css';
import './styles/base.css';
import './styles/hud.css';

import './js/state.js';
import './js/app.js';
import './js/map-key.js';
import './js/zoom-orb.js';
import './js/hud-controls.js';
import './js/palette.js';
import './js/hud-enhancements.js';
import './js/audio-engine.js';
import './js/hand-control.js';

// Auto-hide logarithmic scale disclosure chip shortly after boot finishes
(function autoHideScaleDisclosure() {
  const wrap = document.getElementById('nova-scale-chip-wrap');
  const popover = document.getElementById('nova-scale-popover');
  if (!wrap) return;
  wrap.style.transition = 'opacity 0.8s ease';

  let timer = null;
  function scheduleHide() {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (popover && !popover.hidden) {
        scheduleHide();
        return;
      }
      wrap.style.opacity = '0';
      wrap.style.pointerEvents = 'none';
    }, 6000);
  }

  function checkBootState() {
    if (!document.documentElement.classList.contains('is-booting')) {
      scheduleHide();
      return true;
    }
    return false;
  }

  if (!checkBootState()) {
    const obs = new MutationObserver(() => {
      if (checkBootState()) obs.disconnect();
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  }
})();

// Reveal UI once Vite stylesheet imports have applied
requestAnimationFrame(() => document.documentElement.classList.remove('nova-css-pending'));
