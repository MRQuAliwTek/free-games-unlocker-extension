<p align="center"><img src="../store/promo-large-1400x560.png" alt="Free Games Unlocker"></p>

# Free Games Unlocker

[English](../README.md) · [Türkçe](README.tr.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · **Español** · [Italiano](README.it.md) · [Português (Brasil)](README.pt-BR.md) · [Русский](README.ru.md) · [Polski](README.pl.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [简体中文](README.zh-CN.md)

Free Games Unlocker llena automáticamente tu biblioteca con lo que regalan la Epic Games Store, Fab, Steam, GOG, IndieGala, Prime Gaming e itch.io. Ya no tienes que revisar siete tiendas cada semana ni hacer clic en cada oferta.

<p align="center">
  <img src="../store/screenshots/es/1-one-button.png" width="49%" alt="">
  <img src="../store/screenshots/es/2-automatic.png" width="49%" alt="">
  <img src="../store/screenshots/es/4-no-cost.png" width="49%" alt="">
  <img src="../store/screenshots/es/3-settings.png" width="49%" alt="">
</p>

## Qué añade

- **Epic Games Store**: los juegos gratis semanales y diarios, además de los títulos y DLC siempre gratuitos
- **Fab**, el mercado de assets para Unreal Engine y otros motores: ofertas por tiempo limitado y todos los demás assets que no cuestan nada
- **Steam**: juegos y DLC que se regalan durante una promoción y que te quedas para siempre, además de títulos free-to-play
- **GOG**: promociones y los juegos que nunca cuestan nada
- **IndieGala**: los juegos que regala
- **Prime Gaming**: los juegos incluidos en una suscripción a Amazon Prime, si tienes una
- **itch.io**: juegos de pago con un 100 % de descuento que el desarrollador te deja conservar

De forma predeterminada añade todo lo que no cuesta nada, lo que con el tiempo puede sumar miles de títulos. Si solo quieres las promociones por tiempo limitado, elígelo en la configuración.

## Cómo funciona

- La extensión usa las cuentas en las que ya has iniciado sesión en este navegador. Nunca pide tu contraseña ni la lee.
- Se ejecuta al abrir el navegador, después cada pocas horas y cuando empieza una nueva promoción. Tras la instalación, una página explica qué usa la extensión; la primera ejecución comienza cuando aceptas.
- Las tiendas se revisan a la vez en segundo plano. Las pestañas solo se abren cuando hacen falta, todas en un mismo grupo. Un solo botón lo inicia o lo detiene todo.
- De Humble Bundle la extensión no añade nada: solo te avisa cuando allí regalan un juego, y lo consigues tú. Al principio está desactivado, porque el sitio no permite herramientas automáticas.

## Instalación

1. Descarga este repositorio (**Code → Download ZIP**) y descomprímelo en una carpeta que vayas a conservar. El navegador carga la extensión desde ahí, así que no la muevas ni la borres después.
2. Abre `chrome://extensions` (en Edge, `edge://extensions`) y activa el **Modo Desarrollador**.
3. Haz clic en **Cargar descomprimida** y elige la carpeta que contiene `manifest.json`.
4. En ese mismo navegador, inicia sesión en las tiendas que uses: [Epic Games Store](https://store.epicgames.com/login), [Fab](https://www.fab.com/), [Steam](https://store.steampowered.com/login/), [GOG](https://www.gog.com/en/#openlogin), [IndieGala](https://www.indiegala.com/login), [Prime Gaming](https://luna.amazon.com/claims/home), [itch.io](https://itch.io/login).
5. La página de configuración se abre sola y explica qué usa la extensión. Pulsa **Aceptar e iniciar** y empezará la primera ejecución.

Funciona en Chrome, Edge y otros navegadores Chromium a partir de la versión 116. Los nombres de los botones pueden variar un poco según el navegador.

Para actualizar, sustituye los archivos de la carpeta por los nuevos y pulsa el botón de recargar (↻) en la página de extensiones.

## Uso

- A partir de ahí funciona sola. Haz clic en el icono de la extensión para ver qué es gratis ahora, qué se ha añadido y cuándo será la próxima comprobación.
- **Iniciar todo** / **Detener todo** controla todas las tiendas a la vez; **Iniciar** / **Detener**, junto a una tienda, solo esa. **Pausar** detiene todo y desactiva las ejecuciones automáticas; **Reanudar** continúa donde se quedó. Al detenerse, también se cierran las pestañas.
- **Ejecutar en segundo plano** se puede activar en cualquier momento, incluso durante una ejecución: las pestañas se cierran y el trabajo continúa sin molestar.
- En la configuración, «¿Qué conseguir?» te deja elegir entre todo lo que es gratis o solo las promociones por tiempo limitado. También puedes desactivar tiendas, cambiar cada cuánto se comprueba y poner límites por ejecución.
- La extensión está disponible en 44 idiomas. Usa el idioma del navegador; puedes elegir otro en la configuración.

### Cuando te necesita

La extensión no resuelve captchas ni introduce contraseñas. Se detiene, muestra **!** en su icono y envía una notificación.

| Qué ha pasado | Qué hacer |
|---|---|
| No has iniciado sesión en una tienda | Inicia sesión. La extensión se da cuenta y continúa sola. |
| Captcha en una página de pago | Haz clic en la notificación y resuélvelo en la pestaña. El pedido continúa ahí; la extensión espera 10 minutos. |
| Acuerdo de licencia o ventana de confirmación | Acéptalo en la pestaña o activa la aceptación automática en la configuración (desactivada de forma predeterminada). |
| PIN del control parental | Introdúcelo en la pestaña. |
| Comprobación del navegador («Un momento…») | La extensión espera alrededor de un minuto. Si la página no avanza, haz clic en la notificación y completa la comprobación en la pestaña; después todo continúa solo. |
| Fab rechaza añadir contenido (401) | Añade una vez a mano cualquier contenido gratuito en fab.com para aceptar las condiciones. |
| Un juego de Prime necesita una cuenta vinculada | Abre la página del juego y vincula una vez con Amazon tu cuenta de esa tienda. La siguiente ejecución consigue el juego. |
| Un juego de Prime viene con un código | La ventana de la extensión muestra el código. Pulsa **Canjear**, introdúcelo en esa tienda y después pulsa **Hecho**. |
| Humble Bundle regala un juego (si lo has activado) | Abre la página y consíguelo allí; la extensión te lo deja a ti. |

### Configuración

| Ajuste | Predeterminado | Descripción |
|---|---|---|
| ¿Qué conseguir? | Conseguir todos los juegos gratis | La elección importa en Epic, Fab, Steam y GOG. En las otras tiendas solo se trata de promociones, así que allí las dos opciones hacen lo mismo. |
| Ejecutar al abrir el navegador | Activado | Inicia todas las plataformas a la vez unos segundos después de que se abra el navegador (o su primera ventana). |
| Intervalo de comprobación (horas) | 4 | También se ejecuta sola cuando empieza una nueva promoción. Todas las plataformas se ejecutan a la vez. |
| Ejecutar en segundo plano | Desactivado | Trabaja sin pestañas cuando es posible. Si aun así hace falta una, se queda en el grupo de pestañas contraído y no pasa al frente. |
| Pestañas de trabajo | En un solo grupo de pestañas | Normalmente solo se abre una pestaña cuando hay algo que añadir, y se cierra justo después. Epic Games, Humble Bundle y lo que es gratis por tiempo limitado en Fab siempre necesitan una. La otra opción es «Sin grupo». |
| Traer las pestañas de trabajo al frente | Desactivado | Por defecto se abren en segundo plano. Actívalo para ver lo que ocurre. |
| Epic: DLC y complementos gratuitos | Activado | Los que requieren un juego base que no tienes se omiten y se reintentan más tarde. |
| Epic: Máximo de elementos del catálogo por ejecución | 15 | El montón de juegos y DLC gratuitos para siempre se va procesando a este ritmo. Los valores altos pueden hacer que Epic pida captchas. |
| Aceptar automáticamente las ventanas de acuerdo y confirmación | Desactivado | Las ventanas de la página de pago (Epic y Fab), como el contrato de licencia de un editor (EULA) o la renuncia al derecho de desistimiento de la UE, se aceptan por ti. Si está desactivado, la extensión se detiene y te pregunta. |
| Fab: Canal | Todos (cualquier motor / formato) | Elige uno si solo quieres contenido gratuito para un motor o formato concreto. |
| Steam: Máximo de licencias por ejecución | 20 | Steam permite que una cuenta añada unas 30 licencias gratuitas cada 1,5 horas; la extensión no pasa de 25 en ese tiempo y espera 1 hora si llega al límite. |
| GOG: Conseguir las promociones | Activado | GOG pide esto a cambio: quien consigue una promoción acepta correos publicitarios de GOG y de sus socios. Puedes darte de baja en tu cuenta de GOG. |
| itch.io: Recursos, herramientas, cómics y más | Desactivado | También añade recursos para juegos, herramientas, cómics, libros y bandas sonoras. Si está desactivado, solo juegos. |
| Humble Bundle | Desactivado | Desactivado al principio, porque este sitio no permite herramientas automáticas; activarlo es decisión tuya. Entonces la extensión mira la página de la tienda una vez al día y te avisa cuando un juego es gratis. Conseguirlo queda en tus manos. |

## Seguridad y privacidad

- No gasta dinero: solo hace un pedido si la página de pago muestra un total de 0 o indica que el artículo no cuesta nada.
- No desbloquea contenido de pago ni elude ninguna protección. Hace lo mismo que los botones de las propias tiendas.
- En las páginas de las tiendas lee si has iniciado sesión, el nombre de tu cuenta, lo que tienes y el texto de las páginas de producto y de pago. Solo lo usa para llenar tu biblioteca y mostrarte el resultado.
- La configuración, el historial y el registro se quedan en este navegador. No se envía nada al desarrollador; la extensión solo se comunica con los sitios de las propias tiendas.

Los detalles están en la [política de privacidad](../PRIVACY.md) (en inglés).

## Conviene saber

- Necesitas una cuenta en cada tienda que uses. Fab funciona con la cuenta de Epic Games y Prime Gaming con una cuenta de Amazon que tenga Prime. Las tiendas que no uses se pueden desactivar.
- Solo funciona mientras el navegador está abierto.
- Los catálogos grandes se añaden poco a poco, siempre con las promociones primero. Steam limita cuántas licencias puede añadir una cuenta en poco tiempo.
- Un DLC se omite si no tienes el juego base que necesita.
- En GOG, conseguir una promoción significa aceptar correos publicitarios de la tienda y de sus socios. Puedes desactivar las promociones.
- Lo que siempre es gratis en itch.io solo se puede descargar, no añadir a la biblioteca.

## Licencia

[GPL-3.0](../LICENSE)

Este es un proyecto independiente. No está afiliado a Epic Games, Valve, GOG, IndieGala, Amazon, itch.io ni Humble Bundle, ni cuenta con su respaldo. Es posible que las condiciones de uso de las tiendas no permitan reclamar contenido automáticamente; usas la extensión bajo tu propia responsabilidad.

Las notas de desarrollo están en el [README en inglés](../README.md#development).
