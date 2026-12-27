// Runs before anything is shown, so a visitor who chose the light look never sees a dark screen first.
try { if (localStorage.getItem('error402-look') === 'light') document.documentElement.dataset.look = 'light'; } catch {}
