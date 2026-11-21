/* global document */
/**
 * Captures d'écran au format téléphone (390 × 844) pour comparer aux maquettes.
 * Outil de développement : nécessite un serveur lancé et les données de démo.
 *
 *   node scripts/captures.js [dossier]   (BASE_URL, CHROME_PATH, IDENTIFIANT, MOT_DE_PASSE facultatifs)
 */
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const SORTIE = path.resolve(process.argv[2] || 'captures');
const CHROMES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean);

async function main() {
  const executablePath = CHROMES.find((p) => fs.existsSync(p));
  if (!executablePath) throw new Error('Navigateur introuvable : définissez CHROME_PATH');
  fs.mkdirSync(SORTIE, { recursive: true });
  const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });

  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
  await page.type('[name="identifiant"]', process.env.IDENTIFIANT || 'awa@demo.bop.sn');
  await page.type('[name="password"]', process.env.MOT_DE_PASSE || 'Demo-2026!');
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click('button[type="submit"]')]);

  // Une commande avec un reste à payer pour l'écran de paiement
  const idPaiement = await page.evaluate(async () => {
    const html = await (await fetch('/commandes?paiement=reste')).text();
    const m = html.match(/href="\/commandes\/(\d+)"/);
    return m ? m[1] : null;
  });

  const ecrans = [
    ['caisse', '/caisse'],
    ['commande', '/commandes/nouvelle'],
    ['paiement', idPaiement ? `/commandes/${idPaiement}/paiement` : '/commandes'],
    ['cloture', '/caisse/cloture'],
    ['plus', '/plus'],
  ];
  for (const [nom, url] of ecrans) {
    await page.goto(BASE + url, { waitUntil: 'networkidle0' });
    if (nom === 'commande') {
      // Remplit une ligne au m² comme sur la maquette
      await page.evaluate(() => {
        const sel = document.querySelector('[data-variante]');
        const opt = [...sel.options].find((o) => o.getAttribute('data-mode') === 'M2');
        if (opt) sel.value = opt.value;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        const set = (s, v) => {
          const el = document.querySelector(s);
          if (el) {
            el.value = v;
            el.dispatchEvent(new Event('input', { bubbles: true }));
          }
        };
        set('[data-largeur]', '3');
        set('[data-hauteur]', '2');
        set('[data-quantite]', '2');
        const client = document.querySelector('[data-client]');
        if (client.options.length > 1) client.value = client.options[1].value;
        client.dispatchEvent(new Event('change', { bubbles: true }));
        set('[data-acompte]', '20000');
      });
    }
    if (nom === 'cloture') {
      await page.evaluate(() => {
        const inputs = document.querySelectorAll('[data-coupure]');
        [3, 4, 2, 5, 4, 10].forEach((q, i) => {
          if (inputs[i]) inputs[i].value = q;
        });
        inputs[0] && inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    const fichier = path.join(SORTIE, `${nom}.png`);
    await page.screenshot({ path: fichier });
    await page.screenshot({ path: path.join(SORTIE, `${nom}-complet.png`), fullPage: true });
    console.log(fichier);
  }
  await browser.close();
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
