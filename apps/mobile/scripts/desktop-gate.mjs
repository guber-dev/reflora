// Adds a tiny inline script to the web app's HTML (dist/app.html) after `expo export`.
// On app.flava.world a computer gets the download promo (flava.world/download) instead of the app:
// swipes and the rest are made for phones. Phones, tablets, Telegram, the phone mock-up on flava.world (iframe)
// and pages that must work anywhere (cabinet, admin, sign-in, legal, wishlist and order links) are left alone.
// `?web=1` keeps the web app on this browser (for checks).
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
const gate = `<script>(function(){try{
if(location.hostname!=='app.flava.world'||window.self!==window.top)return;
if(/^\\/(admin|partner|auth|legal|plans|seller-help|link|wishlist|order|checkout|sale|s|i)(\\/|$)/.test(location.pathname))return;
if(/tgWebApp/.test(location.hash)||sessionStorage.getItem('__telegram__initParams'))return;
if(/[?&]web=1/.test(location.search)){localStorage.setItem('flava.web','1');return;}
if(localStorage.getItem('flava.web')==='1')return;
var ua=navigator.userAgent;
if(/Android|iPhone|iPad|iPod|Mobile|Telegram/i.test(ua)||(navigator.maxTouchPoints>1&&/Macintosh/.test(ua)))return;
location.replace('https://flava.world/download');
}catch(e){}})();</script>`;

const html = readFileSync(file, 'utf8');
if (!html.includes('<head>')) throw new Error('desktop-gate: <head> not found in ' + file);
writeFileSync(file, html.replace('<head>', '<head>' + gate));
console.log('desktop-gate: added to', file);
