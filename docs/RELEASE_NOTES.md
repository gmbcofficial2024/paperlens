## PaperLens 2.1.0

이번 버전은 설치 안내와 버전 정보만 갱신했습니다. 2.0.0과 번역·요약 기능, 기본 프롬프트, 설정 저장 방식, 권한이 같습니다. **Additional Translation Instructions**에 저장한 지시는 그대로 사용하시면 됩니다.

[설치 안내](https://github.com/gmbcofficial2024/paperlens/blob/v2.1.0/docs/INSTALL.md)에 전문용어를 영어로 유지하는 방법을 추가했습니다. 분야 전반에 적용할 지시와 개별 용어의 표기 방식을 예시로 확인할 수 있습니다.

## 다운로드와 설치

- 처음 사용하는 Windows 사용자는 아래 Assets에서 `Install-Update-PaperLens.cmd`와 `install-update-paperlens.ps1`을 같은 폴더에 다운로드한 후 `.cmd`를 실행하세요.
- 처음 설치는 `N`, 기존 배포 폴더 업데이트는 `U`를 선택합니다. 도우미는 최신 공개 Release를 내려받고 체크섬을 검사하며 기존 파일을 백업합니다.
- 신규 설치 기본 위치는 Windows가 지정한 문서(Documents) 폴더 안의 `PaperLens\extension`입니다. AI agent에 작업 폴더를 지정하지 않아도 이 위치를 사용합니다. 업데이트는 Chrome에 이미 등록된 폴더를 그대로 사용하세요.
- 처음에는 Chrome 개발자 모드에서 설치 폴더를 직접 등록해야 합니다. 업데이트 후에는 PaperLens를 다시 로드하고 기사 탭을 새로고침하세요.
- 직접 설치하거나 macOS/Linux를 사용하는 경우 `paperlens-2.1.0.zip`을 사용하세요. `Source code` 압축 파일은 개발용 소스입니다.
- 자신의 API 키를 입력해야 합니다. Gemini를 선택한 번역·요약·연결 테스트 모델만 `gemini-flash-latest`로 고정되며, 요청에는 선택한 제공자의 API 요금이 발생할 수 있습니다.

**업데이트 전 확인 사항**

기존 폴더를 그대로 업데이트하면 제공자 선택과 키가 유지됩니다. 1.x 번역 캐시는 재사용하지 않습니다. 사용자 지정 번역 서버는 여러 문단을 반환할 때 각 항목에 입력과 같은 `id`를 넣어 주세요. 문단 ID가 없거나 중복되면 확인이 필요한 문단을 개별 재요청하여 추가 요금이 발생할 수 있습니다. [응답 형식](https://github.com/gmbcofficial2024/paperlens/blob/v2.1.0/src/shared/prompts.ts)

[설치·업데이트 안내](https://github.com/gmbcofficial2024/paperlens/blob/main/docs/INSTALL.md) · [사용법](https://github.com/gmbcofficial2024/paperlens#readme) · [변경 사항](https://github.com/gmbcofficial2024/paperlens/blob/main/CHANGELOG.md)

Chrome Web Store 등록 없이 개발자 모드로 사용하는 배포입니다. 파일 갱신 후에도 Chrome에서 다시 로드해야 합니다. 원문 범위는 현재 로드된 HTML을 기준으로 하며, 접근할 수 없는 논문 본문까지 수집한다는 보증은 아닙니다.
