# PaperLens 설치와 업데이트

최신 Chrome과 개인 API 키 또는 Vertex AI 서비스 계정 JSON을 준비하세요. 일반 사용에는 Node, npm, Python 또는 Claude CLI가 필요하지 않습니다.

## Windows 도우미로 처음 설치하기

1. [최신 Release](https://github.com/gmbcofficial2024/paperlens/releases/latest)에서 `Install-Update-PaperLens.cmd`와 `install-update-paperlens.ps1`을 **같은 폴더**에 다운로드합니다.
2. `.cmd`를 실행하고 `N`을 선택합니다. Windows에 포함된 PowerShell로 최신 공개 Release를 다운로드하며 GitHub 로그인이 필요하지 않습니다.
3. 새 설치의 기본 경로는 Windows의 실제 **문서 폴더 아래 `PaperLens\extension`**입니다. 보통 `%USERPROFILE%\Documents\PaperLens\extension`이며, 문서 폴더가 OneDrive 등 다른 로컬 위치에 있으면 그 위치를 사용합니다. 완료 안내에서 실제 경로를 확인합니다.
4. `chrome://extensions`를 열고 **개발자 모드**를 켭니다. **압축해제된 확장 프로그램을 로드합니다**에서 안내된 `extension` 폴더를 선택합니다.
5. Chrome의 확장 프로그램 메뉴에서 PaperLens를 고정하고 팝업의 **Settings**를 엽니다.

Chrome의 로컬 등록은 처음 한 번 직접 해야 합니다. 도우미는 Chrome 설정이나 브라우저 프로필을 수정하지 않습니다. Windows에서 다운로드한 파일의 보안 경고가 표시되면 출처가 이 공개 저장소의 Release인지 확인하세요. 기관 정책이 스크립트 실행이나 개발자 모드를 막는 경우에는 해당 관리자에게 문의하세요.

직접 지정한 `-InstallDirectory` 경로가 있으면 그 경로를 사용합니다. 기존 설치는 문서 폴더로 이동하지 않고 Chrome에 등록된 기존 폴더를 업데이트합니다. 네트워크 공유나 링크로 연결된 문서 폴더는 도우미가 지원하지 않으므로 별도의 로컬 전용 폴더를 지정하세요.

## ZIP으로 직접 설치하기

도우미를 사용하지 않거나 macOS/Linux를 사용하는 경우:

1. Release의 `paperlens-<version>.zip`을 다운로드합니다. GitHub가 자동 생성한 `Source code` ZIP은 설치용이 아닙니다.
2. ZIP 안의 `paperlens-<version>` 폴더에 들어 있는 파일을 **항상 유지할 전용 폴더**에 풀어 둡니다. 예: `PaperLens/extension`.
3. `chrome://extensions`에서 개발자 모드를 켜고 **압축해제된 확장 프로그램을 로드합니다**를 선택합니다.
4. `manifest.json`이 바로 들어 있는 폴더를 선택합니다. ZIP이나 그 상위 폴더를 선택하지 않습니다.

Chrome은 이 폴더의 파일을 계속 읽습니다. 설치 후 폴더를 삭제하거나 이동하지 마세요. [Chrome 공식 설치 안내](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked)

## API 키 저장하기

1. 사용할 제공자의 인증 정보를 준비합니다. Gemini API 키는 [Google AI Studio](https://aistudio.google.com/apikey)에서 발급받을 수 있습니다.
2. **Settings → API Providers**에서 Google Gemini, OpenAI, Anthropic은 해당 행에 키를 입력하세요. Vertex AI는 아래 [서비스 계정 JSON 등록 방법](#vertex-ai-서비스-계정-json)을 따르세요. 사용자 지정 서버는 **Custom API (OpenAI-compatible)**에 HTTPS 주소와 필요한 키를 입력합니다.
3. **Providers & Models**에서 **Translation**, **Paragraph Explanations**, **Paper & Article Summary**의 제공자와 모델을 각각 고릅니다. 같은 제공자를 선택한 기능은 저장된 키를 함께 사용합니다.
4. 화면 상단의 **Save Settings**를 누릅니다. **Saved**는 이 브라우저에 키를 저장했다는 뜻입니다. 아직 저장하지 않은 변경 사항은 기사에 적용되지 않습니다.
5. 필요하면 **Test saved API connection**을 누릅니다. 저장된 번역 제공자로 짧은 요청을 보내며 요금이 발생할 수 있습니다. 해설과 요약은 해당 기능에서 확인하세요.

이전 버전에서 별도 요약 키를 저장했다면 **API Providers → Existing summary keys**에 표시됩니다. Vertex 서비스 계정이 등록된 경우를 제외하면 해당 키는 요약에 계속 우선 적용됩니다. 공통 키로 바꾸려면 같은 제공자 행에 키가 있는지 확인하고 요약 전용 키만 지운 뒤 저장하세요. 기본 키와 같은 값이었던 중복 키는 다음 저장 시 하나로 합쳐집니다.

각 사용자는 자신의 키를 사용합니다. 키와 설정은 해당 Chrome 프로필과 확장 설치에 저장되며 PaperLens가 프로필 간 동기화하지 않습니다. 모델 사용 가능 여부, 요금, 할당량과 제공자의 보관 정책을 확인하세요. [개인정보 안내](PRIVACY.md)

Gemini를 선택한 번역·문단 해설·API 요약·연결 테스트는 `gemini-flash-latest`를 사용합니다. Gemini 모델 선택만 고정되며, Google은 이 `latest` 별칭이 가리키는 실제 버전을 갱신할 수 있습니다. [Google 모델 별칭 안내](https://ai.google.dev/gemini-api/docs/models#latest)

업데이트 후 기존 Gemini Pro·Lite 선택은 Flash Latest로 전환됩니다. 다른 제공자는 알려진 이전 모델을 같은 용도의 현재 모델로 전환하며 제공자 선택과 API 키를 유지합니다. 사용자 지정 서버 설정과 직접 지정한 Claude CLI 모델은 유지합니다. [현재 모델·전환 안내](https://github.com/gmbcofficial2024/paperlens/blob/main/docs/MODELS.md)를 확인하세요. `1.1.2`에서 설정을 저장하여 Gemini로 전환되었다면 사용할 제공자를 다시 선택하세요.

요약 모델에서 번역 모델을 재사용하도록 선택하면 해당 제공자에 저장된 번역 모델을 사용합니다. 저장된 모델이 없으면 제공자의 기본 모델을 사용합니다. 다른 제공자의 키로 자동 전환하지 않습니다. 사용자 지정 HTTPS 서버는 번역과 문단 해설에서 지원하며 저장 시 해당 서버의 권한을 요청합니다. Claude CLI 요약에는 [별도 native host 설치](https://github.com/gmbcofficial2024/paperlens/blob/main/docs/NATIVE_INSTALL.md)가 필요합니다.

**2.2.0부터 Codex CLI 요약을 지원하지 않습니다.** 기존에 Codex를 선택했다면 요약 제공자가 비어 있고 자동 요약이 꺼집니다. **Settings → Providers & Models → Paper & Article Summary**에서 사용할 제공자를 선택하고 **Save Settings**를 누르세요. 자동 요약을 원하면 **Generate summary before translation**을 다시 켜세요. OpenAI API 요약은 계속 사용할 수 있습니다.

## Vertex AI 서비스 계정 JSON

1. Vertex AI를 사용할 Google Cloud 프로젝트와 서비스 계정을 확인합니다. 이 기능은 JSON의 `project_id`와 [global 엔드포인트](https://cloud.google.com/vertex-ai/generative-ai/docs/learn/locations)를 사용합니다. 해당 프로젝트에서 Vertex AI API를 활성화하고 계정에 [모델 요청 권한](https://cloud.google.com/vertex-ai/generative-ai/docs/access-control)을 부여해야 합니다.
2. **API Providers → Google Vertex AI → Choose JSON**에서 Google Cloud가 발급한 [서비스 계정 키 파일](https://cloud.google.com/iam/docs/keys-create-delete)을 선택합니다. 형식은 `service_account`입니다. 프로젝트 ID와 **Ready** 표시를 확인합니다.
3. **Providers & Models**의 원하는 행에서 **Google Vertex AI**와 모델을 선택합니다. 세 기능 모두 서비스 계정을 공유하며 모델은 따로 선택할 수 있습니다.
4. **Save Settings**를 누릅니다. Chrome이 요청하면 Google 인증 서버 `oauth2.googleapis.com`에 대한 접근을 허용합니다. **Saved**는 로컬 저장 완료를 의미합니다. 번역 제공자가 Vertex인 경우 **Test saved API connection**으로 실제 요청을 확인할 수 있습니다. 요금이 발생할 수 있습니다.
5. 계정을 바꿀 때는 **Replace JSON**, 지울 때는 **Remove**를 누른 뒤 저장합니다. 기존 Vertex API 키와 요약 전용 키는 JSON을 등록한 동안 사용하지 않습니다. 인증 오류가 나도 자동으로 예전 키를 쓰지 않습니다. JSON을 제거하고 저장하면 남아 있는 기존 키가 다시 적용됩니다.

개인 키가 들어 있는 파일은 GitHub, 채팅, 공용 폴더에 올리지 마세요. [Google의 서비스 계정 키 관리 지침](https://cloud.google.com/iam/docs/best-practices-for-managing-service-account-keys)은 클라이언트 앱에 사용자 인증을 권장합니다. 조직에서 허용하는 경우에만 신뢰하는 개인 기기에서 권한을 최소화한 계정을 사용하세요. 파일을 가져온 브라우저 프로필은 서비스 계정으로 요청에 서명할 수 있습니다. 확장에서 삭제해도 Google Cloud의 키는 유효하므로 폐기할 때는 Cloud에서도 삭제하세요.

## 문단 해설

1. **Settings → Providers & Models → Paragraph Explanations**에서 제공자와 모델을 고릅니다. 기존 사용자는 처음에 저장된 번역 제공자로 시작합니다. 해설 모델은 해당 제공자의 기본값에서 별도로 선택할 수 있습니다. 배포판에서 Gemini API는 Flash Latest로 고정됩니다.
2. 해설에 쓸 제공자의 인증 정보를 **API Providers**에 등록했는지 확인합니다. 사용자 지정 서버라면 같은 서버 주소와 키를 사용하고 해설용 모델 ID를 별도로 입력합니다.
3. **Save Settings**를 누릅니다. 논문 또는 기사에서 `Alt+T`로 번역한 다음 원하는 문단 끝의 **문단 해설**을 누릅니다. 예를 들어 측정값이 42% 감소했다면 기준값을 100으로 놓고 결과가 왜 58이 되는지 설명합니다.
4. **생성 중단**으로 취소하거나 실패한 요청을 **다시 시도**할 수 있습니다. 완료된 해설은 같은 페이지에서 접고 펼칠 수 있습니다. 해당 원문이나 앞 문단, 해설 설정이 바뀌면 관련 해설이 초기화됩니다.

해설은 직접 요청할 때만 생성하며 새 요청에는 API 요금이 발생할 수 있습니다. 취소 전에 보낸 요청도 과금될 수 있습니다. 해설 모델에는 선택한 문단의 원문, 같은 절에서 바로 앞에 있는 번역 대상 문단의 마지막 600자 이내, **Additional Translation Instructions**와 **Terminology Glossary**가 전달됩니다. 번역에서 제외된 인라인 표현은 가린 상태로 보냅니다. 해설은 현재 페이지에서만 유지되며 번역 캐시와 전체 문서 요약에는 포함되지 않습니다.

## 번역할 때 전문용어를 영어로 유지하기

**Settings → Translation Behavior**에서 원하는 범위에 맞춰 설정하세요.

- 분야 전반에 적용할 때는 **Additional Translation Instructions**에 `Keep technical terms in English and translate the surrounding prose into natural Korean.`처럼 입력합니다. 추가 지시는 기본 번역 지침과 함께 전송됩니다.
- 특정 용어만 영어로 남기려면 **Terminology Glossary**에 `leakage current`처럼 영어 표현을 한 줄에 하나씩 적습니다. 한국어 번역을 지정하려면 `threshold voltage => 문턱 전압`처럼 입력합니다.

**Save Settings**를 누른 뒤 기사 탭을 새로고침하고 번역을 시작하세요. 요약 지시는 **Summary Behavior → Summary Prompt**에서 별도로 설정합니다.

## 사용하기

- 영어 기사나 논문 페이지에서 `Alt+T`를 누르면 원문 옆에 번역을 표시합니다. 다시 누르면 숨기고 이후 자동 번역을 일시 정지합니다.
- 진행 중인 번역을 취소하려면 **번역 중단**을 누르세요. 완료한 번역은 남고 새 문단이 로드돼도 자동으로 재개되지 않습니다. **번역 재개** 또는 `Alt+T`로 이어서 번역합니다.
- **이전 문장**·**다음 문장** 버튼이나 문장 클릭으로 연결된 원문과 번역을 대조합니다. `Esc`로 문장 고정을 풉니다.
- `Alt+S`를 누르면 현재 수집한 문서로 요약을 한 번 요청합니다. 번역 전에 자동 요약하는 설정은 기본적으로 꺼져 있습니다.
- 활성 번역 중 새 본문이 로드되면 추가 API 요청이 발생할 수 있습니다. 요약의 원문이 바뀌면 갱신 버튼으로 새 요약을 요청할 수 있습니다.
- 요약에서 문서 종류를 수정하고, 원문 범위를 확인하고, 요약을 복사하거나 접을 수 있습니다.
- 사이트 공통 header/footer와 메뉴는 제외하며, 글에 속한 도입문·결론·과학적 각주·캡션은 번역과 요약에 포함합니다. 데이터 표에서는 캡션만 바로 번역하고 표의 셀 내용은 요약에 사용합니다. 참고문헌과 저자·연구비 정보는 기본적으로 제외합니다.
- 편집 영역은 번역·요약에서 제외합니다. `translate="no"`는 인라인 번역에만 적용되므로 해당 부분도 요약 요청에 포함될 수 있습니다.
- 2.0부터는 1.x 번역 캐시를 재사용하지 않습니다. 여러 문단을 번역할 때 응답에서 문단 ID가 없거나 중복되면 해당 문단을 개별 재요청하므로 추가 비용이 들 수 있습니다.
- Nature magazine 기사의 header는 짧은 소개문까지 번역·요약 본문에서 제외하고, 제목은 문서 식별에 사용합니다.
- 설정을 저장한 후에는 기사 탭을 새로고침합니다. 탐색이나 새로고침은 현재 읽기 세션을 종료합니다.

단축키가 다른 확장과 충돌하면 `chrome://extensions/shortcuts`에서 변경하거나 팝업 버튼을 사용하세요. Chrome 내부 페이지와 외부 PDF는 지원하지 않습니다. 원문 범위 안내는 로드된 텍스트의 수집 상태이며, 출판사의 전체 논문이 공개되어 있다는 보증이 아닙니다.

## 기존 설치 업데이트하기

**같은 설치 폴더와 Chrome 프로필을 유지하고 확장을 제거하지 마세요.** 설치 경로가 바뀌면 Chrome이 별도 확장으로 취급하여 기존 설정과 API 키를 다시 입력해야 할 수 있습니다.

Windows 도우미에서는 `U`를 선택하고 **현재 Chrome에 등록된 기존 배포 폴더**를 지정합니다. 도우미는 전용 배포 폴더만 갱신하고 소스 저장소나 개인 파일이 섞인 폴더는 거부합니다. 기존 버전 파일은 같은 위치로 갱신하며 옆에 백업 폴더를 보관합니다.

이미 소스 저장소 루트나 `dist/`를 개발용으로 로드한 경우에는 개발 빌드로 계속 갱신하거나 새 전용 배포 설치를 만드세요. 새 설치에는 API 키와 설정을 다시 입력해야 합니다. 기존 개발용 설치를 새 폴더로 자동 이전하지 않습니다.

직접 ZIP을 업데이트할 때는 새 ZIP 내부 파일로 **기존 설치 폴더의 내용**을 교체합니다. 새 버전 폴더를 별도 확장으로 등록하지 마세요.

파일 갱신 후 `chrome://extensions`에서 PaperLens의 **다시 로드**를 누르고 열려 있는 기사 탭을 새로고침합니다. [Chrome 공식 다시 로드 안내](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#reload-the-extension)

문제가 있으면 확장을 사용하지 않는 동안 설치 폴더의 내용을 도우미가 남긴 백업 파일로 복원한 후 다시 로드하세요. 백업 폴더 자체를 새 확장으로 로드하면 별도 설치로 취급될 수 있습니다. 확인이 끝난 오래된 백업은 직접 지울 수 있습니다.

## 삭제와 데이터 정리

**Clear Cache**는 로컬 번역 캐시를 지웁니다. 인증 정보를 지우려면 **API Providers**에서 Vertex JSON을 **Remove**로 제거하고 해당 제공자의 기본 키, 이전 키와 **Existing summary keys**의 요약 전용 키를 비운 뒤 **Save Settings**를 누릅니다. 확장을 제거하면 전체 브라우저 로컬 설정이 제거됩니다. 설치·백업 파일은 별도로 삭제할 수 있습니다. 외부 제공자가 이미 받은 요청이나 로그는 로컬 삭제로 지워지지 않습니다.
