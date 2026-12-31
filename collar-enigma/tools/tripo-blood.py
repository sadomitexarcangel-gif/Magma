#!/usr/bin/env python3
"""Tripo3D — convierte la parte roja extraida (sangre) en un modelo 3D con textura.

Uso:
    export TRIPO_API_KEY="tsk_..."
    python3 tools/tripo-blood.py

Genera:
    assets/models/Blood_Glyph_Tripo.glb  (modelo con textura de sangre)

Requiere el SDK:  pip install tripo3d pillow
"""
import asyncio
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INPUT = ROOT / "assets" / "red_part.png"
OUTPUT = ROOT / "assets" / "models" / "Blood_Glyph_Tripo.glb"

PROMPT = (
    "3D blood texture glyph: deep crimson liquid blood, glossy wet surface, "
    "dark red veins and droplets, viscous blood material, ethereal crimson glow"
)


async def main():
    try:
        from tripo3d import TripoClient
    except ImportError:
        print("Instala el SDK: pip install tripo3d", file=sys.stderr)
        return 1
    if not INPUT.exists():
        print(f"No existe {INPUT}", file=sys.stderr)
        return 1

    client = TripoClient()  # lee TRIPO_API_KEY del entorno
    try:
        task_id = await client.image_to_model(
            str(INPUT),
            texture=True,
            pbr=True,
            prompt=PROMPT,
        )
        print("task:", task_id)
        task = await client.wait_for_task(task_id, verbose=True)
        out = task.output
        url = out.pbr_model or out.model
        if not url:
            print("La tarea no devolvio modelo:", task.status, file=sys.stderr)
            return 1
        OUTPUT.parent.mkdir(parents=True, exist_ok=True)
        await client.download_file(url, str(OUTPUT))
        print("OK ->", OUTPUT)
        return 0
    finally:
        await client.close()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
