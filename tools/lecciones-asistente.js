// Copia las 12 lecciones del programa (PROGRAM.lessons de index.html) a la función del asistente IA,
// para que el asistente explique lo mismo que la app. Ejecútalo cada vez que cambies una lección:
//   node tools/lecciones-asistente.js          (reescribe supabase/functions/asistente/lecciones.ts)
//   node tools/lecciones-asistente.js --check  (falla si no está al día)
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const ini = html.indexOf('var PROGRAM = {'), fin = html.indexOf('\n};', ini);
if (ini < 0 || fin < 0) { console.error('No encuentro PROGRAM en index.html'); process.exit(1); }
const ctx = {}; vm.runInNewContext(html.slice(ini, fin + 3).replace('var PROGRAM', 'this.PROGRAM'), ctx);
const txt = ctx.PROGRAM.lessons.map((l, i) => `Semana ${i + 1}. ${l.t}\n` + l.p.map((p) => `- ${p}`).join('\n') + `\n- Reto de la semana: ${l.reto}`).join('\n\n');
const out = '// Generado por tools/lecciones-asistente.js a partir de index.html. No lo edites a mano.\n' +
  'export const LECCIONES = ' + JSON.stringify(txt) + ';\n';
const file = path.join(root, 'supabase/functions/asistente/lecciones.ts');
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (cur !== out) { console.error('Lecciones del asistente desactualizadas: ejecuta node tools/lecciones-asistente.js'); process.exit(1); }
  console.log('Lecciones del asistente al día.'); process.exit(0);
}
fs.writeFileSync(file, out);
console.log('Lecciones del asistente actualizadas (' + ctx.PROGRAM.lessons.length + ').');
