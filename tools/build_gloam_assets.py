"""Build the original Dreamer: The Gloam Coast modular GLB pack.

All geometry and materials in this script are project-authored. The exported
files are deterministic and require no external textures or source assets.
"""

from __future__ import annotations

import math
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "game" / "assets" / "gloam"
OUTPUT.mkdir(parents=True, exist_ok=True)


def reset_scene() -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in bpy.data.materials:
        bpy.data.materials.remove(block)


def make_material(
    name: str,
    color: tuple[float, float, float, float],
    roughness: float = 0.78,
    metallic: float = 0.0,
    emission: tuple[float, float, float, float] | None = None,
) -> bpy.types.Material:
    surface = bpy.data.materials.new(name)
    surface.diffuse_color = color
    surface.use_nodes = True
    principled = surface.node_tree.nodes.get("Principled BSDF")
    principled.inputs["Base Color"].default_value = color
    principled.inputs["Roughness"].default_value = roughness
    principled.inputs["Metallic"].default_value = metallic
    if emission:
        principled.inputs["Emission Color"].default_value = emission
        principled.inputs["Emission Strength"].default_value = 3.0
    return surface


def bevel(obj: bpy.types.Object, width: float = 0.12, segments: int = 2) -> None:
    modifier = obj.modifiers.new("Weighted stone edges", "BEVEL")
    modifier.width = width
    modifier.segments = segments
    modifier.limit_method = "ANGLE"


def box(
    name: str,
    location: tuple[float, float, float],
    scale: tuple[float, float, float],
    surface: bpy.types.Material,
    bevel_width: float = 0.08,
) -> bpy.types.Object:
    # Authoring inputs use the runtime's Y-up convention. Blender is Z-up and
    # exports to glTF Y-up, so convert position and dimensions at this boundary.
    runtime_x, runtime_y, runtime_z = location
    bpy.ops.mesh.primitive_cube_add(
        location=(runtime_x, -runtime_z, runtime_y)
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (scale[0] / 2, scale[2] / 2, scale[1] / 2)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(surface)
    if bevel_width:
        bevel(obj, bevel_width)
    return obj


def cylinder(
    name: str,
    location: tuple[float, float, float],
    radius: float,
    depth: float,
    surface: bpy.types.Material,
    vertices: int = 16,
) -> bpy.types.Object:
    runtime_x, runtime_y, runtime_z = location
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices,
        radius=radius,
        depth=depth,
        location=(runtime_x, -runtime_z, runtime_y),
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(surface)
    bevel(obj, 0.08)
    return obj


def cone(
    name: str,
    location: tuple[float, float, float],
    radius: float,
    depth: float,
    surface: bpy.types.Material,
    vertices: int = 16,
) -> bpy.types.Object:
    runtime_x, runtime_y, runtime_z = location
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices,
        radius1=radius,
        radius2=0,
        depth=depth,
        location=(runtime_x, -runtime_z, runtime_y),
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(surface)
    return obj


def triangular_prism(
    name: str,
    width: float,
    height: float,
    depth: float,
    location: tuple[float, float, float],
    surface: bpy.types.Material,
) -> bpy.types.Object:
    half_w = width / 2
    half_d = depth / 2
    vertices = [
        (-half_w, -half_d, 0),
        (half_w, -half_d, 0),
        (0, -half_d, height),
        (-half_w, half_d, 0),
        (half_w, half_d, 0),
        (0, half_d, height),
    ]
    faces = [
        (0, 1, 2),
        (3, 5, 4),
        (0, 3, 4, 1),
        (1, 4, 5, 2),
        (2, 5, 3, 0),
    ]
    geometry = bpy.data.meshes.new(f"{name}_mesh")
    geometry.from_pydata(vertices, [], faces)
    geometry.update()
    obj = bpy.data.objects.new(name, geometry)
    bpy.context.collection.objects.link(obj)
    runtime_x, runtime_y, runtime_z = location
    obj.location = (runtime_x, -runtime_z, runtime_y)
    obj.data.materials.append(surface)
    bevel(obj, 0.06)
    return obj


def export_glb(filename: str) -> None:
    bpy.ops.object.select_all(action="SELECT")
    for obj in bpy.context.selected_objects:
        if obj.type == "MESH":
            for polygon in obj.data.polygons:
                polygon.use_smooth = False
    bpy.ops.export_scene.gltf(
        filepath=str(OUTPUT / filename),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
    )


def build_cathedral() -> None:
    reset_scene()
    stone = make_material("Vesper limestone", (0.34, 0.35, 0.34, 1), 0.94)
    dark = make_material("Wet slate", (0.055, 0.065, 0.075, 1), 0.72, 0.12)
    glass = make_material(
        "Blood rose glass",
        (0.24, 0.025, 0.035, 1),
        0.26,
        0.08,
        (0.32, 0.015, 0.02, 1),
    )
    box("Nave", (0, 9, 0), (24, 18, 46), stone, 0.18)
    triangular_prism("Nave_Roof", 26, 9, 48, (0, 18, 0), dark)
    box("Transept", (0, 7, -7), (42, 14, 15), stone, 0.16)
    triangular_prism("Transept_Roof", 16, 6, 44, (0, 14, -7), dark).rotation_euler[2] = math.pi / 2
    for side in (-1, 1):
        cylinder(f"Bell_Tower_{side}", (side * 8, 17.5, 19), 4.8, 35, stone, 16)
        cone(f"Bell_Spire_{side}", (side * 8, 40.5, 19), 6.2, 11, dark, 16)
        for level in range(3):
            box(
                f"Tower_Slit_{side}_{level}",
                (side * 8, 12 + level * 7, 14.15),
                (0.5, 2.3, 0.18),
                glass,
                0.01,
            )
    bpy.ops.mesh.primitive_torus_add(
        major_radius=3.2,
        minor_radius=0.34,
        major_segments=32,
        minor_segments=8,
        location=(0, -23.18, 17),
        rotation=(math.pi / 2, 0, 0),
    )
    rose = bpy.context.active_object
    rose.name = "Rose_Window"
    rose.data.materials.append(glass)
    box("High_Cross_V", (0, 34, -8), (0.38, 4.2, 0.38), dark, 0.03)
    box("High_Cross_H", (0, 34.7, -8), (2.5, 0.38, 0.38), dark, 0.03)
    export_glb("vesperhold-cathedral.glb")


def build_keep() -> None:
    reset_scene()
    basalt = make_material("Blackthorn basalt", (0.13, 0.15, 0.16, 1), 0.9, 0.05)
    iron = make_material("Black iron", (0.035, 0.04, 0.045, 1), 0.32, 0.82)
    ember = make_material(
        "Watch ember",
        (0.42, 0.12, 0.055, 1),
        0.3,
        0.02,
        (0.85, 0.16, 0.035, 1),
    )
    cylinder("Central_Keep", (0, 20, 0), 17, 40, basalt, 18)
    for index in range(8):
        angle = index * math.pi / 4
        box(
            f"Keep_Buttress_{index}",
            (math.cos(angle) * 16.8, 10, math.sin(angle) * 16.8),
            (3.4, 20, 5.5),
            basalt,
            0.12,
        ).rotation_euler[2] = -angle
    for side in (-1, 1):
        cylinder(f"Flank_Tower_{side}", (side * 22, 14, 4), 7, 28, basalt, 14)
        cone(f"Flank_Roof_{side}", (side * 22, 32, 4), 8.2, 8, iron, 14)
    box("Vault_Gate", (0, 4.5, -17.1), (7, 9, 0.7), iron, 0.16)
    for side in (-1, 1):
        box(f"Gate_Ember_{side}", (side * 4.5, 5.5, -18), (0.7, 1.3, 0.4), ember, 0.05)
    export_glb("blackthorn-keep.glb")


def build_port_kit() -> None:
    reset_scene()
    stone = make_material("Salt stone", (0.31, 0.34, 0.34, 1), 0.92)
    wood = make_material("Tarred oak", (0.12, 0.08, 0.055, 1), 0.88)
    iron = make_material("Dock iron", (0.055, 0.065, 0.07, 1), 0.34, 0.72)
    lamp = make_material(
        "Beacon flame",
        (0.55, 0.27, 0.06, 1),
        0.28,
        0.02,
        (1.0, 0.34, 0.04, 1),
    )
    cylinder("Lighthouse", (-16, 13, 0), 4.8, 26, stone, 16)
    cone("Lighthouse_Roof", (-16, 29, 0), 5.7, 6, iron, 16)
    cylinder("Beacon", (-16, 27, 0), 1.5, 2.2, lamp, 12)
    box("Crane_Mast", (10, 7, 0), (0.8, 14, 0.8), wood, 0.06)
    arm = box("Crane_Arm", (14, 13.5, 0), (9, 0.8, 0.8), wood, 0.06)
    arm.rotation_euler[1] = -0.12
    cylinder("Crane_Wheel", (10, 10, -0.7), 1.6, 0.35, iron, 16).rotation_euler[0] = math.pi / 2
    box("Quarantine_Chain", (0, 3, -7), (32, 0.34, 0.34), iron, 0.03)
    export_glb("port-landmarks.glb")


def build_dungeon_arch() -> None:
    reset_scene()
    stone = make_material("Crypt stone", (0.22, 0.22, 0.205, 1), 0.97)
    iron = make_material("Sealed iron", (0.04, 0.035, 0.032, 1), 0.38, 0.72)
    for side in (-1, 1):
        box(f"Arch_Pillar_{side}", (side * 3.9, 4.25, 0), (3.1, 8.5, 4.2), stone, 0.16)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=3.9,
        minor_radius=1.5,
        major_segments=24,
        minor_segments=8,
        abso_major_rad=1.25,
        abso_minor_rad=0.75,
        location=(0, 0, 8.0),
        rotation=(math.pi / 2, 0, 0),
    )
    arch = bpy.context.active_object
    arch.name = "Funerary_Arch"
    arch.data.materials.append(stone)
    box("Sealed_Door", (0, 3.5, 0.55), (5, 7, 0.55), iron, 0.08)
    export_glb("dungeon-arch.glb")


if __name__ == "__main__":
    build_cathedral()
    build_keep()
    build_port_kit()
    build_dungeon_arch()
    reset_scene()
