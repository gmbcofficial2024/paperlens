## PaperLens 2.2.0

- **문단 해설**을 누르면 해당 문단의 맥락과 용어를 번역 옆에서 확인할 수 있습니다. 번역·해설·요약에 각각 다른 제공자와 모델을 지정할 수 있습니다.
- **API Providers**에서 제공자별 인증 정보를 한 번만 등록합니다. 기존 요약 전용 키가 있으면 그대로 유지합니다.
- **Vertex AI**에서 서비스 계정 JSON을 선택하면 해당 프로젝트의 global 엔드포인트를 사용합니다. 개인 키가 포함된 파일은 다른 사람에게 공유하지 마세요.
- **Gemini Helium**을 Vertex AI에 추가하고 **GPT-6.3 Astra**와 **GPT-6.1 Terra**를 OpenAI에 추가했습니다. [모델 목록](https://github.com/gmbcofficial2024/paperlens/blob/v2.2.0/docs/MODELS.md)

**Codex CLI 요약을 제거했습니다.** 기존에 Codex를 선택했다면 요약 제공자가 비어 있고 자동 요약이 꺼집니다. **Settings → Providers & Models → Paper & Article Summary**에서 사용할 제공자를 선택하고 저장하세요. 자동 요약을 원하면 다시 켜 주세요. Gemini, Vertex AI, OpenAI, Anthropic API와 별도 설치한 Claude CLI를 사용할 수 있습니다.

## 다운로드와 설치

- 처음 사용하는 Windows 사용자는 아래 Assets에서 `Install-Update-PaperLens.cmd`와 `install-update-paperlens.ps1`을 같은 폴더에 다운로드한 후 `.cmd`를 실행하세요.
- 처음 설치는 `N`, 기존 배포 폴더 업데이트는 `U`를 선택합니다. 도우미는 최신 공개 Release를 내려받고 체크섬을 검사하며 기존 파일을 백업합니다.
- 신규 설치 기본 위치는 Windows가 지정한 문서(Documents) 폴더 안의 `PaperLens\extension`입니다. AI agent에 작업 폴더를 지정하지 않아도 이 위치를 사용합니다. 업데이트는 Chrome에 이미 등록된 폴더를 그대로 사용하세요.
- 처음에는 Chrome 개발자 모드에서 설치 폴더를 직접 등록해야 합니다. 업데이트 후에는 PaperLens를 다시 로드하고 기사 탭을 새로고침하세요.
- 직접 설치하거나 macOS/Linux를 사용하는 경우 `paperlens-2.2.0.zip`을 사용하세요. `Source code` 압축 파일은 개발용 소스입니다.
- 개인 API 키 또는 Vertex AI 서비스 계정 JSON을 등록하세요. Gemini API의 번역·문단 해설·요약·연결 테스트는 `gemini-flash-latest`로 고정됩니다. 각 요청에는 선택한 제공자의 API 요금이 발생할 수 있습니다.

**업데이트 전 확인 사항**

기존 폴더를 그대로 업데이트하면 지원 중인 제공자 선택과 키가 유지됩니다. 문단 해설을 요청하면 해당 문단과 같은 절의 직전 번역 대상 문단 끝부분(최대 600자), 용어집과 추가 번역 지시가 해설 제공자에게 전송됩니다. [개인정보 안내](https://github.com/gmbcofficial2024/paperlens/blob/v2.2.0/docs/PRIVACY.md)

[설치·업데이트 안내](https://github.com/gmbcofficial2024/paperlens/blob/main/docs/INSTALL.md) · [사용법](https://github.com/gmbcofficial2024/paperlens#readme) · [변경 사항](https://github.com/gmbcofficial2024/paperlens/blob/main/CHANGELOG.md)

Chrome Web Store 등록 없이 개발자 모드로 사용하는 배포입니다. 파일 갱신 후에도 Chrome에서 다시 로드해야 합니다. 원문 범위는 현재 로드된 HTML을 기준으로 하며, 접근할 수 없는 논문 본문까지 수집한다는 보증은 아닙니다.
