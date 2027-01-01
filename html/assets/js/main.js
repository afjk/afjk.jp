import { WORKS } from './worksData.js';
import { WorksSection } from './worksSection.js';
import { LanguageToggle } from './languageToggle.js';
import { StatsFetcher } from './statsFetcher.js';

document.addEventListener('DOMContentLoaded', () => {
  const worksSection = new WorksSection({
    gridSelector: '#works-grid',
    data: WORKS,
  });

  new LanguageToggle({
    buttonsSelector: '[data-lang-toggle]',
    onChange: lang => worksSection.render(lang),
  });

  const menu = document.querySelector('.menu-toggle');
  const links = document.querySelector('#nav-links');
  const close = () => menu.setAttribute('aria-expanded', 'false');
  menu.addEventListener('click', () => {
    menu.setAttribute('aria-expanded', String(menu.getAttribute('aria-expanded') !== 'true'));
  });
  document.addEventListener('click', event => {
    if (!menu.contains(event.target)) close();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
      close();
      menu.focus();
    }
  });
  const closeOnFocusExit = event => {
    if (!links.contains(event.relatedTarget) && event.relatedTarget !== menu) close();
  };
  menu.addEventListener('focusout', closeOnFocusExit);
  links.addEventListener('focusout', closeOnFocusExit);
  matchMedia('(max-width: 700px)').addEventListener('change', close);

  const stats = new StatsFetcher({
    endpoint: 'https://afjk.jp/presence/stats',
    selectors: {
      total: '#stat-total',
      p2p: '#stat-p2p',
      relay: '#stat-relay',
      torrent: '#stat-torrent',
      bytes: '#stat-bytes',
      stream: '#stat-stream',
    }
  });
  stats.run();
  setInterval(() => {
    if (!document.hidden) stats.run();
  }, 60000);
});
