# ✂️ ClipCut Studio — AI 영상·GIF 누끼 & 워터마크 제거 웹스튜디오

[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-10b981?style=for-the-badge)](https://ko9ma7.github.io/video-matting-studio/)
[![Privacy](https://img.shields.io/badge/Server%20Upload-0%20Bytes%20(Local)-0ea5e9?style=for-the-badge)](#)
[![Zero Build](https://img.shields.io/badge/Zero--Build-Vanilla%20ES%20Modules-f59e0b?style=for-the-badge)](#)
[![License: MIT](https://img.shields.io/badge/License-MIT-64748b?style=for-the-badge)](LICENSE)

> **라이브 웹서비스 바로가기**: [https://ko9ma7.github.io/video-matting-studio/](https://ko9ma7.github.io/video-matting-studio/)  
> **제작 및 상세 해설**: [KO9MA LAB 네이버 블로그](https://blog.naver.com/ko9ma7)

**ClipCut Studio**는 동영상(`MP4`, `WebM`, `MOV`)과 움직이는 **`GIF`**를 외부 서버로 단 1바이트도 전송하지 않고, 내 브라우저 로컬 환경에서 바로 **구간 자르기(Trim) · 배경 제거(누끼) · 워터마크 제거**를 편집해 **WebM(VP9 Alpha) · 투명 GIF · MP4**로 내보내는 무료 정적 웹 편집 스튜디오입니다.

---

## 🖼️ 실제 동작 화면

### 1. 실시간 전/후 분할 비교 (그린스크린 누끼 + 워터마크 동시 제거)
![ClipCut Studio 전/후 분할 비교 화면](docs/preview-split.png)

### 2. 워터마크 영역 드래그 지정 & 스마트 보간(Directional Inpainting)
![ClipCut Studio 워터마크 영역 지정 화면](docs/preview-watermark.png)

---

## ✨ 주요 기능

1. **영상 + 움직이는 GIF 통합 플레이어 & 구간 편집(In–Out Trim)**
   - `MP4` / `WebM` / `MOV` 영상뿐만 아니라 **`GIF`** 파일도 프레임 단위로 디코딩해 재생·일시정지·프레임 단위 이동을 지원합니다.
   - 하단 타임라인에서 시작점(`In`)과 종료점(`Out`) 핸들을 조절해 전체 영상이 아닌 **원하는 짧은 구간만 빠르게** 처리하고 내보낼 수 있습니다.
2. **4가지 정밀 대상 지정 누끼 & 대상 보호 박스 (Keep ROI)**
   - **🪄 마법봉(연결 영역 Flood-Fill)**: 클릭한 위치와 연결된 배경(또는 객체)만 정밀 분리해, 얼굴·옷·카드처럼 배경과 비슷한 색이 들어간 대상이 같이 뚫리는 문제를 막습니다.
   - **🎯 AI 객체 클릭 (MediaPipe Magic Touch)**: 화면에서 남기고 싶은 인물·캐릭터·사물 위를 한 번 클릭하면 온디바이스 AI가 그 대상만 자동으로 따냅니다.
   - **👤 AI 인물 누끼 & 🎨 크로마키**: MediaPipe Selfie Segmenter 자동 인물 분리 및 스포이드 기반 실시간 크로마키 지원.
   - **🛡️ 대상 보호 박스 (Keep Box) / 영역 추출**: 인물 얼굴이나 핵심 로고를 녹색 보호 박스로 감싸면 어떤 모드에서도 절대 지워지지 않으며, 반대로 보호 박스 안의 대상만 추출할 수도 있습니다.
   - **5가지 배경 치환**: 투명 배경(체커보드/Alpha) · 그린스크린(`#00FF00`) · 단색 배경 · 배경 블러(인물 강조) · 커스텀 배경 이미지 합성.
3. **워터마크 · 로고 영역 지정 제거 (다중 박스 지원)**
   - 화면 위를 마우스로 드래그해 워터마크나 날짜 스탬프 영역을 여러 개 지정할 수 있습니다.
   - **스마트 주변 보간(Directional Inpainting)** · **부드러운 패치 블러** · **픽셀 모자이크** 3가지 모드를 지원하며, 누끼 기능과 **동시에 적용**할 수 있습니다.
4. **실시간 전/후 분할 비교 & 1초 샘플 체험**
   - 영상 재생 중에도 좌우 분할 슬라이더로 원본과 편집 결과를 즉시 비교할 수 있습니다.
   - 테스트할 파일이 없어도 **`샘플 체험`** 버튼 한 번으로 브라우저 내장 36프레임 테스트 GIF를 생성해 바로 기능을 확인해 볼 수 있습니다.
5. **서버 없는 100% 브라우저 내보내기 (WebM · 투명 GIF · MP4)**
   - GitHub Pages의 `COOP/COEP` 헤더 제약을 피하기 위해 무거운 `FFmpeg.wasm` 대신 **`MediaRecorder` API(VP9 Alpha)**와 자체 순수 JS **GIF89a LZW 인코더**를 탑재했습니다.

---

## 🛠️ 사용 기술 스택 & 아키텍처

| 영역 | 사용 기술 | 역할 |
| :--- | :--- | :--- |
| **AI 배경 분리** | `@mediapipe/tasks-vision` (`ImageSegmenter`) | WebGL/WASM 온디바이스 인물 세그멘테이션 |
| **색상 배경 분리** | HTML5 Canvas 2D + 인지 가중치 RGB 거리 계산 | 제로 다운로드 실시간 크로마키 & 경계 Feather 보정 |
| **워터마크 제거** | 4방향 역거리 가중치 보간(Directional Inpainting) + 확산 스무딩 | 상하좌우 경계 픽셀 기반 자연스러운 로고 복원 |
| **GIF 디코딩/인코딩** | WebCodecs `ImageDecoder` + 순수 JS GIF89a 파서/LZW 인코더 | 외부 워커·CORS 제약 없이 GIF 입력 및 투명 GIF 출력 |
| **영상 내보내기** | `HTMLCanvasElement.captureStream()` + `MediaRecorder` | 선택 구간 WebM(VP9 Alpha) / MP4 렌더링 |
| **배포 구조** | Zero-Build Vanilla HTML / CSS / ES Modules | `npm install` 없이 GitHub Pages 즉시 정적 호스팅 |

### 📁 프로젝트 파일 구조

```text
video-matting-studio/
├── index.html           # 다크 NLE 스튜디오 레이아웃 및 3탭 인스펙터 UI
├── style.css            # 체커보드 투명 배경, 타임라인 핸들, 반응형 스타일
├── app.js               # 통합 플레이어, 구간 트리밍, ROI 박스, 분할 비교, 내보내기 컨트롤러
├── matting-engine.js    # MediaPipe AI 세그멘테이션 + 크로마키 배경 치환 엔진
├── inpaint-engine.js    # 다중 ROI 4방향 역거리 보간 / 패치 블러 / 모자이크 엔진
├── gif-codec.js         # WebCodecs ImageDecoder + 순수 JS GIF89a 디코더/투명 LZW 인코더
├── sample-generator.js  # 1초 체험용 브라우저 내장 36프레임 테스트 GIF 생성기
├── docs/                # README 미리보기 스크린샷
├── README.md
└── LICENSE              # MIT License
```

---

## 📖 사용 방법 (4단계)

1. **[라이브 웹페이지](https://ko9ma7.github.io/video-matting-studio/)**에 접속해 영상(`MP4`/`WebM`/`MOV`)이나 `GIF`를 끌어다 놓습니다. *(파일이 없다면 `샘플 체험` 클릭)*
2. 하단 타임라인에서 **시작점(`In`)**과 **종료점(`Out`)** 핸들을 움직여 편집할 구간을 지정합니다.
3. 우측 **`✂️ 영상 누끼`** 탭에서 스위치를 켜고 `AI 인물 누끼` 또는 `크로마키`와 배경 스타일(투명/그린스크린/단색/블러/이미지)을 선택합니다.
4. 우측 **`🧹 워터마크`** 탭에서 `화면에 워터마크 영역 드래그 지정`을 누르고 워터마크 위치를 드래그한 뒤, **`💾 내보내기`** 탭에서 `WebM` / `GIF` / `MP4`를 선택해 다운로드합니다.

### ⌨️ 플레이어 단축키
- `Space`: 재생 / 일시정지
- `←` / `→`: 이전 / 다음 프레임 이동

---

## 🍴 1분 만에 Fork해서 나만의 무료 GitHub Pages로 배포하기

코딩이나 별도 빌드 도구(`npm`, `Vite`) 설치 없이 GitHub 계정만으로 개인 전용 웹서비스를 바로 띄울 수 있습니다.

1. 이 저장소 우측 상단의 **`Fork`** 버튼을 클릭해 본인 계정으로 복사합니다.
2. 복사된 내 저장소의 **`Settings`** → 왼쪽 사이드바 **`Pages`** 메뉴로 이동합니다.
3. **Build and deployment → Branch**를 **`main`** / **`/(root)`**로 선택하고 **`Save`**를 누릅니다.
4. 약 1분 뒤 `https://<내아이디>.github.io/video-matting-studio/` 주소로 접속하면 완료됩니다.

---

## ⚠️ 사용 안내 및 권장 범위

- 브라우저 메모리 특성상 **3~30초 내외의 숏폼(720p~1080p) 및 GIF** 편집에 가장 쾌적하게 동작합니다.
- 투명 배경을 유지해 저장하려면 내보내기 포맷에서 **`WebM 영상 (VP9)`** 또는 **`움직이는 GIF`**를 선택해 주세요. (일반 MP4 H.264는 투명 채널 미지원)
- 저작권이 보호되는 타인의 유료 영상 훼손이 아닌, **본인이 제작·촬영한 영상의 편집 앱 로고·테스트 워터마크·타임스탬프 정리** 등 합법적인 용도로 활용해 주세요.

---

## 📄 라이선스

[MIT License](LICENSE) © 2026 KO9MA LAB (`ko9ma7`)
