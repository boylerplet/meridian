// Smooth scroll for the dashboard's scroll container. The layout keeps sidebar/topbar
// fixed and scrolls #main-content internally (not the window), so Lenis needs an explicit
// wrapper/content pair rather than its window-scroll default.
function initSmoothScroll() {
  const wrapper = document.getElementById('main-content');
  const content = document.getElementById('content-inner');
  if (!wrapper || !content || typeof Lenis === 'undefined') return;

  const lenis = new Lenis({ wrapper, content, smoothWheel: true, syncTouch: true });
  function raf(time) {
    lenis.raf(time);
    requestAnimationFrame(raf);
  }
  requestAnimationFrame(raf);

  window.__lenis = lenis;
}
