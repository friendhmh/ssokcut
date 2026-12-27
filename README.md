# 쏙컷

긴 방송 영상에서 내가 나온 대목을 골라 쇼츠로 만드는 동영상 편집기입니다. 설치 없이 HTML 파일 하나로 실행되며, 영상은 내 PC 안에서만 처리합니다.

## 쓰는 법
`쏙컷.html`을 내려받아 PC의 크롬이나 엣지로 엽니다. 음성 인식, AI 음성, 얼굴 찾기를 처음 쓸 때는 모델을 내려받으므로 인터넷이 필요합니다.

## 할 수 있는 일
- 받은 영상 폴더를 골라 두면 새로 들어온 영상을 바로 보여 주기
- 얼굴과 목소리로 내가 나온 구간을 찾아 쇼츠 후보 추천
- 자동 자막, 제목, 썸네일, 배경음, 효과음
- 다른 사람 얼굴 흐리게 하기, 모자이크
- 영상 위를 끌어 여러 프레임을 한 번에 버리거나 남기기
- AI 음성 나레이션, 녹음, 잡음 줄이기

자동으로 가린 얼굴은 빠진 곳이 있을 수 있습니다. 올리기 전에 꼭 확인하세요.

## 고치기
`src/`를 고친 뒤 `python3 build.py`를 실행하면 `쏙컷.html`이 다시 만들어집니다.

## 함께 쓰는 것
- [Mediabunny](https://github.com/Vanilagy/mediabunny) 1.66.8 (MPL-2.0)
- [Transformers.js](https://github.com/huggingface/transformers.js) 4.3.2 (Apache-2.0)
- 실행 중 내려받는 모델: Whisper, Supertonic 2 (OpenRAIL), WeSpeaker ResNet34-LM (CC-BY-4.0), OpenCV YuNet·SFace

라이선스 전문은 `vendor/`에 있습니다. 모델은 각각의 사용 조건을 따릅니다.
