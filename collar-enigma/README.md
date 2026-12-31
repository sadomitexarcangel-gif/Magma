# Collar Enigma — 3D Animated Pendant

Proyecto de demo: collar 3D con dije fusionado `$6`, eslabón de collar que se abre y cierra, material metálico y animaciones legendarias. Incluye sonido de risa malvada sintetizado.

## Contenido

- `assets/models/Pendant.glb` — modelo glTF 2.0 binario (17 nodos, 14 mallas, 4 materiales, 6 animaciones).
- `assets/models/collar_enigma.glb` — modelo original (collar con puzzle de pieces).
- `assets/audio/evil_laugh.wav` — risa malvada sintetizada (44,1 kHz, mono, 16 bits).
- `index.html`, `style.css`, `main.js` — vista previa web (Three.js por CDN) que carga el GLB y reproduce las animaciones.
- `tools/build-assets.mjs` — script para regenerar `collar_enigma.glb`.
- `tools/build-pendant.mjs` — script para regenerar `Pendant.glb`.

## Especificaciones del modelo Pendant.glb

Total: 26 164 vértices, 19 780 triángulos (≈ 19,8 k triángulos). Bajo costo de GPU, sin texturas, lista para importar en Unity, Unreal, Godot o Three.js.

### Nodos

- `ChainLinks` (malla de cadena, metal oscuro)
- `ClaspRoot` — eslabón de collar con mecanismo que se abre y cierra:
  - `Clasp_Body` — cuerpo circular (arco de 290°) del eslabón
  - `Clasp_Gate` — puerta articulada que gira para abrir/cerrar el eslabón
  - `Clasp_Hook` — anillo de enganche al extremo de la cadena
- `PendantRoot` — grupo raíz del dije:
  - `Bail` — anillo de sujeción
  - `GlyphRoot` — grupo del emblema fusionado:
    - `Glyph_S_Arc` — trazo S del signo `$`
    - `Glyph_Loop_Spiked` — lazo cerrado (el `6`) con púas
    - `Glyph_Bar_Right` — barra vertical de la `$`
    - `Glyph_Bar_Left` — barra `|` en el lado izquierdo
    - `Ethereal_Gem` — gema central con emisión etérea metalizada
  - `Aura_Ring` — anillo luminoso etéreo que rodea el emblema
  - `Spark_0`, `Spark_1`, `Spark_2` — chispas orbitales menores

### Materiales

- Dark Chrome (cadena, anillo) — metalness 1, roughness 0.38
- Ethereal Metal (embeas del dije) — metalness 1, roughness 0.16, emisión violeta 0x6a4cff intensidad 1.1
- Ethereal Glow — metalness 0.4, roughness 0.1, emisión cian-azul 0x39d0ff intensidad 2.4
- Ethereal Core — metalness 0.5, roughness 0.08, emisión cian-azul 0x39d0ff intensidad 3.0

### Animaciones (TRS, keyframes densos)

- `idle_sway` (5 s, loop) — sacudida suave de la raíz
- `clasp_open` (1,1 s) — la puerta del eslabón se abre girando CCW
- `clasp_close` (1,1 s) — la puerta del eslabón se cierra girando CW
- `clasp_open_close` (3 s, loop) — abre, mantiene cerrado, cierra, mantiene abierto
- `ethereal_legendary` (4 s, loop) — pulso etéreo: la gema escala y gira, el anillo aura rota dos vueltas y escala oscila, las chispas orbitan, la raíz del emblema tiembla levemente
- `legendary_spin` (4 s, loop) — el dije completo gira 360° alrededor de su eje Y

## Integración rápida

- Three.js: cargar `assets/models/Pendant.glb` con `GLTFLoader`; los clips aparecen en `gltf.animations`.
- Unity: importar el GLB; los clips se convierten en Animator clips (loop en `idle_sway`).
- Unreal: el importador glTF genera animaciones de nodo.

## Regenerar

```
npm install
npm run build
```
