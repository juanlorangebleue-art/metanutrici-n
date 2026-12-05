// MetaNutrición · entrega del acceso al área privada.
// Dos formas de pedirlo:
//   a) Justo después de pagar: Stripe devuelve al cliente a la app con el id de su pago (?s=cs_...). La app lo manda aquí y entra
//      sin escribir nada. El id solo lo conoce quien pagó (Stripe lo pone en su navegador) y es imposible de adivinar.
//      Con { session, password } crea además su usuario de Supabase Auth (email del pago + contraseña) para entrar en otros dispositivos.
//      Solo durante las 72 horas siguientes al pago: después, la contraseña se cambia con «¿Olvidaste tu contraseña?» (código por email).
//   b) En otro móvil: con la sesión del cliente (email y contraseña, o el código de 6 cifras del email).
// Si hay un pago activo en «accesos», se devuelve un acceso firmado que la app comprueba con CONFIG.accessPublicKey.
// El servidor no recibe ni guarda datos de salud: el plan se calcula en el móvil con el diagnóstico guardado allí.
//
// Secretos que necesita (Supabase > Edge Functions > Secrets):
//   ACCESS_PRIVATE_JWK   la clave privada que genera tools/clave-acceso.html (texto JSON entero)
//   APP_ORIGINS          opcional, webs que pueden llamar, separadas por comas (por defecto https://app.metanutricion.es)
// Ajuste obligatorio: «Verify JWT» desactivado (el navegador hace una llamada previa sin sesión; la sesión se comprueba aquí dentro).
//
// GET  /acceso         → { ok: true } tras una consulta mínima a la base de datos (lo usa el aviso diario para que el proyecto gratuito no se pause)
// POST /acceso         → { token, plan, expira, email } o { estado: 'sin_pago' | 'reembolsado' | 'disputa' | 'anulado' | 'caducado' }
//                        cuerpo opcional { session: 'cs_...', password? } para la forma a); sin él, cabecera Authorization con la sesión (forma b)

const URL_SB = Deno.env.get('SUPABASE_URL')!;
const KEY = serviceKey();
const ORIGENES = (Deno.env.get('APP_ORIGINS') ?? 'https://app.metanutricion.es').split(',').map((s) => s.trim()).filter(Boolean);

function serviceKey(): string {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}'); if (k.default) return k.default; } catch { /* clave antigua */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}
function dbHeaders(extra: Record<string, string> = {}) {
  const h: Record<string, string> = { apikey: KEY, 'Content-Type': 'application/json', ...extra };
  if (!KEY.startsWith('sb_')) h.Authorization = `Bearer ${KEY}`;
  return h;
}
function cors(req: Request): Record<string, string> {
  const o = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ORIGENES.includes(o) ? o : ORIGENES[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Max-Age': '86400', Vary: 'Origin',
  };
}
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hoyMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());

let clavePrivada: CryptoKey | null = null;
async function firmar(payload: unknown): Promise<string> {
  if (!clavePrivada) {
    const jwk = JSON.parse(Deno.env.get('ACCESS_PRIVATE_JWK') ?? 'null');
    if (!jwk?.d) throw new Error('Falta ACCESS_PRIVATE_JWK');
    clavePrivada = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  }
  // Mismo formato que los enlaces del coach: base64url(JSON) + '.' + base64url(firma ECDSA P-256 SHA-256).
  const body = b64u(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, clavePrivada, new TextEncoder().encode(body)));
  return `${body}.${b64u(sig)}`;
}

// Crea el usuario con el email del pago ya confirmado, o le cambia la contraseña si ya existía (p. ej. entró antes con un código).
async function guardarPassword(email: string, password: string): Promise<boolean> {
  const c = await fetch(`${URL_SB}/auth/v1/admin/users`, { method: 'POST', headers: dbHeaders(), body: JSON.stringify({ email, password, email_confirm: true }) });
  if (c.ok) return true;
  if (c.status !== 422) return false;
  // Ya existe: su id sale de un enlace generado (no se envía ningún email) y se actualiza la contraseña.
  const g = await fetch(`${URL_SB}/auth/v1/admin/generate_link`, { method: 'POST', headers: dbHeaders(), body: JSON.stringify({ type: 'magiclink', email }) });
  if (!g.ok) return false;
  const gj = await g.json();
  const id = gj?.id ?? gj?.user?.id;
  if (!id) return false;
  const u = await fetch(`${URL_SB}/auth/v1/admin/users/${id}`, { method: 'PUT', headers: dbHeaders(), body: JSON.stringify({ password, email_confirm: true }) });
  return u.ok;
}

Deno.serve(async (req) => {
  const h = { ...cors(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: h });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
  if (req.method === 'GET') {
    const r = await fetch(`${URL_SB}/rest/v1/accesos?select=id&limit=1`, { headers: dbHeaders() });
    return res(r.ok ? 200 : 503, { ok: r.ok });
  }
  if (req.method !== 'POST') return res(405, { error: 'Método no permitido' });

  // 1. ¿Quién es? Por el id del pago de Stripe (vuelta del pago) o por la sesión de Supabase Auth (código del email).
  let email = '';
  let creada = false;
  let body: any = {};
  try { body = await req.json(); } catch { /* sin cuerpo */ }
  const ses = typeof body?.session === 'string' ? body.session : '';
  if (ses) {
    if (!/^cs_(live|test)_[A-Za-z0-9]{10,200}$/.test(ses)) return res(400, { error: 'Pago no válido' });
    const r = await fetch(`${URL_SB}/rest/v1/accesos?stripe_session=eq.${encodeURIComponent(ses)}&select=email,creado&limit=1`, { headers: dbHeaders() });
    if (!r.ok) return res(503, { error: 'Base de datos no disponible' });
    const fila = (await r.json())[0];
    if (!fila) return res(403, { estado: 'sin_pago' }); // el aviso de Stripe puede tardar unos segundos: la app reintenta
    email = String(fila.email);
    if (typeof body.password === 'string') {
      const pw = body.password;
      if (pw.length < 8 || pw.length > 72) return res(400, { error: 'La contraseña necesita entre 8 y 72 caracteres' });
      if (Date.now() - new Date(fila.creado).getTime() > 72 * 3600 * 1000) return res(403, { error: 'Plazo terminado: usa «¿Olvidaste tu contraseña?»' });
      if (!(await guardarPassword(email, pw))) return res(502, { error: 'No se pudo guardar la contraseña' });
      creada = true;
    }
  } else {
    const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!jwt) return res(401, { error: 'Falta la sesión' });
    const u = await fetch(`${URL_SB}/auth/v1/user`, { headers: { apikey: KEY, Authorization: `Bearer ${jwt}` } });
    if (!u.ok) return res(401, { error: 'Sesión no válida o caducada' });
    const user = await u.json();
    email = String(user.email ?? '').toLowerCase();
    if (!email || (!user.email_confirmed_at && !user.confirmed_at)) return res(401, { error: 'Email sin confirmar' });
  }

  // 2. ¿Tiene un pago? Primero el acceso activo que más dura; si no hay, el último que tuvo (para decirle por qué no entra).
  const q = await fetch(`${URL_SB}/rest/v1/accesos?email=eq.${encodeURIComponent(email)}&select=id,codigo,nombre,plan,estado,inicio,expira&order=expira.desc&limit=10`, { headers: dbHeaders() });
  if (!q.ok) return res(503, { error: 'Base de datos no disponible' });
  const filas: any[] = await q.json();
  const hoy = hoyMadrid();
  const vigentes = filas.filter((f) => f.estado === 'activo' && f.expira >= hoy);
  const activa = vigentes.find((f) => f.inicio <= hoy) ?? vigentes[vigentes.length - 1];
  if (!activa) {
    const f = filas[0];
    return res(403, { estado: !f ? 'sin_pago' : f.estado === 'activo' ? 'caducado' : f.estado });
  }
  // Si encadena renovaciones, el acceso va del primer día del activo actual al último de todos.
  const ultimo = filas.filter((f) => f.estado === 'activo').reduce((a, f) => (f.expira > a ? f.expira : a), activa.expira);

  // 3. Acceso firmado. Solo nombre de pila, plan y fechas.
  const token = await firmar({ v: 2, id: activa.codigo, st: activa.inicio, exp: ultimo, n: String(activa.nombre ?? '').split(' ')[0] || '', plan: activa.plan });
  await fetch(`${URL_SB}/rest/v1/accesos?id=eq.${activa.id}`, { method: 'PATCH', headers: dbHeaders({ Prefer: 'return=minimal' }), body: JSON.stringify({ ultimo_acceso: new Date().toISOString() }) });
  return res(200, { token, plan: activa.plan, expira: ultimo, email, ...(creada ? { ok: true } : {}) });
});
