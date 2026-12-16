# 개인정보처리방침 (Privacy Policy)

시행일: 2026-12-16

**shorts-publisher**는 이 저장소의 운영자가 **자기 소유의** 유튜브 채널과 인스타그램 계정에 직접 만든 짧은 영상을 올리기 위해 쓰는 개인용 자동화 도구예요. 다른 사람이 쓰는 서비스가 아니고, 다른 사람의 정보를 모으지 않아요.

## 사용하는 정보
- **Google (YouTube Data API)**
  - `youtube.upload`: 운영자의 채널에 영상을 올려요.
  - `youtube.readonly`: 연결한 채널의 이름을 확인해요.
- **Instagram (Meta Graph API)**
  - 운영자의 인스타그램 프로페셔널 계정에 릴스를 올려요.
  - 계정 이름을 확인해요.

## 보관
- 접근 토큰은 GitHub Actions 비밀값(암호화 저장)에만 보관해요.
- 토큰은 화면이나 기록에 출력하지 않아요.
- 게시 기록(영상 id, 링크, 시각)은 이 저장소의 `data/` 폴더에 남아요.

## 공유
- 위 정보를 제3자에게 팔거나 공유하지 않아요.
- 광고나 분석에 쓰지 않아요.
- Google API에서 받은 정보는 [Google API 서비스 사용자 데이터 정책](https://developers.google.com/terms/api-services-user-data-policy)과 그 제한적 사용(Limited Use) 요건을 따라요.

## 삭제
- Google 연결 끊기: https://myaccount.google.com/permissions 에서 `shorts-publisher`를 삭제하면 돼요.
- Instagram 연결 끊기: Meta 비즈니스 설정에서 앱 연결을 끊으면 돼요.
- 저장소의 비밀값을 지우면 남은 토큰도 사라져요.

## 문의
이 저장소의 GitHub Issues: https://github.com/bjs13678/shorts-planner/issues

---

*English summary:* shorts-publisher is a personal tool that the owner of this repository uses only to upload their own short videos to their own YouTube channels and Instagram accounts. It requests `youtube.upload` and `youtube.readonly`. Tokens are stored only as encrypted GitHub Actions secrets. No data is sold or shared with third parties, and no data about other people is collected. Use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements. Revoke access at https://myaccount.google.com/permissions. Contact: GitHub Issues of this repository.
