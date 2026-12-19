# Asistente IA de MetaNutrición: cómo ponerlo en marcha

El asistente sustituye al seguimiento personal por WhatsApp y a la videollamada:

- **Chat** en la pestaña «Asistente»: responde dudas con los datos del plan de cada persona (Claude Haiku 5.5).
- **Revisión del domingo**: al guardar el check-in, la persona pulsa «Recibir mi revisión» y recibe al momento un logro, una lectura de la tendencia, hasta 3 ajustes y un mensaje (Claude Sonnet 5.5).
- **Informe de progreso en PDF** en las semanas 4, 8 y 12. Se crea en el móvil y no usa la IA ni ningún servidor.

Nada de esto guarda conversaciones en un servidor. La función solo suma uno a un contador por persona y día (tabla `asistente_uso`).

## Orden para publicar (no cambies el orden)

1. **Anthropic** (console.anthropic.com)
   - Billing: añade crédito (5 $ bastan para empezar) y pon un límite mensual de gasto.
   - DPA: las condiciones comerciales de Anthropic ya incluyen el acuerdo de tratamiento de datos; guarda una copia (anthropic.com/legal).
   - API Keys: crea una clave llamada `metanutricion-asistente`. Cópiala solo en el paso 3; no la pegues en ningún chat.
2. **Supabase > SQL Editor**: pega y ejecuta `supabase/migrations/20261219000000_asistente_uso.sql`.
3. **Supabase > Edge Functions > Secrets**: añade `ANTHROPIC_API_KEY` con la clave del paso 1.
   Opcionales: `ASISTENTE_MAX_DIA` (mensajes al día por persona, 30 por defecto) y `COACH_PUBLIC_KEY` (para clientes con enlace manual).
4. **Supabase > Edge Functions > Deploy a new function**, con el nombre `asistente`: sube los tres archivos de `supabase/functions/asistente/` (`index.ts`, `metodo.ts`, `lecciones.ts`). En los ajustes de la función, desactiva **Verify JWT**.
   Con la CLI: `supabase functions deploy asistente` (ya lleva `verify_jwt = false` en `supabase/config.toml`).
5. **Prueba** con tu propio acceso: abre la app, pestaña Asistente, activa y haz 3 o 4 preguntas. Haz un check-in y pide tu revisión.
6. **Publica la app** (merge a `main`). Con `CONFIG.asistente: true`, la app enseña la pestaña y envía las revisiones al asistente.

Si algo falla después de publicar, pon `asistente: false` en `CONFIG`: la app vuelve al reporte por WhatsApp sin tocar nada más.

## Cambiar lo que sabe el asistente

- Método, tono, límites y temas más buscados: `supabase/functions/asistente/metodo.ts`.
- Las 12 lecciones se copian solas de `index.html` con `node tools/lecciones-asistente.js` (vuelve a ejecutarlo si cambias una lección y despliega la función otra vez).

## Coste esperado

Unos 0,50 € por cliente en 12 semanas (60 mensajes y 12 revisiones). Con el límite de 30 mensajes al día, el peor caso ronda los 5 $ por cliente.

## Legal

- La pantalla del asistente avisa de que es una IA (Reglamento de IA, art. 50) y pide un consentimiento separado para datos de salud.
- `privacidad.html#asistente` explica qué se envía, a quién (Anthropic, fuera de la UE) y qué no se guarda.
- Pendiente recomendado: una evaluación de impacto (EIPD) breve, porque se tratan datos de salud con un proveedor de IA.
