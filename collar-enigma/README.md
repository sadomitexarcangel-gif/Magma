# Collar Enigma — 3D Animated Pendant

Proyecto de demo: collar 3D con dije fusionado `$6`, eslabón de collar que se abre y cierra, material metálico y animaciones legendarias. Incluye sonido de risa malvada sintetizado.

## Contenido

- `assets/models/Pendant.glb` — modelo glTF 2.0 binario (17 nodos, 14 mallas, 4 materiales, 6 animaciones).
- `assets/models/collar_enigma.glb` — modelo original (collar con puzzle de pieces).
- `assets/audio/evil_laugh.wav` — risa malvada sintetizada (44,1 kHz, mono, 16 bits).
- `index.html`, `style.css`, `main.js` — vista previa web (Three.js por CDN) que carga el GLB y reproduce las animaciones.
- `tools/build-assets.mjs` — script para regenerar `collar_enigma.glb`.
- `tools/build-pendant.mjs` — script para regenerar `Pendant.glb`.
- `assets/models/Wings_Evil_Ethereal.glb` — par de alas animadas (malignas/etéreas): membranas entre dedos, huesos de tubo, núcleos luminosos y chispas orbitales (55 nodos, 52 mallas, 4 materiales, 5 animaciones).
- `wings.html`, `main-wings.js` — vista previa web de las alas (Three.js por CDN).
- `tools/build-wings.mjs` — script para regenerar `Wings_Evil_Ethereal.glb`.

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

## Especificaciones del modelo Wings_Evil_Ethereal.glb

Total: 5 234 vértices, 7 720 triángulos. Par de alas simétricas con membrana etérea entre dedos óseos, núcleos luminosos, anillo aura y chispas. Sin texturas, lista para Unity, Unreal, Godot o Three.js.

### Nodos

- `WingsRoot` — grupo raíz (gira 360° en `showcase_spin`)
- `LeftWing` / `RightWing` — alas izquierda y derecha (espejo)
  - `*Shoulder` — articulación (esfera metálica)
  - `*Spine` — espina dorsal hacia el cuerpo
  - `*Bone_0`..`*Bone_3` — huesos de los 4 dedos (tubo curvado por Catmull-Rom)
  - `*Thumb` — pulgar
  - `*Panel_0`..`*Panel_4` — membranas: interna (espina→dedo 0), entre dedos y externa (dedo 4→espina), material semitransparente con emisión roja-sangre
  - `*Core` — núcleo brillante en la base de cada ala (emisión cian)
  - `*Aura` — anillo luminoso alrededor de cada núcleo
  - `*Spark_0`..`*Spark_11` — chispas orbitales etéreas por ala

### Materiales

- Dark Chrome — metalness 1, roughness 0.3 (huesos y hombros)
- Membrane — metalness 0.55, roughness 0.28, emisión roja-sangre 0x6d0f26 intensidad 1.5, transparente 0.8, doble cara
- Core — metalness 0.4, roughness 0.12, emisión cian-azul 0x39d0ff intensidad 3.4
- Spark — metalness 0.1, roughness 0.2, emisión magenta 0xff5fd0 intensidad 2.2

### Animaciones (TRS, keyframes densos)

- `idle_hover` (6 s, loop) — flotado suave, latido del núcleo y chispas en órbita
- `wing_flap` (1,1 s, loop) — aleteo: las alas se pliegan y despliegan rítmicamente
- `ethereal_pulse` (4 s, loop) — pulso etéreo: núcleos y anillos aura escalan al ritmo, las chispas giran rápido
- `legendary_spread` (3 s, loop) — las alas se pliegan completamente, se despliegan de golpe y vuelven a plegarse
- `showcase_spin` (4 s, loop) — todo el par de alas rota 360° alrededor de su eje Y

## Especificaciones del modelo Blood_Glyph_Ethereal.glb

Generado a partir de la parte roja extraída de la imagen original (`assets/red_part.png`), convertida en un glifo de sangre 3D con animaciones etéreas legendarias.

- `assets/models/Blood_Glyph_Ethereal.glb` — glifo `$` extruido con textura de sangre (material líquido-metal), núcleo luminoso, anillo aura, chispas y gotas de sangre orbitando.
- `tools/build-blood.mjs` — script para regenerar el GLB a partir de `tools/data/blood_contours.json`.
- `tools/tripo-blood.py` — integración con Tripo3D (requiere `TRIPO_API_KEY`); convierte `red_part.png` en un modelo 3D con textura de sangre.

### Animaciones

- `ethereal_legendary` (4 s, loop) — pulso etéreo: el glifo late y se balancea, la gema escala y gira, el anillo aura rota dos vueltas, chispas y gotas de sangre orbitan.
- `blood_pulse` (2,6 s, loop) — latido de sangre (escala del glifo y la gema).
- `legendary_spin` (4 s, loop) — rotación completa 360° sobre su eje Y.

## Integración rápida

- Three.js: cargar `assets/models/Pendant.glb` o `assets/models/Wings_Evil_Ethereal.glb` con `GLTFLoader`; los clips aparecen en `gltf.animations`.
- Unity: importar el GLB; los clips se convierten en Animator clips (loop en `idle_sway`).
- Unreal: el importador glTF genera animaciones de nodo.

## Regenerar

```
npm install
npm run build
```
Usa `npm run build:wings` para regenerar solo las alas.
