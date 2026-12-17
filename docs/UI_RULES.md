# UI 규칙

## 텍스트는 절대 자기 박스 밖으로 나가면 안 된다 (필수)
- 데이터 출처(예매 유의사항, 설명, 주소 등)의 텍스트에는 끊기지 않는 URL·코드가 들어올 수 있다. 전역 `word-break: keep-all` 때문에 영문 토큰은 줄바꿈되지 않으므로, `src/app/globals.css`에서 `body { overflow-wrap: break-word }`, `.whitespace-pre-line`/`.whitespace-pre-wrap`/`.text-safe-wrap`에 `overflow-wrap: anywhere; min-width: 0`을 기본으로 건다.
- 새 텍스트 컨테이너가 flex/grid 자식이면 `min-w-0`을 함께 둔다. 한 줄 말줄임은 `truncate`(overflow hidden)로 박스 안에서 자른다.
- 검증: `npm run dev -- -p 3111` 후 `npm run audit:text-overflow`. 목록·장르·지도·달력 페이지와 장르별로 가장 긴 토큰을 가진 상세 모달을 1280/390px에서 열어 텍스트가 박스 밖으로 나가면 실패한다. (기존 버그 재현: 수정 전 `+334px`, 수정 후 0)

## 스포츠 카드의 팀 로고
- 로고는 텍스트 블록과 겹치지 않는 영역(텍스트 위 남는 공간)에만 둔다(`PerformanceCard`, `PersonalizedSection`). 이미지 위 `top-[42%]` 같은 고정 위치에 두지 않는다.
