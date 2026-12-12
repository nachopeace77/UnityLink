<p align="center">
  <img src="server/public/icon.svg" width="96" alt="UnityLink">
</p>

<h1 align="center">UnityLink</h1>
<p align="center"><b>by PEACE AUDIO LABS</b>b> · Designed by <a href="https://www.nachopeace.com">Nacho Peace</a>a> · <a href="https://www.peaceaudiolabspro.com">peaceaudiolabspro.com</a>a></p>p>
<p align="center"><b>Escucha remota en tiempo real para estudios de mezcla y mastering.</b><br>
Tu cliente escucha tu sesión en vivo desde cualquier país, en el navegador de su teléfono o computadora,<br>
y te deja comentarios marcados con el minuto exacto de la canción.</p>

---

## Cómo funciona

```
 DAW (master)                       Servidor UnityLink                     Cliente
 ┌──────────────┐   wss:// Opus     ┌──────────────────┐   https + wss     ┌─────────────────────┐
 │ UnityLink    │ ────────────────▶ │ relay de salas   │ ────────────────▶ │ navegador (iPhone,  │
 │ VST3 / AU    │ ◀──────────────── │ sin dependencias │ ◀──────────────── │ Android, PC, Mac)   │
 └──────────────┘   comentarios     └──────────────────┘   comentarios     └─────────────────────┘
```

1. Inserta **UnityLink** como último plugin del bus master.
2. Pulsa **GO LIVE**.
3. Pulsa **COPIAR LINK** (o deja que el cliente escanee el **QR**) y envíalo por WhatsApp o email.
4. El cliente abre el link, escribe su nombre y pulsa **Escuchar en vivo**. No instala nada.
5. Sus comentarios aparecen en el plugin con la marca de tiempo del DAW (`01:42 Ana: sube la voz`).
   **COPIAR NOTAS** te deja la lista de revisiones lista para pegar.

## Características

| | |
|---|---|
| **Calidad** | Opus 192 / 320 / 510 kbps, o **Lossless PCM 24-bit** a la frecuencia de tu sesión (44.1 – 192 kHz) |
| **Latencia** | Paquetes de 10 ms. El cliente elige su buffer: Ultra (~80 ms), Baja, Normal o Estable |
| **Cero clics en tu sesión** | El hilo de audio nunca bloquea (FIFO sin locks); la red corre en su propio hilo |
| **No acumula retraso** | Si la red se atasca, UnityLink salta al presente en lugar de crecer la latencia |
| **Comentarios con tiempo** | Cada comentario lleva la posición del playhead de tu DAW |
| **Talkback** | El cliente mantiene pulsado un botón y te habla: su voz suena en tus monitores (Opus, cancelación de eco, un cliente a la vez). Lo activas, silencias y nivelas desde el plugin |
| **Volumen idéntico** | Sin normalización ni procesamiento: el oyente escucha a 0 dB, igual que tu master. Plugin y web muestran el mismo pico en dBFS para comprobarlo |
| **Sala por proyecto** | El código de sala se guarda en el proyecto: el mismo cliente siempre usa el mismo link |
| **Contraseña opcional** | Por sala |
| **Bounce seguro** | No transmite durante exportaciones offline |
| **Mono / estéreo** | Se adapta al bus |
| **Móvil y tablet** | Reproductor web responsive (PWA) para teléfono, tablet y computadora; mantiene la pantalla encendida |
| **Inglés y español** | Plugin y web en EN/ES: automático según el sistema, o a elección (AJUSTES en el plugin, botón ES/EN en la web) |

### Compatibilidad

| DAW | Formato |
|---|---|
| Fender Studio Pro (Studio One), FL Studio, Ableton Live, Cubase, Reaper, Bitwig | **VST3** (Windows / macOS / Linux) |
| Logic Pro, GarageBand, Ableton (Mac), Digital Performer | **AU** (macOS) |
| Pro Tools | **AAX**: requiere el AAX SDK de Avid y firma PACE (ver abajo) |
| Sin DAW / fuente externa | **App Standalone** (toma la entrada de tu interfaz) |

El oyente funciona en cualquier navegador moderno: Safari iOS, Chrome Android, Chrome, Edge, Firefox, Safari macOS.

---

## 1 · Pon en línea el servidor (una sola vez)

El servidor está en [`server/`](server): un solo archivo Node.js **sin dependencias**.

**Opción A: Render (un clic, HTTPS incluido)**
1. En [render.com](https://render.com): *New → Blueprint* → elige este repositorio (usa `render.yaml`).
2. Te da una URL como `https://unitylink-xxxx.onrender.com`.
3. En el plugin → **AJUSTES** → servidor: `wss://unitylink-xxxx.onrender.com`.
   > El plan gratis se duerme tras 15 min sin uso (tarda unos 50 s en despertar). Con el plan *Starter* queda siempre activo.

**Opción B: VPS propio con dominio (latencia mínima)**: Hetzner, DigitalOcean, Vultr… elige la región entre tú y tus clientes.
```bash
git clone https://github.com/nachopeace77/UnityLink && cd UnityLink/deploy
DOMAIN=link.tudominio.com docker compose up -d     # HTTPS automático con Let's Encrypt
```
Servidor en el plugin: `wss://link.tudominio.com`

**Opción C: Prueba local / red de tu estudio**
```bash
cd server && node server.js        # http://localhost:8080
```
Servidor en el plugin: `ws://IP-de-tu-PC:8080`

## 2 · Instala el plugin

Descarga desde **Actions → último build → Artifacts**, o desde **Releases** si creaste una etiqueta `v*`:

- **Windows**: `UnityLink-…-Windows-Setup.exe`, o copia `UnityLink.vst3` a `C:\Program Files\Common Files\VST3`.
- **macOS**: `UnityLink-macOS-Installer.pkg` (VST3 + AU + app). Si macOS lo bloquea: clic derecho → *Abrir*, o
  `sudo xattr -cr /Library/Audio/Plug-Ins/VST3/UnityLink.vst3 /Library/Audio/Plug-Ins/Components/UnityLink.component`.
- **Linux**: copia `UnityLink.vst3` a `~/.vst3`.

---

## Compilar desde el código

Requisitos: CMake ≥ 3.22, un compilador C++17 (Visual Studio 2022 / Xcode 15 / GCC 11+). JUCE, Opus, el generador de QR y la fuente Barlow se descargan solos.

```bash
cmake -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release
```

Salida en `build/UnityLink_artefacts/Release/` (`VST3/`, `AU/`, `Standalone/`).

Tests:
```bash
cmake -B build -DUNITYLINK_BUILD_TESTS=ON && cmake --build build --config Release
node server/server.js &
build/UnityLinkStreamTest_artefacts/Release/UnityLinkStreamTest ws://127.0.0.1:8080 TEST01 1 5
node server/test/smoke.js
```

Cada `push` compila Windows, macOS (binario universal Apple Silicon + Intel) y Linux en GitHub Actions, ejecuta un test real de streaming plugin → servidor y genera los instaladores.
Para publicar una versión: `git tag v1.0.0 && git push --tags`.

### Pro Tools (AAX)
Descarga el AAX SDK desde tu cuenta de desarrollador de Avid y compila con
`-DUNITYLINK_AAX_SDK=/ruta/al/aax-sdk`. Para distribuirlo hay que firmarlo con PACE (wraptool).

---

## Estructura

```
Source/            Plugin JUCE (C++17)
  StreamEngine     Captura, remuestreo a 48 kHz, Opus / PCM24, red, comentarios
  WebSocket*       ws:// propio · wss:// nativo (WinHTTP en Windows, NSURLSession en macOS)
  PluginEditor     Interfaz (GO LIVE, QR, medidores, comentarios, ajustes)
server/            Relay Node.js sin dependencias + reproductor web (public/)
deploy/            docker-compose + Caddy (HTTPS automático)
installer/         Instalador Windows (Inno Setup)
tests/             Test de streaming y captura de la interfaz
```

**Protocolo**: cada paquete WebSocket lleva una cabecera de 20 bytes (`UL`, códec, canales, estado de reproducción, muestras, sample rate, posición del DAW en ms, secuencia) seguida del audio Opus o PCM 24-bit. Detalle en [`Source/Protocol.h`](Source/Protocol.h).

## Hoja de ruta

- **UnityLink Proyectos** (siguiente): álbumes con portada, tracklist numerado, versiones, comentarios en la onda, descargas bloqueables por proyecto y por canción, un link privado por proyecto y panel solo para el estudio.
- **Video sincronizado** (próxima actualización): compartir la pantalla del DAW o un video junto al audio, alineados.
- **Multicanal / Atmos**: 5.1 y 7.1.4 con renderizado binaural en el navegador.
- **Plugin receptor**: escuchar a otro estudio dentro de tu DAW.
- **Cuentas y salas permanentes** con historial de versiones de cada mezcla.
- **Firma y notarización** (Apple Developer ID + certificado de firma de código en Windows) para instalar sin advertencias.

## Talkback

- El cliente pulsa **Mantén para hablar** (o **Dejar abierto**) en el reproductor web. Su voz llega al plugin y se suma a la **salida del plugin**, después de capturar lo que se transmite: tú la oyes en tus monitores y el cliente nunca se escucha a sí mismo.
- No entra en exportaciones offline. **Ojo:** si exportas en tiempo real mientras el cliente habla, su voz quedaría en el archivo. Apaga el talkback durante esos bounces.
- Mientras habla, el reproductor baja su música 18 dB (opcional) para evitar acoples si usa altavoces.
- Necesita HTTPS en el servidor (los navegadores solo dan acceso al micrófono en sitios seguros).

## Volumen idéntico al estudio

UnityLink no normaliza ni comprime: el audio llega al oyente tal cual sale de tu master, con el volumen del reproductor fijo en **0 dB** (solo se puede bajar, nunca subir). El plugin muestra **PICO −x.x dBFS** de lo que envía y la web muestra **PICO −x.x dBFS** de lo que recibe: deben coincidir (±0.3 dB con Opus; exacto en Lossless). Lo único que cambia es el volumen del teléfono o computadora del cliente.

## Licencias

- [JUCE 8](https://juce.com/legal/juce-8-licence/): AGPLv3 o licencia comercial de JUCE (gratis por debajo de su límite de ingresos). Si distribuyes UnityLink de forma comercial y cerrada, revisa la licencia que te corresponde.
- [Opus](https://opus-codec.org/license/) (BSD), [QR Code generator](https://github.com/nayuki/QR-Code-generator) (MIT), [Barlow](https://github.com/jpt/barlow) (OFL).
- VST es una marca de Steinberg Media Technologies GmbH.

<p align="center"><sub>© Peace Audio Labs · Designed by Nacho Peace</sub></p>
