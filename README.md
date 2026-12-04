# MetaNutrición

App web gratuita del programa de hábitos alimentarios de 12 semanas. Es un único `index.html` sin servidor, publicado con GitHub Pages.

- Modo coach: abre la app desde un dispositivo con tu clave de coach para crear planes y enlaces de cliente.
- Modo cliente: cada cliente abre su enlace personal firmado (caduca al trimestre).

## Configuración

Edita el bloque `CONFIG` al principio de `index.html` (busca `var CONFIG`):

| Campo | Qué poner |
| --- | --- |
| `appUrl` | La dirección pública de la app |
| `coachPublicKey` | Tu clave pública (pestaña Cliente). Con ella, solo tus dispositivos pueden crear planes |
| `youtube` | La dirección de tu canal de YouTube |
| `whatsapp` | Tu número con prefijo, sin espacios ni + |
| `amazonTag` | Tu identificador de afiliado de Amazon |
| `imgBase` | Carpeta con fotos de producto, por ejemplo `img/` |
| `precio` | Precio del programa en euros (se muestra al final del diagnóstico) |
| `plazasLibres` | Plazas fundadoras que quedan; 0 oculta el aviso |
| `garantiaDias` | Días de garantía de devolución |
| `coach` | Nombre, texto y foto de la tarjeta «Tu coach» |
| `vsl` | Vídeo de venta del paso «Tu método», antes del precio: `youtube` (enlace), `vimeo` (enlace) o `mp4` (archivo del repositorio), más `titulo`, `duracion` y `poster` (imagen del repositorio). Vacío = no se muestra |
| `supabase` | `url` y `key` (clave publicable) del proyecto de Supabase para el acceso automático. Son públicas. Vacío = acceso manual como antes |
| `accessPublicKey` | Clave pública del acceso automático (la crea `tools/clave-acceso.html`) |

## Enlaces útiles

- `app.metanutricion.es/#entrar`: entrar en el área privada con el email (acceso automático).
- `app.metanutricion.es/#coach`: muestra «Soy el coach» para importar tu clave en un dispositivo nuevo (ya no aparece a los visitantes).
- `#diagnostico-ig`, `#diagnostico-gym`, `#diagnostico-wa`, `#diagnostico-tt`, `#diagnostico-yt`: abren el diagnóstico y añaden «Vengo de…» al mensaje de WhatsApp para saber de dónde llega cada cliente.

## Embudo

El diagnóstico tiene tres fases, con una barra que las muestra arriba y la acción principal en una barra flotante abajo:

1. **Diagnóstico** (parte alta del embudo): portada, cuatro preguntas y su resultado (calorías, ritmo saludable y entreno).
2. **Tu método** (parte media): el vídeo de venta (`CONFIG.vsl`), lo que le ha frenado y cómo lo resuelve el programa, su semana 12, la nota del coach y lo que gana. El vídeo solo se carga al pulsarlo.
3. **Tu plan** (parte final): compromiso de días, planes, garantía, preguntas frecuentes y pago con Stripe.

## Acceso automático después de pagar

Con Supabase configurado, el área privada se activa sola tras el pago: Stripe avisa a una función que guarda el acceso, y el cliente entra con un código que le llega por email. Guía paso a paso en [docs/acceso-automatico.md](docs/acceso-automatico.md). Sin configurar, todo sigue como antes.

## Diseño

Una sola familia tipográfica: Inter variable, servida desde `fonts/`. Los titulares grandes usan su corte Display automáticamente (peso 700-800, tracking cerrado). Profundidad en tres niveles de sombra (`--e1` a `--e3`), barras flotantes con desenfoque, y movimiento con propósito (entrada de cada paso, cifras que cuentan, respuesta al pulsar) que se apaga con «reducir movimiento».

## Menús

- Cada alimento tiene una ración realista por comida (`BOUNDS`): nunca más de un plátano y medio, medio aguacate o 2 o 3 latas de atún. Si a alguien le faltan calorías, se añade pan o fruta como acompañamiento.
- La semana sigue las guías de la AESAN: pescado 3 o 4 veces (al menos 1 azul), legumbre 3 o 4, carne roja como mucho 2 y fruta de postre.
- Todas las recetas tienen pasos de preparación y tiempo aproximado.

Los textos de las 12 lecciones, los retos y los suplementos están en el bloque `PROGRAM`.

## Seguridad

- `index.html` lleva una política de seguridad (CSP) que solo deja ejecutar los scripts que están en el archivo. **Después de cambiar cualquier `<script>`, ejecuta `node tools/csp.js`** (y `node tools/csp.js --check` para comprobarlo). Si no, la app no arranca.
- Los códigos que llegan por WhatsApp (diagnóstico `MN1`, check-in `MN2`) y las fichas pegadas se validan campo a campo antes de usarse.
- La app no se deja abrir dentro de un marco de otra web, y el enlace personal del cliente se quita de la barra de direcciones al abrirlo.
- GitHub Pages no permite cabeceras propias: `frame-ancestors` y `X-Frame-Options` no se pueden poner; por eso la protección contra marcos va en el código.

## Seguimiento de clientes

Cada domingo la app pide al cliente un check-in obligatorio (peso, cintura, hambre, energía, sueño, estrés, pasos y lo que más le ha costado; menú, entrenos y agua salen de sus toques diarios). Hasta que lo hace, no se desbloquea la lección de la semana. Lo envía por WhatsApp con un código `MN2`; el coach lo pega en la pestaña **Seguimiento** y ve avisos por cliente y puede descargar todo en CSV.

## Demo

Con `demo: true` en `CONFIG` (y `coachPublicKey` y `appUrl` vacíos) el botón de pago abre un pago simulado de 0 € y aparece una barra para saltar entre el diagnóstico y el panel del coach. Nunca en la app publicada.
