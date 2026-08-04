"""Build the original The Gloam Coast modular GLB pack.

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


def build_village_kit() -> None:
    """A village cluster with three readable house silhouettes."""
    reset_scene()
    plaster = make_material("Village lime plaster", (0.46, 0.43, 0.36, 1), 0.94)
    timber = make_material("Weathered oak frame", (0.105, 0.067, 0.041, 1), 0.9)
    roof = make_material("Mossed village slate", (0.075, 0.09, 0.082, 1), 0.93)
    cloth = make_material("Lantern Company blue", (0.045, 0.13, 0.21, 1), 0.72)
    stone = make_material("Well stone", (0.29, 0.29, 0.27, 1), 0.97)

    house_specs = [
        (-23, 7.5, 11.0, 8.0, 0.0),
        (0, 9.5, 13.0, 9.0, math.pi),
        (23, 6.5, 10.0, 7.0, 0.0),
    ]
    for index, (x, height, width, depth, yaw) in enumerate(house_specs):
        root = bpy.data.objects.new(f"Village_House_{index}_ROOT", None)
        bpy.context.collection.objects.link(root)
        body = box(
            f"Village_House_{index}_Body",
            (x, height * 0.42, 0),
            (width, height * 0.84, depth),
            plaster,
            0.12,
        )
        roof_mesh = triangular_prism(
            f"Village_House_{index}_Roof",
            width + 1.4,
            3.2,
            depth + 1.3,
            (x, height * 0.84, 0),
            roof,
        )
        door = box(
            f"Village_House_{index}_Door",
            (x, 1.45, -(depth / 2 + 0.08)),
            (1.55, 2.9, 0.22),
            timber,
            0.04,
        )
        for beam_index, beam_x in enumerate((-width * 0.32, width * 0.32)):
            beam = box(
                f"Village_House_{index}_Beam_{beam_index}",
                (x + beam_x, height * 0.43, -(depth / 2 + 0.14)),
                (0.34, height * 0.76, 0.25),
                timber,
                0.025,
            )
            beam.parent = root
        for child in (body, roof_mesh, door):
            child.parent = root
        root.rotation_euler[2] = yaw

    cylinder("Village_Well", (0, 0.8, -17), 2.3, 1.6, stone, 20)
    cylinder("Village_Well_Roof", (0, 5.1, -17), 3.5, 0.55, roof, 12)
    for side in (-1, 1):
        box(f"Well_Post_{side}", (side * 2.1, 3.1, -17), (0.35, 4.6, 0.35), timber, 0.04)
    box("Village_Noticeboard", (10, 2.1, -16), (4.8, 3.2, 0.35), timber, 0.05)
    box("Village_Notice", (10, 2.35, -16.22), (3.7, 2.15, 0.08), cloth, 0.01)
    export_glb("village-kit.glb")


def build_guild_hall() -> None:
    reset_scene()
    stone = make_material("Guild foundation stone", (0.27, 0.28, 0.27, 1), 0.96)
    plaster = make_material("Guild warm plaster", (0.49, 0.43, 0.34, 1), 0.9)
    timber = make_material("Guild black oak", (0.075, 0.046, 0.03, 1), 0.82)
    roof = make_material("Guild blue slate", (0.045, 0.075, 0.095, 1), 0.76)
    brass = make_material("Guild gilt", (0.49, 0.31, 0.075, 1), 0.35, 0.72)
    banner = make_material("Lantern banner", (0.035, 0.12, 0.2, 1), 0.66)
    lantern = make_material(
        "Guild lantern glass",
        (0.62, 0.34, 0.08, 1),
        0.28,
        0.04,
        (1.0, 0.31, 0.035, 1),
    )

    box("Guild_Foundation", (0, 1.4, 0), (26, 2.8, 18), stone, 0.16)
    box("Guild_Main_Hall", (0, 7.7, 0), (24, 10.4, 16), plaster, 0.15)
    triangular_prism("Guild_Roof", 27, 6.8, 19, (0, 12.9, 0), roof)
    box("Guild_Entry", (0, 4.0, -8.3), (4.0, 6.8, 0.55), timber, 0.06)
    box("Guild_Awning", (0, 7.3, -10.8), (11.0, 0.65, 5.2), roof, 0.06).rotation_euler[0] = -0.12
    for side in (-1, 1):
        box(f"Guild_Awning_Post_{side}", (side * 4.6, 3.8, -11.9), (0.45, 7.0, 0.45), timber, 0.04)
        box(f"Guild_Banner_{side}", (side * 7.4, 8.2, -8.45), (2.7, 6.4, 0.12), banner, 0.02)
        cylinder(f"Guild_Lantern_{side}", (side * 2.7, 6.1, -9.0), 0.42, 1.1, lantern, 12)
    cylinder("Guild_Crest_Ring", (0, 10.3, -8.55), 1.7, 0.32, brass, 24).rotation_euler[0] = math.pi / 2
    box("Guild_Crest_V", (0, 10.3, -8.78), (0.22, 2.4, 0.18), brass, 0.02)
    export_glb("guild-hall.glb")


def build_market_square() -> None:
    reset_scene()
    wood = make_material("Market oak", (0.14, 0.085, 0.047, 1), 0.9)
    stone = make_material("Market paving", (0.31, 0.3, 0.27, 1), 0.98)
    brass = make_material("Market brass", (0.42, 0.25, 0.06, 1), 0.34, 0.74)
    fabrics = [
        make_material("Market wine cloth", (0.28, 0.035, 0.045, 1), 0.72),
        make_material("Market ochre cloth", (0.42, 0.22, 0.055, 1), 0.74),
        make_material("Market teal cloth", (0.035, 0.17, 0.18, 1), 0.72),
    ]

    cylinder("Market_Fountain_Base", (0, 0.55, 0), 5.2, 1.1, stone, 24)
    cylinder("Market_Fountain_Bowl", (0, 1.2, 0), 3.8, 0.45, stone, 24)
    cylinder("Market_Fountain_Saint", (0, 3.4, 0), 0.8, 4.4, brass, 16)
    for index, angle in enumerate((0.3, 1.75, 3.2, 4.65, 5.55)):
        x = math.cos(angle) * 12.5
        z = math.sin(angle) * 12.5
        root = bpy.data.objects.new(f"Market_Stall_{index}_ROOT", None)
        bpy.context.collection.objects.link(root)
        counter = box(f"Market_Stall_{index}_Counter", (x, 1.4, z), (5.6, 2.0, 2.6), wood, 0.05)
        canopy = box(f"Market_Stall_{index}_Canopy", (x, 4.4, z), (6.4, 0.25, 4.2), fabrics[index % len(fabrics)], 0.03)
        for side in (-1, 1):
            post = box(f"Market_Stall_{index}_Post_{side}", (x + side * 2.6, 2.7, z), (0.22, 4.2, 0.22), wood, 0.025)
            post.parent = root
        counter.parent = root
        canopy.parent = root
        root.rotation_euler[2] = -angle + math.pi / 2
    for index, (x, z) in enumerate(((-7, -5), (8, 5), (8, -7), (-9, 7))):
        box(f"Market_Crate_{index}", (x, 0.55, z), (1.4, 1.1, 1.4), wood, 0.04)
    export_glb("market-square.glb")


def build_lake_landmarks() -> None:
    reset_scene()
    stone = make_material("Lake bridge stone", (0.3, 0.31, 0.29, 1), 0.96)
    wood = make_material("Lake waterlogged oak", (0.105, 0.07, 0.045, 1), 0.93)
    roof = make_material("Lake mill roof", (0.08, 0.095, 0.088, 1), 0.91)
    iron = make_material("Lake mill iron", (0.045, 0.05, 0.052, 1), 0.34, 0.75)

    for span in range(-3, 4):
        box(f"Lake_Bridge_Deck_{span}", (span * 4.1, 1.5, 0), (4.3, 1.0, 5.8), stone, 0.12)
    for side in (-1, 1):
        for post in range(-4, 5):
            box(f"Lake_Bridge_Post_{side}_{post}", (post * 3.3, 3.0, side * 2.7), (0.35, 3.6, 0.35), stone, 0.05)
        box(f"Lake_Bridge_Rail_{side}", (0, 4.2, side * 2.7), (29, 0.42, 0.42), stone, 0.05)
    box("Lake_Mill_House", (19, 5.0, -11), (12, 10, 9), stone, 0.14)
    triangular_prism("Lake_Mill_Roof", 14, 4.2, 11, (19, 10, -11), roof)
    bpy.ops.mesh.primitive_torus_add(
        major_radius=4.2,
        minor_radius=0.34,
        major_segments=24,
        minor_segments=8,
        location=(25.2, 11, 4.7),
        rotation=(math.pi / 2, 0, 0),
    )
    wheel = bpy.context.active_object
    wheel.name = "Lake_Mill_Wheel"
    wheel.data.materials.append(wood)
    for index in range(8):
        spoke = box(f"Lake_Mill_Spoke_{index}", (25.2, 4.7, -11), (0.3, 8.0, 0.3), iron, 0.02)
        spoke.rotation_euler[1] = index * math.pi / 4
    export_glb("lake-landmarks.glb")


def build_guild_interior() -> None:
    reset_scene()
    floor = make_material("Guild interior floor", (0.105, 0.067, 0.04, 1), 0.88)
    wall = make_material("Guild interior plaster", (0.36, 0.32, 0.26, 1), 0.95)
    timber = make_material("Guild interior beams", (0.065, 0.038, 0.024, 1), 0.84)
    board = make_material("Quest board parchment", (0.48, 0.36, 0.18, 1), 0.89)
    ember = make_material(
        "Guild interior lantern",
        (0.55, 0.27, 0.055, 1),
        0.26,
        0.02,
        (1.0, 0.28, 0.025, 1),
    )

    box("Interior_Floor", (0, -0.3, 0), (24, 0.6, 18), floor, 0.04)
    box("Interior_Back_Wall", (0, 5.0, 8.8), (24, 10, 0.6), wall, 0.08)
    for side in (-1, 1):
        box(f"Interior_Side_Wall_{side}", (side * 11.7, 5.0, 0), (0.6, 10, 18), wall, 0.08)
        for beam_z in (-6.5, 0, 6.5):
            box(f"Interior_Beam_{side}_{beam_z}", (side * 11.25, 5, beam_z), (0.45, 10, 0.45), timber, 0.04)
    box("Interior_Guild_Counter", (0, 1.7, 4.7), (11.5, 3.4, 2.4), timber, 0.07)
    box("Interior_Quest_Board", (-7.2, 4.7, 8.35), (6.3, 5.4, 0.25), timber, 0.04)
    for row in range(2):
        for column in range(3):
            box(
                f"Interior_Quest_{row}_{column}",
                (-8.8 + column * 1.6, 5.6 - row * 2.0, 8.15),
                (1.25, 1.45, 0.06),
                board,
                0.01,
            )
    for side in (-1, 1):
        box(f"Interior_Bench_{side}", (side * 6.8, 0.7, -4.4), (7.2, 1.4, 1.5), timber, 0.05)
        cylinder(f"Interior_Lantern_{side}", (side * 7.8, 7.1, 4.2), 0.45, 1.4, ember, 12)
    export_glb("guild-interior.glb")


if __name__ == "__main__":
    build_cathedral()
    build_keep()
    build_port_kit()
    build_dungeon_arch()
    build_village_kit()
    build_guild_hall()
    build_market_square()
    build_lake_landmarks()
    build_guild_interior()
    reset_scene()
