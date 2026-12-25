#!/usr/bin/env python3
"""한국어 번역 다듬기.

원본의 locales/ko-KR 파일을 직접 고치면 매주 병합할 때 부딪히므로, 원본은 그대로 두고
빌드 직전에 이 스크립트가 고친 결과를 씁니다. (빌드 뒤 git checkout locales/ko-KR 로 되돌아감)
  1) ko_terms.tsv: 영어 원문이 정확히 같은 항목의 번역을 바꿈
  2) TERMS: 나머지 번역문 안의 용어를 바꾸고 조사를 맞춤
"""
import re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KO = ROOT / "locales/ko-KR/opencadstudio.ftl"
EN = ROOT / "locales/en-US/opencadstudio.ftl"
SUM = ROOT / "locales/ko-KR/command-summaries.txt"
TERMS = [("레이어", "도면층"), ("엔터티", "객체"), ("폴리라인", "폴리선"), ("엔드포인트", "끝점"),
         ("서클", "원"), ("텍스트", "문자"), ("희미한 스타일", "치수 스타일"), ("희미한 문자", "치수 문자"), ("희미한 텍스트", "치수 문자"), ("센터 마크", "중심 표식")]
# 앞말의 받침에 따라 바뀌는 조사: (받침 없을 때, 받침 있을 때)
JOSA = [("가", "이"), ("를", "을"), ("는", "은"), ("와", "과"), ("로", "으로"), ("라고", "이라고")]
ITEM = re.compile(r"^    \.([a-z0-9-]+) ?= ?(.*)$")


def jong(ch):
    return (ord(ch) - 0xAC00) % 28 if "가" <= ch <= "힣" else 0


def term(text):
    for old, new in TERMS:
        for a, b in JOSA:
            j = jong(new[-1])
            has = j != 0 and not (a == "로" and j == 8)
            for form in (a, b):
                text = re.sub(old + form + r"(?![가-힣])", new + (b if has else a), text)
        text = text.replace(old, new)
    return text


def items(path):
    group, out = "", {}
    for line in path.read_text(encoding="utf-8").splitlines():
        head = re.match(r"^([a-z0-9-]+) =", line)
        if head:
            group = head[1]
        m = ITEM.match(line)
        if m:
            out[group, m[1]] = m[2]
    return out


def main():
    terms = {}
    for line in (ROOT / "starworks/ko_terms.tsv").read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            en, ko = line.split("\t")
            terms[en] = ko
    english = items(EN)
    group, out, exact, inside = "", [], 0, 0
    for line in KO.read_text(encoding="utf-8").splitlines():
        head = re.match(r"^([a-z0-9-]+) =", line)
        if head:
            group = head[1]
        m = ITEM.match(line)
        if m:
            ko = terms.get(english.get((group, m[1]), "").strip())
            if ko:
                new = ko
                exact += new != m[2]
            else:
                new = term(m[2])
                inside += new != m[2]
            if new != m[2]:
                line = f"    .{m[1]} = {new}"
        elif not head:
            line = term(line)
        out.append(line)
    KO.write_text("\n".join(out) + "\n", encoding="utf-8")
    SUM.write_text(term(SUM.read_text(encoding="utf-8")), encoding="utf-8")
    print(f"한국어: 단어 {exact}곳, 문장 속 용어 {inside}곳을 고침")
    if exact < 50:
        sys.exit("고친 단어가 너무 적습니다. 원본의 번역 파일 형식이 바뀌었는지 확인하세요.")


main()
