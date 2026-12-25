# 스타캐드 크래프트 2D CAD (스타웍스)

크롬에서 설치 없이 DWG·DXF 도면을 열고, 명령어로 그리고, 저장하는 2D CAD입니다.
[홈페이지](https://starworks-korea.github.io/) **툴 › 2D CAD** 에서 엽니다. 직접 주소: https://starworks-korea.github.io/starworks-2dcad/

- 원본: [HakanSeven12/OpenCADStudio](https://github.com/HakanSeven12/OpenCADStudio) ([원본 README](docs/README-upstream.md)). 지금 따라간 버전은 [starworks/UPSTREAM](starworks/UPSTREAM)에 있습니다.
- 라이선스: [GPL-3.0](LICENSE). 우리가 고친 소스도 이 저장소에서 같은 라이선스로 공개합니다. 2026-12-25부터 수정한 판이며, 고친 곳은 아래와 커밋 기록에 있습니다.
- 도면은 브라우저 안에서만 처리합니다. 외부 서버로 나가는 접속은 보안 정책(CSP)으로 막았습니다.
- Autodesk, AutoCAD와 관계없는 프로그램입니다.

## 원본에서 고친 곳

1. 웹판 한글 입력 (`web/sw-ime.js`)
2. 한국어 용어 다듬기. 원본 번역 파일은 그대로 두고 빌드할 때 바꿈 (`starworks/ko_terms.tsv`, `starworks/apply_ko.py`)
3. 2D 작업에 필요 없는 모델·메쉬·표면·토목 탭을 처음에 숨김. 리본 메뉴의 탭 표시에서 다시 켤 수 있음 (`crates/ocs_ui/src/ui/ribbon/layout.rs`)
4. 시작 화면에서 기부·후원·토론·동영상 칸을 빼고 이름을 바꿈 (`src/app/view/mod.rs`, `src/app/startup.rs`, `crates/ocs_prefs/src/settings.rs`)
5. 방문 통계와 외부 접속 제거 (`web-app.html`, `web/videos.json`, `web/discussions.json`)

소스 안의 수정은 `starworks` 주석으로 찾을 수 있습니다.

## 자동 업데이트

`upstream` 가지는 원본 그대로(.github 제외), `main` 가지는 원본 + 우리 수정입니다.
[publish.yml](.github/workflows/publish.yml)이 매주 월요일 15:30(한국)에 다음을 실행합니다.

1. `starworks/update.sh` 원본 새 배포판을 `upstream`에 넣고 `main`에 병합
2. `starworks/build.sh` 빌드
3. `starworks/check.mjs` 작도, DWG 저장 후 다른 프로그램으로 다시 읽기, 한글 입력, 외부 접속 검사
4. 모두 통과하면 push와 게시. 하나라도 실패하면 게시하지 않고 이슈를 남김

`main`에 우리 수정을 올려도 빌드·시험·게시가 돕니다.
