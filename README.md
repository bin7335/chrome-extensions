# 교사용 크롬 확장 모음

확장마다 폴더가 따로 있고, 필요한 것만 골라 내려받을 수 있습니다.

| 확장 | 하는 일 | 다운로드 | 설명서 |
|---|---|---|---|
| 한글 맞춤법 도우미 (시제품 v0.1.0) | 드래그한 글의 띄어쓰기·오탈자·기호 중복을 검사하고 고침. 나이스 생기부 바이트 계산 | [hangul-spellcheck-v0.1.0.zip](https://github.com/bin7335/chrome-extensions/releases/download/hangul-spellcheck-v0.1.0/hangul-spellcheck-v0.1.0.zip) | [hangul-spellcheck/](hangul-spellcheck/README.md) |
| 칠판펜 v1.0.0 | 어떤 웹페이지 위에서도 켜는 전자칠판용 판서 도구 | [board-pen-v1.0.0.zip](https://github.com/bin7335/chrome-extensions/releases/download/board-pen-v1.0.0/board-pen-v1.0.0.zip) | [board-pen/](board-pen/README.md) |

> 클래스룸 for YouTube는 웹스토어 배포본과 연결된 별도 공개 저장소 [bin7335/youtube-classroom](https://github.com/bin7335/youtube-classroom)에 있습니다.

## 설치 (확장 하나당 2분)

1. 위 표에서 원하는 확장의 zip을 내려받아 압축을 풉니다.
2. 크롬 주소창에 `chrome://extensions`를 입력합니다. (웨일은 `whale://extensions`, 엣지는 `edge://extensions`)
3. 오른쪽 위 **개발자 모드**를 켭니다.
4. **압축해제된 확장 프로그램을 로드합니다**를 누르고 압축을 푼 폴더를 선택합니다.

업데이트할 때는 새 zip을 같은 폴더에 덮어쓴 뒤, 확장 카드의 새로고침(↻)을 누릅니다.

## 개발

- 배포용 zip 만들기: `powershell -File tools/pack.ps1` → `dist/`에 확장별 zip 생성 (테스트·도구·문서 제외)
- 새 버전 올리기: `manifest.json`의 version 올림 → zip 생성 → `gh release create <폴더명>-v<버전> dist/<폴더명>-v<버전>.zip`
- 표의 다운로드 링크와 버전도 함께 고칩니다.
