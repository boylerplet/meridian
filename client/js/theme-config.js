// Single source of truth for the Tailwind CDN theme. Loaded after the CDN script tag
// (per Tailwind Play CDN docs — `tailwind` only exists once that script has run) and
// before every other script on every page, so all 6 pages stay visually identical from
// one edit point. Overrides the *shades* of color families already referenced by name in
// mock-data.js (STATUS_META/SEVERITY_META/ALARM_STATUS_META use 'emerald'/'amber'/'red'/
// 'sky'/'slate') rather than renaming them — the data layer never has to know the app is
// themed, and 'sky-500' doubles as the interactive/brand accent, so info/in-progress/
// links/primary-buttons/active-nav all read as one coherent hue.
//
// Canvas/surface ladder is a cool violet-charcoal, not neutral gray-to-black — medium-dark,
// with a real lightness step between each layer so elevation is visible at a glance.
tailwind.config = {
  theme: {
    extend: {
      colors: {
        canvas: '#1C1D26',
        surface: { 1: '#242631', 2: '#2D303F', 3: '#383C4E' },
        ink: { 1: '#F4F5F9', 2: '#B7BAC9', 3: '#8A8DA0' },
        emerald: { 400: '#86EFC2', 500: '#5FDBA0', 600: '#3FBE84' },
        amber: { 400: '#FFD98F', 500: '#FFC24E', 600: '#F2A62E' },
        red: { 400: '#FF9C9C', 500: '#FF7B7B', 600: '#F2565D' },
        sky: { 400: '#92B7FF', 500: '#6396FF', 600: '#4576E8' },
        slate: { 400: '#A9ADBE', 500: '#8B8FA1', 600: '#6E7284' },
        violet: { 400: '#D2BBFF', 500: '#C4A8FF', 600: '#A87EF0' },
      },
      fontFamily: {
        sans: ['Space Grotesk', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      borderRadius: { '2xl': '20px', '3xl': '28px' },
      boxShadow: {
        panel: 'inset 0 1px 0 rgba(255,255,255,0.05), 0 24px 48px -20px rgba(0,0,0,0.65)',
        'panel-hover': 'inset 0 1px 0 rgba(255,255,255,0.07), 0 28px 56px -18px rgba(0,0,0,0.7)',
      },
    },
  },
};
