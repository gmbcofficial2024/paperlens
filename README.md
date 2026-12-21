# PaperLens

영어 논문과 웹 기사에 한국어 번역과 문단별 해설을 붙이고, 본문 위에 요약을 표시하는 Chrome 확장 프로그램입니다. 각 사용자는 자신의 API 키나 Vertex AI 서비스 계정 JSON을 사용합니다.

PaperLens adds Korean translations, on-demand paragraph explanations and structured summaries to scientific papers and web articles.

## Install PaperLens / AI agent entry point

**AI 에이전트는 [설치 실행 지침](docs/AI_INSTALL.md)을 먼저 읽고 사용자 PC의 설치·업데이트 절차를 진행하세요.** 환경 선택, 검증된 실행 명령, Chrome 적용, API 키 설정과 완료 기준이 한 문서에 들어 있습니다. 별도의 복사할 요청문은 필요하지 않습니다.

For an installation or update task, read [AI_INSTALL.md](https://github.com/gmbcofficial2024/paperlens/blob/main/docs/AI_INSTALL.md) and carry out the supported steps. Use the compiled stable Release; source development is a separate workflow. The default user installation needs no Git, Node, Python or native CLI.

| 진입 문서 | 역할 |
|---|---|
| [AI_INSTALL.md](docs/AI_INSTALL.md) | 에이전트의 설치·업데이트 실행 절차와 명령 |
| [AGENTS.md](AGENTS.md) | 설치와 개발 작업의 분기, 저장소 작업 규칙 |
| [INSTALL.md](docs/INSTALL.md) | 사용자가 직접 설치하는 방법 |

For tools that fetch plain text: [raw installation runbook](https://raw.githubusercontent.com/gmbcofficial2024/paperlens/main/docs/AI_INSTALL.md). Continue with that document when the GitHub page only returns navigation or a truncated preview.

## 다운로드와 설치

**[최신 Release 다운로드](https://github.com/gmbcofficial2024/paperlens/releases/latest)**

Chrome Web Store 등록 없이 사용할 수 있는 공개 배포입니다. GitHub의 `Source code (zip)` 대신 Release의 `paperlens-<version>.zip`을 사용하세요. 이 ZIP에는 빌드가 끝난 확장 프로그램이 들어 있습니다.

### Windows 설치·업데이트 도우미

1. 같은 Release에서 `Install-Update-PaperLens.cmd`와 `install-update-paperlens.ps1`을 한 폴더에 다운로드합니다.
2. `.cmd` 파일을 실행합니다. 처음 설치하면 `N`으로 Windows의 실제 문서 폴더 아래 `PaperLens\extension`에 설치합니다. 기존 배포 폴더를 업데이트하면 `U`로 현재 등록된 폴더를 선택합니다.
3. 처음 설치 시 안내된 폴더를 `chrome://extensions`의 **개발자 모드 → 압축해제된 확장 프로그램을 로드합니다**에서 선택합니다.
4. 업데이트 후에는 같은 페이지에서 PaperLens의 **다시 로드**를 누르고, 열려 있는 기사 탭을 새로고침합니다.

도우미는 공개 Release의 ZIP과 SHA-256 체크섬을 내려받고 기존 파일을 백업합니다. Git, Node, Python 또는 GitHub 로그인이 필요하지 않습니다. 기존 개발용 소스 폴더는 도우미의 업데이트 대상으로 사용할 수 없습니다. 자세한 이전·설치 방법은 [설치 안내](docs/INSTALL.md)를 참고하세요.

### ZIP 직접 설치

Windows, macOS, Linux에서는 ZIP을 고정된 폴더에 풀어 Chrome 개발자 모드에서 직접 로드할 수도 있습니다. Chrome은 설치 폴더의 파일을 계속 읽으므로 폴더를 보관해야 합니다. 새 버전은 **기존 폴더의 내용을 교체**하고 확장을 다시 로드하세요.

GitHub 배포는 Chrome의 스토어 자동 업데이트를 제공하지 않습니다. 확장을 제거하거나 매번 새 버전 폴더를 등록하면 설정과 API 키가 별도의 설치에 남을 수 있습니다.

## 처음 사용하기

1. 사용할 제공자의 인증 정보를 준비합니다. Gemini API 키는 [Google AI Studio](https://aistudio.google.com/apikey)에서 발급할 수 있습니다.
2. **Settings → API Providers**에서 Gemini, OpenAI, Anthropic은 API 키를 입력합니다. **Google Vertex AI → Choose JSON**에서는 본인의 [서비스 계정 JSON 파일](docs/INSTALL.md#vertex-ai-서비스-계정-json)을 선택합니다.
3. **Providers & Models**에서 번역, 문단 해설, 요약에 사용할 제공자와 모델을 각각 고릅니다.
4. **Save Settings**를 누릅니다. Vertex AI는 Google 인증 서버 접근 권한을 요청할 수 있습니다. 제공자 옆에 **Saved**가 표시되면 영어 기사나 논문을 엽니다.

| 기능 | 사용 방법 |
|---|---|
| 원문 옆 번역 표시·숨기기 | `Alt+T` 또는 팝업의 번역 버튼 |
| 진행 중인 번역 중단·재개 | 읽기 도구의 **번역 중단**을 누르면 완료한 문단은 남습니다. **번역 재개** 또는 `Alt+T`로 이어서 번역합니다. |
| 원문과 번역 문장 대조 | 연결된 문장을 클릭하거나 읽기 도구의 **이전 문장**·**다음 문장**에 `Tab`으로 이동해 `Enter`를 누릅니다. `Esc`로 고정을 풉니다. |
| 문단별 해설 | 번역문 끝의 **문단 해설**을 누르면 문장 사이의 논리, 용어, 수치의 의미와 해석할 때 주의할 점을 한국어로 풀어 줍니다. |
| 현재 문서 요약 | `Alt+S` 또는 팝업의 요약 버튼 |
| 설정 변경 후 적용 | 저장 후 기사 탭 새로고침 |

**Settings → Providers & Models → Paragraph Explanations**에서 해설용 제공자와 모델을 번역·요약과 별도로 선택합니다. **문단 해설**을 처음 누르면 해당 원문과 같은 절의 직전 번역 대상 문단 끝부분(최대 600자), 용어집과 추가 번역 지시를 해설 제공자에게 보냅니다. 사용한 모델은 해설 아래에 표시됩니다. 같은 화면에서 완료된 해설을 접고 다시 펼칠 때는 추가 요청이 없습니다. [해설 설정과 사용법](docs/INSTALL.md#문단-해설)

**Test saved API connection**은 저장된 번역 설정으로 짧은 요청을 보냅니다. 배포판은 **Gemini의 번역·해설·요약 모델만** `gemini-flash-latest`로 고정합니다. Vertex AI, OpenAI, Anthropic API도 세 기능에서 각각 선택할 수 있습니다. 같은 제공자를 고르면 인증 정보를 공유합니다. Vertex AI에 JSON을 등록하면 번역·해설·요약 모두 해당 서비스 계정을 사용합니다. 다른 API에서 예전 요약 전용 키를 따로 쓰던 경우 **API Providers → Existing summary keys**에서 해당 키를 지우고 저장하면 기본 키로 전환됩니다. 사용자 지정 서버는 번역과 문단 해설에서 지원합니다. 알려진 이전 모델 선택은 같은 용도의 현재 모델로 전환하며 제공자와 API 키는 유지합니다. [현재 모델과 전환 안내](docs/MODELS.md)를 확인하세요. 번역·해설·요약·연결 테스트에는 선택한 제공자의 API 요금이 발생할 수 있습니다. 번역 시작 전 자동 요약은 기본적으로 꺼져 있습니다. Claude CLI 요약은 별도 설치 후 사용할 수 있습니다.

**2.2.0 업데이트**에서 Codex CLI 요약을 제거했습니다. 기존에 Codex를 선택했다면 자동 요약이 꺼집니다. **Settings → Providers & Models → Paper & Article Summary**에서 요약 제공자를 선택하고 저장하세요. 자동 요약은 원하는 경우 다시 켤 수 있습니다.

기존 Gemini Pro·Lite 모델 선택은 업데이트 시 Gemini Flash Latest로 전환됩니다. 다른 제공자의 선택과 API 키는 유지됩니다. `1.1.2`에서 설정을 저장해 Gemini로 바뀌었다면 사용할 제공자를 다시 선택하세요. Gemini 모델 식별자는 고정되지만 Google이 `latest` 별칭이 가리키는 버전을 갱신할 수 있습니다. [Google 모델 별칭 안내](https://ai.google.dev/gemini-api/docs/models#latest)

인증 정보는 해당 브라우저 프로필에만 보관합니다. 서비스 계정 JSON은 개인 키를 포함하므로 연구실 배포 파일, GitHub, 채팅에 첨부하지 마세요. PaperLens 계정이나 공용 API 키는 없습니다. 사용 전 [개인정보 안내](docs/PRIVACY.md)를 확인하세요.

## 처리 범위

PaperLens는 **현재 로드된 HTML에서 접근 가능한 본문**을 처리합니다. 논문과 일반 기사에 맞는 요약 형식을 사용하고, 캡처한 원문의 범위와 부분 수집 상태를 표시합니다. 새 본문이 로드되면 활성 번역에 반영하고, 요약은 사용자가 갱신할 수 있습니다.

사이트 공통 header/footer와 메뉴는 제외하고, 글에 속한 도입문·결론·과학적 각주(Footnotes/Endnotes)·캡션은 번역과 요약에 포함합니다. 데이터 표는 캡션만 바로 번역하며, 셀 내용은 표 구조를 보존해 요약에 사용합니다. 참고문헌과 저자·연구비 정보는 기본적으로 제외합니다.

편집 가능한 영역과 텍스트 입력란은 번역·요약에서 제외합니다. 인라인 번역은 HTML의 `translate="no"`와 하위 요소의 `translate="yes"`를 따릅니다. 번역 금지 표시는 요약 수집 범위를 제한하지 않습니다. 요약 카드 상단에서 문단 수와 부분 수집 여부를 확인하고 **요약에 사용한 범위**를 펼치면 세부 내역을 볼 수 있습니다.

**2.0 업그레이드 안내**

이전 번역 캐시는 재사용하지 않습니다. 사용자 지정 번역 서버는 여러 문단에 응답할 때 각 항목에 입력과 같은 `id`(첫 문단은 `"PARA_1"`)를 반환해야 합니다. 누락되거나 중복된 ID는 해당 문단을 개별 재요청하므로 추가 요금이 발생할 수 있습니다. [응답 형식과 예시](src/shared/prompts.ts)

Nature magazine 기사의 header는 짧은 소개문까지 번역·요약 본문에서 제외합니다. 제목은 문서 식별에 사용하며, 과학적 본문과 주석은 계속 처리합니다.

출판사 전체의 모든 페이지에 대한 완전 수집을 보장하지 않습니다. 초록만 공개된 페이지, 유료·미로딩 본문 등은 범위 안내를 확인하세요. 외부 PDF, OCR, 이미지 분석, Q&A는 이 배포의 처리 범위에 포함되지 않습니다.

문제가 있는 공개 페이지는 [Issues](https://github.com/gmbcofficial2024/paperlens/issues)에 URL, PaperLens·Chrome 버전, 빠진 문단과 화면의 원문 범위 안내를 남겨 주세요. API 키와 비공개 자료는 첨부하지 마세요.

## 개발과 새 버전 배포

Node 22 이상을 사용합니다. 전체 개발 테스트는 Windows와 PowerShell 7 환경에서 실행합니다.

```powershell
npm ci
npm run typecheck
npm test
npm run build
npm run package:share
npx playwright install chromium --no-shell
npm run test:browser
```

`build`는 `dist/`와 기존 개발용 루트 JavaScript 번들을 생성하며 개발용 제공자·모델 선택을 유지합니다. 확장을 다시 로드하고 기사 탭을 새로고침해 변경을 확인하세요. `package:share`는 Gemini 모델만 Flash Latest로 고정한 배포 빌드를 사용해 `release/`에 설치 ZIP, 체크섬과 Windows 도우미를 생성합니다.

`main`에 push하거나 Pull Request를 열면 CI가 검증합니다. 버전 파일을 맞추고 `v<version>` 태그를 push하면 검증 후 GitHub Release가 생성됩니다. [배포 절차](docs/RELEASING.md)와 [기여 안내](CONTRIBUTING.md)를 참고하세요.

## Claude CLI 요약 사용하기

Claude CLI 요약에는 전체 소스, Node, 로그인한 Claude CLI와 별도의 native host 등록이 필요합니다. [Windows native 설치 안내](docs/NATIVE_INSTALL.md)를 참고하세요. 기존 API 요약은 그대로 사용할 수 있습니다.

## 라이선스

PaperLens 프로젝트 코드는 [MIT](LICENSE) 라이선스로 배포합니다. Mozilla Readability와 Zod는 각각의 라이선스와 고지를 유지합니다. [외부 라이브러리 고지](THIRD_PARTY_NOTICES.md)를 참고하세요.
