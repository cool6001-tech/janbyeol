#!/usr/bin/env python3
"""
잔별 — 앱 아이콘 · 스플래시 원본 생성기
---------------------------------------------------------------
make-brand-images.py 의 밤하늘과 글씨를 그대로 써서,
스토어가 요구하는 크기로 resources/ 에 원본을 만듭니다.

    python3 scripts/make-app-resources.py
    npm run app:assets        ← 이 원본으로 안드로이드·iOS 아이콘 전 크기를 만듭니다

만들어지는 것
  resources/icon-only.png        1024x1024  앱스토어 · 구글 플레이 아이콘 (투명 없음)
  resources/icon-foreground.png  1024x1024  안드로이드 적응형 아이콘 앞면 (글씨만, 투명 배경)
  resources/icon-background.png  1024x1024  안드로이드 적응형 아이콘 뒷면 (밤하늘)
  resources/splash.png           2732x2732  켜질 때 잠깐 보이는 화면
  resources/splash-dark.png      2732x2732  (다크 모드도 같은 밤하늘)
  resources/play-feature.png     1024x500   구글 플레이 그래픽 이미지
  resources/play-icon-512.png    512x512    구글 플레이 스토어 등록용 아이콘

아이콘 테두리의 은은한 빛 — 어두운 배경화면에서도 아이콘이 묻히지 않게, 가장자리로 갈수록
푸른 빛이 번지도록 했습니다. 선을 그리지 않고 빛으로 처리해서, 폰마다 아이콘을 원·둥근 사각형 등
다른 모양으로 잘라도 테두리가 자연스럽게 빛나 보여요.
"""

import importlib.util
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("brand", os.path.join(HERE, "make-brand-images.py"))
brand = importlib.util.module_from_spec(spec)
spec.loader.exec_module(brand)

OUT = os.path.join(HERE, "..", "resources")


RIM_COLOR = (170, 190, 255)  # 테두리 빛 — 은은한 하늘빛


def rim_glow(img, inner=0.30, outer=0.52, strength=0.85):
    """가장자리로 갈수록 밝아지는 빛. inner·outer 는 가운데에서 잰 거리(한 변의 비율)."""
    size = img.size[0]
    mask = Image.new("L", (size, size))
    px = mask.load()
    for y in range(size):
        ny = abs(y / size - 0.5) * 2
        for x in range(size):
            nx = abs(x / size - 0.5) * 2
            r = (nx**4 + ny**4) ** 0.25 * 0.5  # 둥근 사각형 모양의 거리
            t = max(0.0, min(1.0, (r - inner) / (outer - inner)))
            px[x, y] = int(255 * strength * t**2.2)
    glow = Image.new("RGBA", (size, size), RIM_COLOR + (0,))
    glow.putalpha(mask)
    return Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")


def save(img, name):
    img.save(os.path.join(OUT, name), "PNG", optimize=True)
    print("  ", name, img.size)


def icon_only(size=1024):
    img = brand.vignette(brand.night_sky(size, size, seed=5, density=0.5, spiral=True), 0.35).convert("RGB")
    img = rim_glow(img)
    d = ImageDraw.Draw(img)
    f = brand.font(brand.SERIF_MED, int(size * 0.32))
    d.text((size / 2, size * 0.50), brand.TITLE, font=f, fill=brand.STARDUST_HI, anchor="mm")
    return img


def icon_foreground(size=1024):
    # 갤럭시에서 아이폰 아이콘(icon-only)과 같은 크기로 보이도록 — 원형 아이콘 폰에서는 조금 크게 보여요
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f = brand.font(brand.SERIF_MED, int(size * 0.28))
    d.text((size / 2, size * 0.50), brand.TITLE, font=f, fill=brand.STARDUST_HI + (255,), anchor="mm")
    return img


def icon_background(size=1024):
    img = brand.vignette(brand.night_sky(size, size, seed=5, density=0.5, spiral=True), 0.35).convert("RGB")
    # 갤럭시(One UI)는 적응형 아이콘 배경을 거의 전부(약 96%) 보여줍니다 — 실제 홈 화면을 재 보고 맞춘 값.
    # 그래서 빛이 그림의 바깥 가장자리에서 가장 밝도록 둡니다. (가운데 2/3만 보여 주는 원형 아이콘 폰에서는
    # 빛이 거의 보이지 않고 예전 아이콘처럼 보여요 — 빛을 안쪽에 두면 갤럭시에서 두꺼운 띠가 됩니다)
    return rim_glow(img, inner=0.29, outer=0.50)


def splash(size=2732):
    # 가운데만 화면에 남으니 별은 은은하게, 글씨는 작게
    img = brand.vignette(brand.night_sky(size, size, seed=23, density=0.6, spiral=False), 0.6).convert("RGB")
    d = ImageDraw.Draw(img)
    f = brand.font(brand.SERIF_MED, int(size * 0.07))
    d.text((size / 2, size * 0.50), brand.TITLE, font=f, fill=brand.STARDUST_HI, anchor="mm")
    return img


def play_feature(w=1024, h=500):
    img = brand.vignette(brand.night_sky(w, h, seed=11, density=1.0, spiral=True), 0.5).convert("RGB")
    d = ImageDraw.Draw(img)
    d.text((w / 2, h * 0.44), brand.TITLE, font=brand.font(brand.SERIF_MED, int(h * 0.24)), fill=brand.STARDUST_HI, anchor="mm")
    d.text((w / 2, h * 0.72), "사소한 하루가 별이 되는 곳", font=brand.font(brand.SANS_LIGHT, int(h * 0.06)), fill=brand.MIST_HI, anchor="mm")
    return img


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    print("잔별 앱 원본 생성 →", os.path.normpath(OUT))
    save(icon_only(), "icon-only.png")
    save(icon_foreground(), "icon-foreground.png")
    save(icon_background(), "icon-background.png")
    s = splash()
    save(s, "splash.png")
    save(s, "splash-dark.png")
    save(play_feature(), "play-feature.png")
    save(icon_only().resize((512, 512), Image.LANCZOS), "play-icon-512.png")
    print("끝. 이어서 npm run app:assets")
