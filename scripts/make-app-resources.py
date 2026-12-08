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
"""

import importlib.util
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("brand", os.path.join(HERE, "make-brand-images.py"))
brand = importlib.util.module_from_spec(spec)
spec.loader.exec_module(brand)

OUT = os.path.join(HERE, "..", "resources")


def save(img, name):
    img.save(os.path.join(OUT, name), "PNG", optimize=True)
    print("  ", name, img.size)


def icon_only(size=1024):
    img = brand.vignette(brand.night_sky(size, size, seed=5, density=0.5, spiral=True), 0.35).convert("RGB")
    d = ImageDraw.Draw(img)
    f = brand.font(brand.SERIF_MED, int(size * 0.32))
    d.text((size / 2, size * 0.50), brand.TITLE, font=f, fill=brand.STARDUST_HI, anchor="mm")
    return img


def icon_foreground(size=1024):
    # 적응형 아이콘은 가운데 약 66% 만 보장되므로 글씨를 조금 작게
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f = brand.font(brand.SERIF_MED, int(size * 0.24))
    d.text((size / 2, size * 0.50), brand.TITLE, font=f, fill=brand.STARDUST_HI + (255,), anchor="mm")
    return img


def icon_background(size=1024):
    return brand.vignette(brand.night_sky(size, size, seed=5, density=0.5, spiral=True), 0.35).convert("RGB")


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
    print("끝. 이어서 npm run app:assets")
