## 다운로드와 설치

- 처음 사용하는 Windows 사용자는 아래 Assets에서 `Install-Update-PaperLens.cmd`와 `install-update-paperlens.ps1`을 같은 폴더에 다운로드한 후 `.cmd`를 실행하세요.
- 처음 설치는 `N`, 기존 배포 폴더 업데이트는 `U`를 선택합니다. 도우미는 최신 공개 Release를 내려받고 체크섬을 검사하며 기존 파일을 백업합니다.
- 신규 설치 기본 위치는 Windows가 지정한 문서(Documents) 폴더 안의 `PaperLens\extension`입니다. AI agent에 작업 폴더를 지정하지 않아도 이 위치를 사용합니다. 업데이트는 Chrome에 이미 등록된 폴더를 그대로 사용하세요.
- 처음에는 Chrome 개발자 모드에서 설치 폴더를 직접 등록해야 합니다. 업데이트 후에는 PaperLens를 다시 로드하고 기사 탭을 새로고침하세요.
- 직접 설치하거나 macOS/Linux를 사용하는 경우 `paperlens-<version>.zip`을 사용하세요. `Source code` 압축 파일은 개발용 소스입니다.
- 자신의 API 키를 입력해야 합니다. Gemini를 선택한 번역·요약·연결 테스트 모델만 `gemini-flash-latest`로 고정되며, 요청에는 선택한 제공자의 API 요금이 발생할 수 있습니다.

## PaperLens 2.0.0에서 달라진 점

- Nature의 짧은 대사와 소제목 없는 본문을 복구했습니다. 본문 뒤의 참고문헌이나 주제 목록이 앞 문단을 지우던 문제를 해결했습니다. 본문을 수집하지 못하고 주변 글만 남은 경우에는 요청을 멈추고 안내합니다.
- 문단 번호로 번역 순서를 맞추고 문장 대응 정보가 빠져도 번역문 전체를 유지합니다. **번역 중단** 후에는 페이지가 바뀌어도 자동으로 이어서 번역하지 않습니다.
- 요약 카드 상단에 수집한 문단 수와 부분 수집 여부가 표시됩니다. 읽기 도구에서 키보드로 이전·다음 문장을 대조할 수 있습니다.
- 편집 중인 글과 텍스트 입력란은 번역과 요약에서 제외합니다. HTML의 `translate="no"`는 인라인 번역에 적용하며 요약에는 해당 원문이 들어갈 수 있습니다.
- 긴 글에서 불필요한 재검사를 줄이고 저장 한도에 가까워지면 오래된 번역 캐시부터 정리합니다.

**업데이트 전 확인 사항**

기존 폴더를 그대로 업데이트하면 제공자 선택과 키가 유지됩니다. 1.x 번역 캐시는 재사용하지 않습니다. 사용자 지정 번역 서버는 여러 문단을 반환할 때 각 항목에 입력과 같은 `id`를 넣어 주세요. 문단 ID가 없거나 중복되면 확인이 필요한 문단을 개별 재요청하여 추가 요금이 발생할 수 있습니다. [응답 형식](https://github.com/gmbcofficial2024/paperlens/blob/v2.0.0/src/shared/prompts.ts)

[설치·업데이트 안내](https://github.com/gmbcofficial2024/paperlens/blob/main/docs/INSTALL.md) · [사용법](https://github.com/gmbcofficial2024/paperlens#readme) · [변경 사항](https://github.com/gmbcofficial2024/paperlens/blob/main/CHANGELOG.md)

Chrome Web Store 등록 없이 개발자 모드로 사용하는 배포입니다. 파일 갱신 후에도 Chrome에서 다시 로드해야 합니다. 원문 범위는 현재 로드된 HTML을 기준으로 하며, 접근할 수 없는 논문 본문까지 수집한다는 보증은 아닙니다.
