/** Captures de revue UI (téléphone + ordinateur) de l'ensemble des écrans. Outil de développement. */
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const OUT = path.resolve(process.argv[2] || 'captures');
const QUI = process.env.IDENTIFIANT || 'gora@demo.bop.sn';
const ECRANS = (
  process.env.ECRANS ||
  '/,/commandes,/commandes/__cmd__,/clients,/depenses,/documents,/stock,/rapports,/comptabilite,/catalogue,/admin,/admin/utilisateurs'
).split(',');

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
  });
  const p = await b.newPage();
  await p.setViewport({ width: 1280, height: 860 });
  await p.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
  await p.screenshot({ path: path.join(OUT, 'ordi-login.png') });
  await p.type('[name="identifiant"]', QUI);
  await p.type('[name="password"]', process.env.MOT_DE_PASSE || 'Demo-2026!');
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle0' }), p.click('button[type="submit"]')]);
  const cmd = await p.evaluate(
    async () => ((await (await fetch('/commandes')).text()).match(/href="\/commandes\/(\d+)"/) || [])[1],
  );
  for (const [format, vp] of [
    ['ordi', { width: 1280, height: 860 }],
    ['tel', { width: 390, height: 844, isMobile: true, hasTouch: true }],
  ]) {
    await p.setViewport(vp);
    for (const e of ECRANS) {
      const url = e.replace('__cmd__', cmd);
      await p.goto(BASE + url, { waitUntil: 'networkidle0' });
      const nom = `${format}-${url.replace(/\//g, '_').replace(/^_$/, 'accueil').replace(/^_/, '')}.png`;
      await p.screenshot({ path: path.join(OUT, nom) });
    }
  }
  console.log(OUT);
  await b.close();
})();
