// Runs before anything is shown, so nobody who chose the white look sees a dark flash first.
const root = document.documentElement; root.dataset.in = new URLSearchParams(location.search).get('in') ?? 'popup';
try { const look = JSON.parse(localStorage.getItem('402.look') ?? 'null'); root.dataset.look = look === 'light' || look === 'ember' ? look : 'dark'; } catch { root.dataset.look = 'dark'; }
