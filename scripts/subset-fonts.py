#!/usr/bin/env python3
"""
카드용 한글 폰트 줄이기
---------------------------------------------------------------
Noto CJK 원본은 한 벌에 16MB쯤 됩니다. 그대로는 저장소에도 무겁고
Vercel 함수 용량에도 안 들어갑니다. 한글 음절 전체와 ASCII,
자주 쓰는 문장부호만 남겨서 합쳐 5MB 아래로 만듭니다.

    pip install fonttools
    python3 scripts/subset-fonts.py

리눅스 기준 경로입니다. 맥이라면 아래 SOURCES 의 경로를 직접 받은
Noto CJK 파일로 바꿔주세요. (음절을 통째로 남기므로 어떤 글자가
들어와도 깨지지 않습니다 — 사람들이 뭘 쓸지 모르니까요.)
"""

import os
from fontTools import subset
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "assets", "fonts")

# (원본 파일, TTC 안의 얼굴 번호 — 0 일본어 · 1 한국어, 내보낼 이름, 글자 고르는 함수 이름)
SOURCES = [
    ("/usr/share/fonts/opentype/noto/NotoSerifCJK-Medium.ttc", 1, "JanbyeolSerif-KR.otf", "ko"),
    ("/usr/share/fonts/opentype/noto/NotoSansCJK-Light.ttc", 1, "JanbyeolSans-KR.otf", "ko"),
    # 일본어로 쓴 별을 위한 뒷받침 — 카드는 한국어 글꼴을 먼저 쓰고, 없는 글자만 이걸로 그립니다
    ("/usr/share/fonts/opentype/noto/NotoSerifCJK-Medium.ttc", 0, "JanbyeolSerif-JP.otf", "ja"),
    ("/usr/share/fonts/opentype/noto/NotoSansCJK-Light.ttc", 0, "JanbyeolSans-JP.otf", "ja"),
]


def wanted_chars():
    chars = []
    chars += [chr(c) for c in range(0xAC00, 0xD7A4)]  # 한글 음절 11,172자 — 전부
    chars += [chr(c) for c in range(0x3131, 0x3164)]  # 호환 자모 (ㄱ ㄴ ㄷ …)
    chars += [chr(c) for c in range(0x0020, 0x007F)]  # ASCII
    chars += list("·…‘’“”―—–×÷°※→←↑↓♥★☆•　，、。！？：；")
    return "".join(chars)


def wanted_chars_ja():
    chars = []
    chars += [chr(c) for c in range(0x3040, 0x30A0)]  # 히라가나
    chars += [chr(c) for c in range(0x30A0, 0x3100)]  # 가타카나
    chars += [chr(c) for c in range(0x3000, 0x3040)]  # 일본어 문장부호·괄호
    chars += [chr(c) for c in range(0xFF01, 0xFFA0)]  # 전각 영숫자·반각 가나
    for c in range(0x4E00, 0xA000):  # 한자 — 일본에서 흔히 쓰는 JIS 제1·2수준 6,356자
        try:
            chr(c).encode("shift_jis")
            chars.append(chr(c))
        except UnicodeEncodeError:
            pass
    chars += [chr(c) for c in range(0x0020, 0x007F)]
    chars += list("·…‘’“”―—–×÷°※→←↑↓♥★☆•々〆ヶ")
    return "".join(chars)


def main():
    os.makedirs(OUT, exist_ok=True)
    texts = {"ko": wanted_chars(), "ja": wanted_chars_ja()}

    for src, index, name, kind in SOURCES:
        text = texts[kind]
        if not os.path.exists(src):
            print(f"건너뜀 — 원본이 없습니다: {src}")
            continue

        font = TTFont(src, fontNumber=index)
        opts = subset.Options()
        opts.desubroutinize = False  # 켜면 파일이 두 배로 붑니다
        opts.layout_features = ["kern", "vert", "vrt2", "liga"]
        opts.drop_tables += ["DSIG"]
        opts.notdef_outline = True
        opts.recalc_bounds = False

        s = subset.Subsetter(options=opts)
        s.populate(text=text)
        s.subset(font)

        path = os.path.join(OUT, name)
        font.save(path)
        print(f"{name}  {os.path.getsize(path) / 1024 / 1024:.1f}MB")


if __name__ == "__main__":
    main()
