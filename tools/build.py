# Ascend wiki build: fetches the icons data/game.json points at and makes an enemy portrait for every enemy: a render
# captured in Studio (img/enemies_local/<Name>.png) when there is one, else drawn from the Husk body in the export with
# the enemy's Paint tint and Strip. Run after a new export: python tools/build.py
# Icons already downloaded are kept; drawn portraits are always redrawn (they are cheap).
import json
import os
import re
import urllib.request

import numpy as np
from PIL import Image, ImageDraw

from runs import fetch_runs

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data", "game.json")
ICONS = os.path.join(ROOT, "img", "icons")
# Icons drawn here (img/icons_local/<asset id>.png) win over Roblox's copy: an upload still in review comes back as a
# placeholder.
LOCAL = os.path.join(ROOT, "img", "icons_local")
ENEMIES = os.path.join(ROOT, "img", "enemies")
RENDERS = os.path.join(ROOT, "img", "enemies_local")
AGENT = {"User-Agent": "ascend-wiki-build/1.0"}

EYE = (255, 122, 46)
HEAD = (1.5, 1.25, 1.25)  # the R6 head mesh at 1.25 scale reads about this big
LIGHT = np.array([-0.45, 0.75, -0.5])
LIGHT = LIGHT / np.linalg.norm(LIGHT)
SIZE, SUPER = 320, 4


def asset_ids(data):
	text = json.dumps(data)
	return sorted(set(re.findall(r"rbxassetid://(\d+)", text)))


def copy_local(ids):
	for asset in ids:
		source = os.path.join(LOCAL, asset + ".png")
		if os.path.exists(source):
			Image.open(source).convert("RGBA").save(os.path.join(ICONS, asset + ".png"))


def fetch_icons(data):
	os.makedirs(ICONS, exist_ok=True)
	copy_local(asset_ids(data))
	wanted = [i for i in asset_ids(data) if not os.path.exists(os.path.join(ICONS, i + ".png"))]
	if not wanted:
		return
	url = "https://thumbnails.roblox.com/v1/assets?assetIds=" + ",".join(wanted) + "&size=420x420&format=Png&isCircular=false"
	with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=30) as reply:
		listing = json.load(reply)
	for item in listing.get("data", []):
		if item.get("state") != "Completed" or not item.get("imageUrl"):
			print("icon not ready:", item.get("targetId"), item.get("state"))
			continue
		with urllib.request.urlopen(urllib.request.Request(item["imageUrl"], headers=AGENT), timeout=30) as reply:
			open(os.path.join(ICONS, str(item["targetId"]) + ".png"), "wb").write(reply.read())


def hex_rgb(value):
	value = value.lstrip("#")
	return np.array([int(value[i:i + 2], 16) for i in (0, 2, 4)], dtype=float)


def tinted(color, paint):
	base = hex_rgb(color)
	if not paint:
		return base
	return base + (hex_rgb(paint["Tint"]) - base) * paint["Amount"]


def boxes_for(enemy, body):
	strip = set(enemy.get("Strip", []))
	paint = enemy.get("Paint")
	boxes = []
	for name, part in body.items():
		if name in strip:
			continue
		size = HEAD if name == "Head" else part["Size"]
		boxes.append((np.array(part["Position"], float), np.array(size, float), tinted(part["Color"], paint), False))
	for side in (-0.32, 0.32):
		boxes.append((np.array([side, 1.58, -HEAD[2] / 2 - 0.02]), np.array([0.36, 0.15, 0.04]), np.array(EYE, float), True))
	return boxes


def camera():
	yaw, pitch = np.radians(-28), np.radians(-14)
	turn = np.array([[np.cos(yaw), 0, np.sin(yaw)], [0, 1, 0], [-np.sin(yaw), 0, np.cos(yaw)]])
	tilt = np.array([[1, 0, 0], [0, np.cos(pitch), -np.sin(pitch)], [0, np.sin(pitch), np.cos(pitch)]])
	return tilt @ turn


FACES = [((0, 1, 3, 2), (-1, 0, 0)), ((4, 6, 7, 5), (1, 0, 0)), ((0, 4, 5, 1), (0, -1, 0)), ((2, 3, 7, 6), (0, 1, 0)),
	((0, 2, 6, 4), (0, 0, -1)), ((1, 5, 7, 3), (0, 0, 1))]


def faces_of(box, view):
	center, size, color, glow = box
	corners = np.array([[x, y, z] for x in (-0.5, 0.5) for y in (-0.5, 0.5) for z in (-0.5, 0.5)]) * size + center
	seen = []
	for index, normal in FACES:
		facing = view @ np.array(normal, float)
		if facing[2] >= -1e-6:  # the camera looks down +z after the view turn, so front faces point to -z
			continue
		shade = 1.0 if glow else 0.75 + 0.75 * max(0.0, float(np.dot(normal, LIGHT)))
		points = (view @ corners[list(index)].T).T
		seen.append((points[:, 2].mean(), points[:, :2], np.clip(color * shade, 0, 255), glow))
	return seen


def render(enemy, body, path):
	view = camera()
	faces, frame = [], []
	for box in boxes_for(enemy, body):
		faces.extend(faces_of(box, view))
	for box in boxes_for({}, body):  # every portrait framed on the whole body, so a legless one is not blown up
		frame.extend(faces_of(box, view))
	flat = np.concatenate([f[1] for f in frame])
	low, high = flat.min(axis=0), flat.max(axis=0)
	scale = (SIZE * SUPER * 0.8) / max(high - low)
	middle = (low + high) / 2
	canvas = Image.new("RGBA", (SIZE * SUPER, SIZE * SUPER), (0, 0, 0, 0))
	draw = ImageDraw.Draw(canvas)
	for _, points, color, _ in sorted(faces, key=lambda f: (f[3], -f[0])):
		pixels = [((x - middle[0]) * scale + SIZE * SUPER / 2, (middle[1] - y) * scale + SIZE * SUPER / 2) for x, y in points]
		fill = tuple(int(c) for c in color) + (255,)
		edge = tuple(int(c * 0.55) for c in color) + (255,)
		draw.polygon(pixels, fill=fill, outline=edge, width=SUPER * 2)
	canvas.resize((SIZE, SIZE), Image.LANCZOS).save(path)


def copy_render(name):
	source = os.path.join(RENDERS, name + ".png")
	if not os.path.exists(source):
		return False
	Image.open(source).convert("RGBA").save(os.path.join(ENEMIES, name + ".png"))
	return True


def main():
	data = json.load(open(DATA, encoding="utf-8"))
	fetch_icons(data)
	os.makedirs(ENEMIES, exist_ok=True)
	body = data["Body"]
	for name, enemy in data["Enemies"].items():
		path = os.path.join(ENEMIES, name + ".png")
		if copy_render(name):
			continue
		# A skinned enemy's config no longer describes the block body, so its last drawn portrait is kept.
		if enemy.get("Skin") and os.path.exists(path):
			continue
		render(enemy, body, path)
	for name, variant in data.get("Variants", {}).items():
		if not copy_render("Variant_" + name):
			render({"Paint": variant.get("Look")}, body, os.path.join(ENEMIES, "Variant_" + name + ".png"))
	print("built", len(data["Enemies"]), "portraits,", len(os.listdir(ICONS)), "icons")
	fetch_runs()


if __name__ == "__main__":
	main()
