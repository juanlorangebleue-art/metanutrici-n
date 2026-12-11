// MetaNutrición · aviso de Stripe → acceso automático.
// Stripe llama aquí cuando alguien paga. Se comprueba la firma del aviso y se guarda el acceso en la tabla «accesos».
// Sin librerías: solo la API estándar (fetch y WebCrypto), para poder pegarlo tal cual en el editor de Supabase.
//
// Secretos que necesita (Supabase > Edge Functions > Secrets):
//   STRIPE_WEBHOOK_SECRET   el «Signing secret» del endpoint en Stripe (empieza por whsec_)
//   DIAS_ACCESO             opcional, días de acceso por pago (91 = 12 semanas + 1 de revisión)
// Ajuste obligatorio: esta función se llama sin sesión de usuario, así que «Verify JWT» tiene que estar desactivado.
//
// Eventos que escucha (márcalos en Stripe):
//   checkout.session.completed, checkout.session.async_payment_succeeded  → crea el acceso
//   charge.refunded                                                        → estado «reembolsado»
//   charge.dispute.created                                                 → estado «disputa»

const URL_SB = Deno.env.get('SUPABASE_URL')!;
const KEY = serviceKey();
const WHSEC = Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '';
const DIAS = Number(Deno.env.get('DIAS_ACCESO') ?? '91') || 91;
const PLANES = ['esencial', 'coaching', 'hibrido'];
// Respaldo por si el pago llega sin referencia: importe en céntimos → plan. 2990 y 3990 = oferta única (lanzamiento y precio normal).
const POR_IMPORTE: Record<number, string> = { 2990: 'coaching', 3990: 'coaching', 4500: 'esencial', 9900: 'coaching', 14900: 'hibrido' };

function serviceKey(): string {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}'); if (k.default) return k.default; } catch { /* clave antigua */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}
function dbHeaders(extra: Record<string, string> = {}) {
  const h: Record<string, string> = { apikey: KEY, 'Content-Type': 'application/json', ...extra };
  if (!KEY.startsWith('sb_')) h.Authorization = `Bearer ${KEY}`; // claves antiguas (JWT)
  return h;
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// Firma de Stripe: cabecera «t=...,v1=...». HMAC-SHA256 de «t.cuerpo» con el secreto; se aceptan 5 minutos de margen.
async function firmaOk(raw: string, cabecera: string | null): Promise<boolean> {
  if (!cabecera || !WHSEC) return false;
  const partes = cabecera.split(',').map((p) => p.split('='));
  const t = partes.find((p) => p[0] === 't')?.[1];
  const firmas = partes.filter((p) => p[0] === 'v1').map((p) => p[1]);
  if (!t || !firmas.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const clave = await crypto.subtle.importKey('raw', new TextEncoder().encode(WHSEC), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', clave, new TextEncoder().encode(`${t}.${raw}`)));
  const hex = Array.from(mac, (b) => b.toString(16).padStart(2, '0')).join('');
  return firmas.some((f) => f.length === hex.length && [...f].reduce((acc, c, i) => acc | (c.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0);
}

const hoyMadrid = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date()); // AAAA-MM-DD
function sumaDias(iso: string, n: number) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

async function crearAcceso(s: any) {
  if (s.mode !== 'payment' || s.payment_status !== 'paid') return 'sin pagar todavía';
  const email = String(s.customer_details?.email ?? s.customer_email ?? '').trim().toLowerCase();
  if (!email) return 'sin email';
  const ref = String(s.client_reference_id ?? '');
  const m = ref.match(/^([a-z]+)-([a-z]+)$/);
  const plan = (m && PLANES.includes(m[2]) ? m[2] : POR_IMPORTE[s.amount_total]) ?? 'desconocido';
  // Stripe puede repetir el mismo aviso: si esta sesión ya está guardada, no se toca.
  const ya = await fetch(`${URL_SB}/rest/v1/accesos?stripe_session=eq.${encodeURIComponent(s.id)}&select=id&limit=1`, { headers: dbHeaders() });
  if (ya.ok && (await ya.json()).length) return 'ya registrado';
  // Renovación: si ya tiene un acceso activo, el nuevo empieza cuando acaba el anterior.
  const r = await fetch(`${URL_SB}/rest/v1/accesos?email=eq.${encodeURIComponent(email)}&estado=eq.activo&select=expira&order=expira.desc&limit=1`, { headers: dbHeaders() });
  const previo = r.ok ? (await r.json())[0] : null;
  const hoy = hoyMadrid();
  const inicio = previo && previo.expira > hoy ? previo.expira : hoy;
  const fila = {
    email, nombre: String(s.customer_details?.name ?? '').slice(0, 80) || null, plan, estado: 'activo',
    inicio, expira: sumaDias(inicio, DIAS), importe_cent: s.amount_total ?? null, moneda: s.currency ?? null,
    origen: m ? m[1] : null, stripe_session: s.id, stripe_pago: typeof s.payment_intent === 'string' ? s.payment_intent : null,
  };
  // Stripe puede repetir el aviso: si la sesión ya está guardada, no se duplica.
  const w = await fetch(`${URL_SB}/rest/v1/accesos?on_conflict=stripe_session`, {
    method: 'POST', headers: dbHeaders({ Prefer: 'resolution=ignore-duplicates,return=minimal' }), body: JSON.stringify(fila),
  });
  if (!w.ok) throw new Error(`No se pudo guardar el acceso: ${w.status} ${await w.text()}`);
  return `acceso ${plan} hasta ${fila.expira}`;
}

async function cambiarEstado(pago: string | null, estado: string) {
  if (!pago) return 'sin pago';
  const w = await fetch(`${URL_SB}/rest/v1/accesos?stripe_pago=eq.${encodeURIComponent(pago)}`, {
    method: 'PATCH', headers: dbHeaders({ Prefer: 'return=minimal' }), body: JSON.stringify({ estado }),
  });
  if (!w.ok) throw new Error(`No se pudo actualizar: ${w.status}`);
  return estado;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Solo POST' });
  const raw = await req.text();
  if (!(await firmaOk(raw, req.headers.get('stripe-signature')))) return json(400, { error: 'Firma no válida' });
  let ev: any;
  try { ev = JSON.parse(raw); } catch { return json(400, { error: 'JSON no válido' }); }
  try {
    const o = ev.data?.object ?? {};
    let r = 'ignorado';
    if (ev.type === 'checkout.session.completed' || ev.type === 'checkout.session.async_payment_succeeded') r = await crearAcceso(o);
    else if (ev.type === 'charge.refunded') r = o.refunded ? await cambiarEstado(o.payment_intent, 'reembolsado') : 'devolución parcial: sin cambios';
    else if (ev.type === 'charge.dispute.created') r = await cambiarEstado(o.payment_intent, 'disputa');
    console.log(ev.type, ev.id, r); // en los registros no se escribe el email
    return json(200, { ok: true, resultado: r });
  } catch (e) {
    console.error(ev.type, ev.id, String(e));
    return json(500, { error: 'Error guardando el acceso' }); // Stripe lo reintenta solo durante 3 días
  }
});
