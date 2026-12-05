// Recalcula la política de seguridad (CSP) de index.html: solo se ejecutan los scripts en línea que están en el archivo.
// Si alguien consiguiera inyectar un <script> o un onclick, el navegador lo bloquea.
// connect-src deja hablar con Supabase (acceso automático); frame-src, insertar el vídeo de venta de YouTube o Vimeo.
// Uso: node tools/csp.js        (reescribe la etiqueta)   ·   node tools/csp.js --check   (falla si no está al día)
const fs = require('fs'), crypto = require('crypto'), path = require('path');
const arg = process.argv.slice(2).find(a => a.endsWith('.html'));
const file = arg ? path.resolve(process.cwd(), arg) : path.join(__dirname, '..', 'index.html');
let html = fs.readFileSync(file, 'utf8');
const hashes = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].filter(m => !/\ssrc=/.test(m[0].slice(0, m[0].indexOf('>'))))
  .map(m => "'sha256-" + crypto.createHash('sha256').update(m[1], 'utf8').digest('base64') + "'");
const policy = ["default-src 'self'", "script-src 'self' " + hashes.join(' '), "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self'",
  "connect-src 'self' https://*.supabase.co", "frame-src https://www.youtube-nocookie.com https://player.vimeo.com", "media-src 'self'", "manifest-src 'self'", "worker-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'"].join('; ');
const tag = '<meta http-equiv="Content-Security-Policy" content="' + policy + '">';
const re = /<meta http-equiv="Content-Security-Policy" content="[^"]*">/;
if (process.argv.includes('--check')) {
  const cur = (html.match(re) || [''])[0];
  if (cur !== tag) { console.error('CSP desactualizada en ' + path.basename(file) + ': ejecuta node tools/csp.js'); process.exit(1); }
  console.log('CSP al día (' + hashes.length + ' scripts).'); process.exit(0);
}
html = re.test(html) ? html.replace(re, tag) : html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n' + tag);
fs.writeFileSync(file, html);
console.log('CSP actualizada (' + hashes.length + ' scripts).');
