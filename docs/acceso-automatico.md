# Acceso automático después de pagar

Cuando alguien paga en Stripe, su área privada se activa sola: Stripe la devuelve a la app, crea su contraseña y entra. En otro móvil u ordenador entra con su email y su contraseña (si la olvida, recibe un código de 6 cifras y elige otra). Tú no tienes que mandar ningún enlace.

Todo funciona en planes gratuitos: Supabase (base de datos, login por email y dos funciones) y Brevo (envío de los emails del código). Tardas unos 45 minutos la primera vez.

## Cómo funciona

1. La persona hace el diagnóstico. Sus datos de salud se quedan en su móvil.
2. Paga con el enlace de Stripe de su plan. Stripe la devuelve a `app.metanutricion.es/?s=cs_...#gracias` con la referencia de su pago (solo la conoce quien pagó).
3. Stripe avisa a la función `stripe-webhook` de Supabase. La función comprueba que el aviso viene de verdad de Stripe y guarda una fila en la tabla `accesos`: email, nombre, plan, fechas y referencia del pago. Nada de salud.
4. En `#gracias` la app ve «Pago completado · Activando tu acceso» y pide el acceso a la función `acceso` con esa referencia. Si el aviso de Stripe tarda unos segundos, la app reintenta sola.
5. Con el acceso ya activo, la app le pide crear una contraseña (o «Ahora no»). La función `acceso` crea su usuario en Supabase Auth con el email del pago ya confirmado; solo se puede hacer en las 72 horas siguientes al pago.
6. En otro dispositivo, en `#entrar` escribe email y contraseña. Si la olvidó, «¿Olvidaste tu contraseña?» le envía un código de 6 cifras y elige una nueva. En todos los casos, si el email tiene un pago activo, la función devuelve un acceso firmado con tu clave privada. La app lo comprueba con la clave pública y abre el área privada.
7. Si devuelves el dinero en Stripe, o hay una reclamación, la fila pasa a `reembolsado` o `disputa` y la app cierra el acceso la próxima vez que se abra con internet.

Los enlaces que creas tú desde el panel del coach siguen funcionando igual. Mientras no termines estos pasos, la app sigue con el sistema de antes (diagnóstico por WhatsApp y enlace manual).

## Lo que tienes que hacer tú

Las cuentas, claves y secretos los creas tú: nunca los pegues en el chat ni en el repositorio. Lo único que me puedes pasar son los tres datos públicos del paso 7.

### 1. Crea el proyecto de Supabase (5 min)

1. Entra en [supabase.com](https://supabase.com) y crea una cuenta (puedes entrar con GitHub).
2. Crea un proyecto llamado `metanutricion`. En **Region** elige **Central EU (Frankfurt)** o **West EU (Ireland)**: los datos se quedan en la Unión Europea. Guarda la contraseña de la base de datos en tu gestor de contraseñas.
3. En **Project Settings › API Keys** copia y guarda dos datos públicos: la **Project URL** (`https://xxxx.supabase.co`) y la **Publishable key** (empieza por `sb_publishable_`; en proyectos antiguos se llama `anon`). La **Secret key** y la **service_role** no las copies a ningún sitio.
4. Para cumplir el RGPD, acepta el acuerdo de tratamiento de datos (DPA) de Supabase en **Organization settings › Legal documents**.

### 2. Crea la tabla de accesos (2 min)

1. En **SQL Editor › New query**, pega el contenido entero de [`supabase/migrations/20261204000000_accesos.sql`](../supabase/migrations/20261204000000_accesos.sql) y pulsa **Run**.
2. En **Table Editor** verás la tabla `accesos` vacía. Ahí verás cada pago. Para anular un acceso a mano, cambia `estado` a `anulado`.

### 3. Crea tu clave de acceso (2 min)

1. Abre [app.metanutricion.es/tools/clave-acceso.html](https://app.metanutricion.es/tools/clave-acceso.html) (cuando la PR esté publicada; antes, abre el archivo `tools/clave-acceso.html` en tu ordenador).
2. Pulsa **Crear la pareja de claves**. Hazlo una sola vez.
3. Copia la **clave privada** al paso 4. Guarda la **clave pública** para el paso 7.

### 4. Crea las dos funciones (10 min)

En Supabase, **Edge Functions › Deploy a new function › Via Editor**:

1. Nombre `stripe-webhook`. Borra el código de ejemplo, pega el de [`supabase/functions/stripe-webhook/index.ts`](../supabase/functions/stripe-webhook/index.ts) y pulsa **Deploy**.
2. Nombre `acceso`. Pega el de [`supabase/functions/acceso/index.ts`](../supabase/functions/acceso/index.ts) y **Deploy**.
3. En cada una, abre **Details** (o **Settings**) y **desactiva «Verify JWT» / «Enforce JWT verification»**. Es necesario: Stripe no manda sesión y el navegador hace una llamada previa sin ella. Las dos funciones comprueban por dentro quién llama (la firma de Stripe y la sesión del cliente).
4. En **Edge Functions › Secrets** añade:
   - `ACCESS_PRIVATE_JWK`: la clave privada del paso 3, entera.
   - `STRIPE_WEBHOOK_SECRET`: lo sacas en el paso 5.
   - Opcional: `DIAS_ACCESO` (por defecto `91`: 12 semanas y una de revisión).

Si prefieres la terminal: `supabase functions deploy stripe-webhook` y `supabase functions deploy acceso` desde la carpeta del repositorio (el archivo `supabase/config.toml` ya desactiva la verificación JWT).

### 5. Conecta Stripe (5 min)

1. En Stripe, **Developers › Webhooks › Add endpoint** (en la cuenta FitHive Pro, en modo real).
2. URL: `https://xxxx.supabase.co/functions/v1/stripe-webhook` (tu Project URL del paso 1).
3. Eventos: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded` y `charge.dispute.created`.
4. Crea el endpoint, pulsa **Reveal** en **Signing secret** (empieza por `whsec_`) y pégalo en Supabase como `STRIPE_WEBHOOK_SECRET`.
5. En cada enlace de pago (Payment Links › el enlace › Editar › Después del pago), pon como página de confirmación:
   `https://app.metanutricion.es/?s={CHECKOUT_SESSION_ID}#gracias`
   Stripe cambia `{CHECKOUT_SESSION_ID}` por la referencia del pago y así la persona entra sin escribir nada.

### 6. Configura el email del código (15 min)

Supabase gratis solo envía emails a los miembros de tu equipo, y como mucho 2 por hora. Para tus clientes hace falta un servicio de envío. Brevo es gratis hasta 300 emails al día y es europeo.

1. Crea una cuenta en [brevo.com](https://www.brevo.com). En **Senders, domains & dedicated IPs › Domains**, añade `metanutricion.es` y crea en tu proveedor de dominio los registros DNS que te pida (DKIM, DMARC y el código de Brevo). Así los emails no caen en spam.
2. En **SMTP & API › SMTP** genera una clave SMTP.
3. En Supabase, **Authentication › Emails › SMTP Settings**, activa **Custom SMTP**:
   - Sender email: `hola@metanutricion.es` · Sender name: `MetaNutrición`
   - Host: `smtp-relay.brevo.com` · Port: `587`
   - Username: el usuario SMTP que te da Brevo · Password: la clave SMTP
4. En **Authentication › Rate Limits**, sube **emails por hora** a `60`.
5. En **Authentication › Emails › Templates**, cambia **Magic Link** y **Confirm signup** (a quien entra por primera vez le llega el segundo) por este texto:

   Asunto: `Tu código para entrar en MetaNutrición`

   ```html
   <h2>Tu código: {{ .Token }}</h2>
   <p>Escríbelo en la app para entrar en tu área privada. Caduca en 1 hora.</p>
   <p>O pulsa aquí desde el móvil donde hiciste el diagnóstico:</p>
   <p><a href="{{ .ConfirmationURL }}">Entrar en mi área privada</a></p>
   <p>Si no lo has pedido tú, ignora este email.</p>
   ```

6. En **Authentication › Providers › Email**, deja activado Email, con **Email OTP Length** en 6.
7. En **Authentication › URL Configuration**: Site URL `https://app.metanutricion.es` y, en Redirect URLs, añade `https://app.metanutricion.es/**`.
8. Acepta también el acuerdo de tratamiento de datos de Brevo.

### 7. Pásame los tres datos públicos

Envíame en el hilo:

- La **Project URL** (`https://xxxx.supabase.co`).
- La **Publishable key** (`sb_publishable_...`).
- La **clave pública** del paso 3.

Las pongo en `CONFIG` (`supabase.url`, `supabase.key` y `accessPublicKey`) y desde ese momento la app usa el acceso automático. También puedes ponerlas tú en `index.html` y ejecutar `node tools/csp.js`.

### 8. Que Supabase no se duerma (1 min)

Supabase pausa los proyectos gratuitos que pasan 7 días sin actividad, y entonces dejaría de recibir los pagos. Este repositorio trae una tarea diaria gratuita que lo evita (`.github/workflows/mantener-supabase.yml`, ya apunta a tu proyecto; empieza a funcionar cuando la PR está publicada). Solo si cambias de proyecto, crea en GitHub **Settings › Secrets and variables › Actions › Variables** la variable `SUPABASE_URL` con la nueva Project URL. Si alguna vez recibes el aviso de pausa, entra en el panel de Supabase y se reactiva.

### 9. Prueba real

1. Haz el diagnóstico en tu móvil y paga el plan Esencial con tu tarjeta.
2. Al terminar el pago debes entrar solo en tu área privada. Después, en otro móvil, abre `#entrar`, escribe tu email, mete el código y comprueba que también entras.
3. En Supabase › Table Editor › `accesos` verás tu fila. En Stripe, devuelve el pago: la fila pasa a `reembolsado` y, al volver a abrir la app con internet, el acceso se cierra.

## Datos y RGPD

- La tabla `accesos` guarda email, nombre, plan, fechas, importe y referencias de Stripe. No guarda datos de salud: el diagnóstico y el seguimiento se quedan en el móvil del cliente, y el coach solo los recibe por WhatsApp si el cliente los envía.
- Nadie puede leer la tabla desde la app: tiene seguridad por filas activada y sin permisos para el público. Solo las dos funciones, con la clave de servicio que Supabase guarda por dentro.
- Si un cliente pide borrar sus datos, borra su fila en `accesos` y su usuario en **Authentication › Users**.
- La página de privacidad ya explica este registro, Supabase y el envío de emails.
