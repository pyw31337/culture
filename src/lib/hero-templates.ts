
export interface HeroTemplate {
    line1: string;
    line2Pre: string;
    highlight: string;
    suffix: string;
    keywords: string[];
    boldPrefix?: string;
    requiredGenres?: string[]; // Only show if these genres exist
    excludeGenres?: string[];  // Do not show if these genres matches are primary
    minMatchCount?: number;    // Minimum number of matching items required to use this template
}

export const HERO_TEMPLATES = {
    general: [
        { line1: "오늘의 문화 일정,", line2Pre: "지금 볼 수 있는 ", highlight: "공연과 전시", suffix: "를 모았습니다.", keywords: [] },
        { line1: "일상에 변화가 필요할 때,", line2Pre: "새로운 시각을 주는 ", highlight: "전시", suffix: "를 찾아보세요.", keywords: ["전시", "exhibition"], requiredGenres: ["exhibition"] },
        { line1: "감성이 필요한 날,", line2Pre: "마음에 남을 ", highlight: "공연과 전시", suffix: "를 소개합니다.", keywords: [] },
        { line1: "소중한 사람과 함께,", line2Pre: "같이 보기 좋은 ", highlight: "공연과 체험", suffix: "을 찾아보세요.", keywords: ["가족", "연인", "친구"] },
        { line1: "혼자만의 시간이 필요할 때,", line2Pre: "혼자서도 편안하게 즐길 ", highlight: "공연과 전시", suffix: "를 모았습니다.", keywords: ["혼자", "1인"] },
        { line1: "어디론가 떠나고 싶을 때,", line2Pre: "가까운 곳에서 만나는 ", highlight: "새로운 경험", suffix: "을 찾아보세요.", keywords: ["여행"] },
        { line1: "하루를 마무리하며,", line2Pre: "나를 위한 ", highlight: "작은 휴식", suffix: " 같은 콘텐츠를 골라 보세요.", keywords: ["힐링"] },
        { line1: "지금 주목받는,", line2Pre: "많은 관심을 받고 있는 ", highlight: "화제의 콘텐츠", suffix: "를 확인하세요.", keywords: ["인기", "추천"] },
        { line1: "오늘 하루는,", line2Pre: "생각을 비우고 ", highlight: "몰입의 시간", suffix: "을 가져 보세요.", keywords: ["몰입"] },
        { line1: "예술이 필요한 순간,", line2Pre: "깊은 여운을 남기는 ", highlight: "작품", suffix: "을 만나 보세요.", keywords: ["예술", "스토리"] },
        { line1: "무대 위의 감동,", line2Pre: "현장에서만 느낄 수 있는 ", highlight: "라이브 공연", suffix: "을 소개합니다.", keywords: ["감동", "열정"] },
        { line1: "평범한 주말을,", line2Pre: "오래 기억될 ", highlight: "특별한 하루", suffix: "로 만들어 보세요.", keywords: ["주말", "영화"] },
        { line1: "마음이 답답한 날,", line2Pre: "기분을 전환해 줄 ", highlight: "무대", suffix: "를 찾아보세요.", keywords: ["스트레스", "해소"] },
        { line1: "커피 한 잔의 여유처럼,", line2Pre: "잔잔한 여운을 남기는 ", highlight: "공연과 전시", suffix: "를 추천합니다.", keywords: ["커피", "여운"] },
        { line1: "집 밖으로 나서고 싶을 때,", line2Pre: "지금 바로 갈 수 있는 ", highlight: "공연과 전시", suffix: "를 모았습니다.", keywords: ["바캉스", "외출"] },
        { line1: "일상에 필요한 한 가지,", line2Pre: "마음을 채워 줄 ", highlight: "문화생활", suffix: "을 찾아보세요.", keywords: ["영혼", "예술"] },
        { line1: "매일 같은 하루라면,", line2Pre: "일상에 변화를 줄 ", highlight: "음악 공연", suffix: "을 찾아보세요.", keywords: ["음악", "일상"] },
        { line1: "무엇을 할지 고민된다면,", line2Pre: "취향에 맞는 ", highlight: "문화 일정", suffix: "을 함께 찾아보세요.", keywords: ["탐험", "고민"] },
        { line1: "아직 보지 못하셨다면,", line2Pre: "지금 관심이 모이는 ", highlight: "화제의 콘텐츠", suffix: "를 확인하세요.", keywords: ["유행", "화제"] },
        { line1: "오늘의 기분에 맞춰,", line2Pre: "지금 보기 좋은 ", highlight: "맞춤 공연", suffix: "을 찾아보세요.", keywords: ["기분", "맞춤"] },
        { line1: "감각을 깨우는 날,", line2Pre: "보고 듣고 느끼는 ", highlight: "체험형 콘텐츠", suffix: "를 소개합니다.", keywords: ["오감", "경험"] },
        { line1: "잠시 휴대폰을 내려놓고,", line2Pre: "눈앞에서 펼쳐지는 ", highlight: "현장의 감동", suffix: "을 느껴 보세요.", keywords: ["디지털디톡스", "감동"] }
    ],
    keyword: [
        { line1: "관심 키워드 소식,", line2Pre: "기다리던 ", highlight: "{keyword}", suffix: " 관련 일정을 확인하세요.", keywords: ["{keyword}"] },
        { line1: "요즘 관심이 높은", line2Pre: "", highlight: "{keyword}", suffix: " 소식을 확인하세요.", keywords: ["{keyword}"] },
        { line1: "취향에 맞춰,", line2Pre: "준비된 ", highlight: "{keyword}", suffix: " 컬렉션을 만나 보세요.", keywords: ["{keyword}"] },
        { line1: "지금 예매하기 좋은", line2Pre: "", highlight: "{keyword}", suffix: " 콘텐츠를 만나 보세요.", keywords: ["{keyword}"] },
        { line1: "놓치기 전에,", line2Pre: "", highlight: "{keyword}", suffix: " 인기 콘텐츠를 모았습니다.", keywords: ["{keyword}"] },
        { line1: "찾으시는 콘텐츠,", line2Pre: "", highlight: "{keyword}", suffix: " 관련 정보를 모두 모았습니다.", keywords: ["{keyword}"] },
        { line1: "좋아하는 무대를 직접,", line2Pre: "현장에서 만나는 ", highlight: "{keyword}", suffix: " 일정을 확인하세요.", keywords: ["{keyword}"] },
        { line1: "관심 있으신가요?", line2Pre: "", highlight: "{keyword}", suffix: " 애호가를 위한 추천입니다.", keywords: ["{keyword}"] },
        { line1: "알림을 설정하셨나요?", line2Pre: "새로 등록된 ", highlight: "{keyword}", suffix: " 티켓 오픈 소식입니다.", keywords: ["{keyword}"] }
    ],
    weather: {
        rain: [
            { line1: "비 예보가 있는 오늘,", line2Pre: "실내에서 즐기기 좋은 ", highlight: "전시와 공연", suffix: "을 추천합니다.", keywords: ["비", "장마", "실내", "전시"] },
            { line1: "비가 오는 날에는,", line2Pre: "날씨 걱정 없는 ", highlight: "실내 데이트", suffix: "를 계획해 보세요.", keywords: ["비", "실내", "데이트"] },
            { line1: "흐린 날에는,", line2Pre: "기분 전환에 좋은 ", highlight: "경쾌한 공연", suffix: "을 추천합니다.", keywords: ["기분전환", "신나는"] },
            { line1: "빗소리와 함께,", line2Pre: "감성을 채우는 ", highlight: "차분한 시간", suffix: "을 가져 보세요.", keywords: ["감성", "비"] },
            { line1: "날씨가 궂은 날,", line2Pre: "활력을 되찾아 줄 ", highlight: "에너지 넘치는 무대", suffix: "를 소개합니다.", keywords: ["에너지", "콘서트"] },
            { line1: "비가 내리는 날,", line2Pre: "마음을 적시는 ", highlight: "음악 공연", suffix: "을 찾아보세요.", keywords: ["비", "음악"] },
            { line1: "습한 날씨에는,", line2Pre: "쾌적한 실내에서 즐기는 ", highlight: "공연장 나들이", suffix: "를 추천합니다.", keywords: ["실내", "쾌적"] }
        ],
        snow: [
            { line1: "눈이 내리는 날,", line2Pre: "따뜻한 ", highlight: "공연장", suffix: "에서 여유를 즐겨 보세요.", keywords: ["눈", "겨울", "따뜻한"] },
            { line1: "온 세상이 하얀 오늘,", line2Pre: "마음을 따뜻하게 하는 ", highlight: "공연", suffix: "을 만나 보세요.", keywords: ["눈", "감동"] },
            { line1: "손발이 시린 겨울,", line2Pre: "마음만은 따뜻하게 ", highlight: "로맨틱한 콘텐츠", suffix: "를 추천합니다.", keywords: ["겨울", "로맨틱"] },
            { line1: "눈 오는 날의 낭만,", line2Pre: "오래 간직할 ", highlight: "아름다운 추억", suffix: "을 남겨 보세요.", keywords: ["눈", "낭만"] },
            { line1: "첫눈 같은 설렘,", line2Pre: "겨울에 어울리는 ", highlight: "무대", suffix: "를 소개합니다.", keywords: ["눈", "설렘"] },
            { line1: "눈길에 유의하세요,", line2Pre: "가까운 곳에서 즐길 수 있는 ", highlight: "실내 콘텐츠", suffix: "를 모았습니다.", keywords: ["눈", "추천"] }
        ],
        clear: [
            { line1: "날씨 좋은 오늘,", line2Pre: "가볍게 ", highlight: "즐기기 좋은 콘텐츠", suffix: "를 모았습니다.", keywords: ["야외", "산책"] },
            { line1: "화창한 하늘 아래,", line2Pre: "가벼운 마음으로 ", highlight: "공연장 나들이", suffix: "를 떠나 보세요.", keywords: ["나들이"] },
            { line1: "더운 날씨에는,", line2Pre: "시원한 실내에서 즐기는 ", highlight: "공연장 데이트", suffix: "를 추천합니다.", keywords: ["데이트", "시원한"] },
            { line1: "햇살 가득한 날,", line2Pre: "어디론가 떠나고 싶다면 ", highlight: "문화 나들이", suffix: "를 계획해 보세요.", keywords: ["바캉스", "여행"] },
            { line1: "바람이 선선한 날,", line2Pre: "소중한 사람과 함께할 ", highlight: "데이트", suffix: "를 계획해 보세요.", keywords: ["데이트", "설레는"] },
            { line1: "하늘이 맑은 날,", line2Pre: "이런 날에 어울리는 ", highlight: "나들이 코스", suffix: "를 찾아보세요.", keywords: ["하늘", "추억"] },
            { line1: "햇살 좋은 날,", line2Pre: "산책하듯 즐기는 ", highlight: "문화생활", suffix: "을 추천합니다.", keywords: ["햇살", "문화"] }
        ]
    },
    time: {
        morning: [
            { line1: "상쾌한 아침,", line2Pre: "하루를 여는 ", highlight: "활기찬 콘텐츠", suffix: "를 만나 보세요.", keywords: ["에너지", "조신"] },
            { line1: "좋은 아침입니다,", line2Pre: "커피 한 잔과 어울리는 ", highlight: "여유로운 전시", suffix: "를 추천합니다.", keywords: ["전시", "여유"] },
            { line1: "새로운 하루,", line2Pre: "힘이 되어 줄 ", highlight: "무대", suffix: "를 소개합니다.", keywords: ["희망", "응원"] },
            { line1: "오전의 여유,", line2Pre: "가벼운 산책처럼 ", highlight: "즐기기 좋은 공연", suffix: "을 추천합니다.", keywords: ["산책", "가벼운"] },
            { line1: "새로운 아침,", line2Pre: "감성을 깨우는 ", highlight: "아름다운 선율", suffix: "을 들어 보세요.", keywords: ["음악", "감성"] }
        ],
        afternoon: [
            { line1: "나른한 오후,", line2Pre: "활력을 되찾아 줄 ", highlight: "액티비티", suffix: "를 찾아보세요.", keywords: ["액티비티", "익사이팅"] },
            { line1: "점심 이후,", line2Pre: "가볍게 걸으며 즐기는 ", highlight: "문화 산책", suffix: "을 추천합니다.", keywords: ["산책", "가벼운"] },
            { line1: "오후의 휴식,", line2Pre: "잠시 쉬어 가기 좋은 ", highlight: "공연", suffix: "을 소개합니다.", keywords: ["휴식", "달콤"] },
            { line1: "오후를 다채롭게,", line2Pre: "볼거리가 풍성한 ", highlight: "전시", suffix: "를 만나 보세요.", keywords: ["전시", "화려"] },
            { line1: "햇살 좋은 오후,", line2Pre: "책을 읽듯 차분하게 즐기는 ", highlight: "연극", suffix: "을 추천합니다.", keywords: ["연극", "차분"] }
        ],
        evening: [
            { line1: "오늘도 수고하셨습니다,", line2Pre: "퇴근 후 마음을 쉬게 할 ", highlight: "저녁 시간", suffix: "을 가져 보세요.", keywords: ["퇴근", "위로"] },
            { line1: "퇴근 후 바로,", line2Pre: "저녁에 볼 수 있는 ", highlight: "공연", suffix: "을 확인하세요.", keywords: ["칼퇴", "저녁"] },
            { line1: "하루를 마무리하며,", line2Pre: "나를 채워 주는 ", highlight: "문화 산책", suffix: "을 추천합니다.", keywords: ["저녁", "산책"] },
            { line1: "어둠이 내리면,", line2Pre: "조명이 켜지는 ", highlight: "무대", suffix: "를 만나 보세요.", keywords: ["밤", "야경"] },
            { line1: "저녁이 있는 삶,", line2Pre: "저녁 시간을 풍요롭게 할 ", highlight: "공연과 전시", suffix: "를 소개합니다.", keywords: ["저녁", "워라밸"] }
        ],
        night: [
            { line1: "고요한 밤,", line2Pre: "잠들기 전 듣기 좋은 ", highlight: "잔잔한 클래식", suffix: "을 추천합니다.", keywords: ["클래식", "잔잔"] },
            { line1: "잠이 오지 않는 밤,", line2Pre: "늦은 시간에도 즐길 수 있는 ", highlight: "심야 공연", suffix: "을 찾아보세요.", keywords: ["몽환", "밤"] },
            { line1: "깊어 가는 밤,", line2Pre: "차분한 분위기의 ", highlight: "공연", suffix: "을 추천합니다.", keywords: ["분위기", "와인"] },
            { line1: "밤공기가 좋은 날,", line2Pre: "밤에 더 어울리는 ", highlight: "예술 공간", suffix: "으로 안내합니다.", keywords: ["야경", "예술"] },
            { line1: "오늘 밤에는,", line2Pre: "오래 기억에 남을 ", highlight: "공연", suffix: "을 만나 보세요.", keywords: ["환상", "꿈"] }
        ],
        friday: [
            { line1: "한 주를 마무리하는 금요일,", line2Pre: "한 주 동안 수고한 나를 위한 ", highlight: "휴식", suffix: "을 계획해 보세요.", keywords: ["금요일", "불금", "힐링"] },
            { line1: "주말을 앞둔 금요일,", line2Pre: "소중한 사람과 함께할 ", highlight: "데이트", suffix: "를 계획해 보세요.", keywords: ["주말", "데이트"] },
            { line1: "금요일 저녁,", line2Pre: "스트레스를 풀어 줄 ", highlight: "열정적인 무대", suffix: "를 즐겨 보세요.", keywords: ["불금", "열정"] },
            { line1: "여유로운 주말을 앞두고,", line2Pre: "미리 살펴보는 ", highlight: "주말 문화 일정", suffix: "을 정리했습니다.", keywords: ["주말"] },
            { line1: "퇴근을 앞둔 금요일,", line2Pre: "지금 출발해도 늦지 않은 ", highlight: "저녁 공연", suffix: "을 확인하세요.", keywords: ["칼퇴", "불금"] }
        ],
        weekend: [
            { line1: "여유로운 주말,", line2Pre: "느긋하게 즐기는 ", highlight: "공연", suffix: "을 추천합니다.", keywords: ["주말", "여유"] },
            { line1: "주말 나들이 계획,", line2Pre: "가족과 함께 가기 좋은 ", highlight: "축제 현장", suffix: "을 소개합니다.", keywords: ["주말", "축제"] },
            { line1: "주말입니다,", line2Pre: "주중에 미뤄 둔 ", highlight: "보고 싶던 콘텐츠", suffix: "를 확인하세요.", keywords: ["주말", "버킷"] },
            { line1: "토요일 밤,", line2Pre: "늦은 시간까지 이어지는 ", highlight: "심야 페스티벌", suffix: "을 찾아보세요.", keywords: ["토요일", "심야"] },
            { line1: "일요일 오후,", line2Pre: "다음 주를 준비하며 ", highlight: "차분한 전시", suffix: "로 주말을 마무리하세요.", keywords: ["일요일", "마무리"] }
        ]
    },
    season: {
        spring: [ // 3, 4, 5
            { line1: "봄바람이 부는 날,", line2Pre: "봄 나들이에 어울리는 ", highlight: "봄 시즌 공연", suffix: "을 소개합니다.", keywords: ["봄", "꽃"] },
            { line1: "따뜻한 봄날,", line2Pre: "계절의 감성을 담은 ", highlight: "전시", suffix: "를 추천합니다.", keywords: ["봄", "전시"] },
            { line1: "꽃이 진 뒤에도,", line2Pre: "계속 이어지는 ", highlight: "봄의 문화 일정", suffix: "을 확인하세요.", keywords: ["봄", "시작"] },
            { line1: "봄을 함께 보고 싶다면,", line2Pre: "설렘을 더해 줄 ", highlight: "봄 콘텐츠", suffix: "를 만나 보세요.", keywords: ["봄", "설렘"] },
            { line1: "싱그러운 봄,", line2Pre: "새로운 시작에 어울리는 ", highlight: "무대", suffix: "를 만나 보세요.", keywords: ["봄", "희망"] }
        ],
        summer: [ // 6, 7, 8
            { line1: "무더운 여름,", line2Pre: "더위를 잊게 할 ", highlight: "여름 페스티벌", suffix: "을 확인하세요.", keywords: ["여름", "페스티벌", "시원한"] },
            { line1: "해가 긴 여름밤,", line2Pre: "늦은 시간까지 즐길 수 있는 ", highlight: "심야 콘텐츠", suffix: "를 모았습니다.", keywords: ["여름", "심야"] },
            { line1: "여름휴가를 계획 중이라면,", line2Pre: "멀리 가지 않아도 즐기는 ", highlight: "도심 속 피서", suffix: "를 제안합니다.", keywords: ["여름", "휴가"] },
            { line1: "더위가 이어질 때,", line2Pre: "시원한 실내에서 즐기는 ", highlight: "공연", suffix: "을 추천합니다.", keywords: ["여름", "시원한"] },
            { line1: "뜨거운 여름,", line2Pre: "열기가 가득한 ", highlight: "공연 현장", suffix: "으로 안내합니다.", keywords: ["여름", "열정"] }
        ],
        autumn: [ // 9, 10, 11
            { line1: "독서의 계절 가을,", line2Pre: "깊은 울림을 주는 ", highlight: "명작 공연", suffix: "을 만나 보세요.", keywords: ["가을", "독서"] },
            { line1: "선선한 가을바람,", line2Pre: "계절에 어울리는 ", highlight: "음악 공연", suffix: "을 추천합니다.", keywords: ["가을", "감성"] },
            { line1: "가을이 깊어질 때,", line2Pre: "마음을 위로해 줄 ", highlight: "공연과 전시", suffix: "를 소개합니다.", keywords: ["가을", "위로"] },
            { line1: "단풍이 물드는 계절,", line2Pre: "예술가들의 ", highlight: "열정이 담긴 작품", suffix: "을 만나 보세요.", keywords: ["가을", "열정"] },
            { line1: "가을밤의 낭만,", line2Pre: "선선한 밤에 어울리는 ", highlight: "아름다운 선율", suffix: "을 들어 보세요.", keywords: ["가을", "낭만"] }
        ],
        winter: [ // 12, 1, 2
            { line1: "추운 겨울,", line2Pre: "마음을 따뜻하게 할 ", highlight: "공연", suffix: "을 소개합니다.", keywords: ["겨울", "따뜻한"] },
            { line1: "한 해를 마무리하며,", line2Pre: "소중한 사람과 함께할 ", highlight: "연말 공연", suffix: "을 찾아보세요.", keywords: ["연말", "선물"] },
            { line1: "추위가 깊어질 때,", line2Pre: "몸과 마음을 녹여 줄 ", highlight: "감동의 무대", suffix: "를 만나 보세요.", keywords: ["겨울", "감동"] },
            { line1: "추운 날에도,", line2Pre: "놓치기 아쉬운 ", highlight: "겨울 콘텐츠", suffix: "를 확인하세요.", keywords: ["겨울", "집순이"] },
            { line1: "겨울 밤하늘의 별처럼,", line2Pre: "오래 기억에 남을 ", highlight: "겨울 공연", suffix: "을 만나 보세요.", keywords: ["겨울", "추억"] },
            { line1: "새로운 계절의 시작,", line2Pre: "이번 겨울 ", highlight: "신작 콘텐츠", suffix: " 소식을 확인하세요.", keywords: ["겨울", "신작"] }
        ]
    },
    holiday: {
        newYear: [ // 1.1
            { line1: "새해의 시작,", line2Pre: "한 해를 여는 ", highlight: "문화생활", suffix: "을 계획해 보세요.", keywords: ["새해", "신년", "시작"] },
            { line1: "새해를 맞아,", line2Pre: "올해의 ", highlight: "첫 문화 나들이", suffix: "를 계획해 보세요.", keywords: ["새해", "첫"] },
            { line1: "새해 복 많이 받으세요,", line2Pre: "한 해를 기분 좋게 시작할 ", highlight: "공연", suffix: "을 추천합니다.", keywords: ["새해", "행운"] },
            { line1: "새해 첫날,", line2Pre: "떠오르는 해처럼 ", highlight: "벅찬 감동", suffix: "을 느껴 보세요.", keywords: ["새해", "감동"] },
            { line1: "올해의 계획,", line2Pre: "미뤄 온 문화생활을 ", highlight: "오늘부터", suffix: " 시작해 보세요.", keywords: ["버킷리스트", "시작"] }
        ],
        seollal: [ // Lunar New Year
            { line1: "새해 복 많이 받으세요,", line2Pre: "가족과 함께 즐기는 ", highlight: "명절 콘텐츠", suffix: "를 소개합니다.", keywords: ["설날", "가족", "전통"] },
            { line1: "설 연휴,", line2Pre: "오랜만에 만난 가족과 ", highlight: "특별한 추억", suffix: "을 만들어 보세요.", keywords: ["설날", "가족"] },
            { line1: "명절에는,", line2Pre: "온 가족이 함께 즐기는 ", highlight: "흥겨운 무대", suffix: "를 추천합니다.", keywords: ["설날", "흥겨운"] },
            { line1: "연휴를 알차게,", line2Pre: "가족과 함께 가기 좋은 ", highlight: "공연장 나들이", suffix: "를 계획해 보세요.", keywords: ["연휴", "나들이"] },
            { line1: "설날을 맞아,", line2Pre: "연휴에 즐기기 좋은 ", highlight: "문화 일정", suffix: "을 확인하세요.", keywords: ["설날", "동요"] }
        ],
        valentine: [ // 2.14
            { line1: "밸런타인데이,", line2Pre: "연인과 함께 보기 좋은 ", highlight: "데이트 콘텐츠", suffix: "를 선물하세요.", keywords: ["발렌타인", "사랑", "커플"] },
            { line1: "설레는 오늘,", line2Pre: "마음이 가는 사람과 ", highlight: "로맨틱한 시간", suffix: "을 보내 보세요.", keywords: ["로맨틱", "썸", "데이트"] },
            { line1: "마음을 전하는 날,", line2Pre: "분위기가 좋은 ", highlight: "공연장", suffix: "을 추천합니다.", keywords: ["고백", "사랑"] },
            { line1: "혼자여도 괜찮습니다,", line2Pre: "나를 위한 ", highlight: "선물 같은 하루", suffix: "를 보내 보세요.", keywords: ["솔로", "선물"] },
            { line1: "달콤한 하루,", line2Pre: "감미로운 선율의 ", highlight: "러브 송", suffix: "을 들어 보세요.", keywords: ["발렌타인", "음악"] }
        ],
        samil: [ // 3.1
            { line1: "3·1절,", line2Pre: "그날의 의미를 되새기는 ", highlight: "역사 전시", suffix: "를 찾아보세요.", keywords: ["역사", "독립", "대한"] },
            { line1: "뜻깊은 휴일,", line2Pre: "차분하게 즐기는 ", highlight: "문화 휴식", suffix: "을 제안합니다.", keywords: ["휴일", "문화"] },
            { line1: "그날의 함성을 기억하며,", line2Pre: "역사를 담은 ", highlight: "이야기", suffix: "를 만나 보세요.", keywords: ["삼일절", "역사"] },
            { line1: "나라를 생각하는 날,", line2Pre: "태극기를 게양하고 ", highlight: "의미 있는 하루", suffix: "를 보내세요.", keywords: ["삼일절", "태극기"] },
            { line1: "봄의 시작과 함께,", line2Pre: "자유와 평화의 가치를 담은 ", highlight: "예술 작품", suffix: "을 감상해 보세요.", keywords: ["평화", "예술"] }
        ],
        children: [ // 5.5
            { line1: "오늘은 어린이날,", line2Pre: "아이와 함께 즐기는 ", highlight: "키즈 콘텐츠", suffix: "를 모았습니다.", keywords: ["어린이", "가족", "키즈"] },
            { line1: "가족이 함께하는 날,", line2Pre: "온 가족이 함께 웃을 수 있는 ", highlight: "가족 공연", suffix: "을 만나 보세요.", keywords: ["가족", "사랑"] },
            { line1: "아이의 꿈을 응원하며,", line2Pre: "상상력을 키워 주는 ", highlight: "어린이 전시", suffix: "를 소개합니다.", keywords: ["어린이", "꿈"] },
            { line1: "어린이날 선물로,", line2Pre: "오래 기억될 ", highlight: "소중한 추억", suffix: "을 선물하세요.", keywords: ["어린이날", "선물"] },
            { line1: "어린이가 주인공인 날,", line2Pre: "아이들이 마음껏 즐길 ", highlight: "체험 행사", suffix: "를 찾아보세요.", keywords: ["어린이", "주인공"] }
        ],
        chuseok: [ // Chuseok
            { line1: "풍성한 한가위,", line2Pre: "보름달처럼 가득 찬 ", highlight: "감동의 무대", suffix: "를 만나 보세요.", keywords: ["추석", "한가위", "가족"] },
            { line1: "추석 연휴,", line2Pre: "가족 모두가 즐길 ", highlight: "대작 뮤지컬", suffix: "을 추천합니다.", keywords: ["추석", "뮤지컬", "가족"] },
            { line1: "고향 가는 길,", line2Pre: "귀성길에 함께할 ", highlight: "읽을거리", suffix: "를 챙겨 보세요.", keywords: ["귀성길", "추석"] },
            { line1: "송편 빚는 명절,", line2Pre: "전통과 현대가 어우러진 ", highlight: "퓨전 국악", suffix: " 공연을 추천합니다.", keywords: ["추석", "국악"] },
            { line1: "보름달에 소원을 빌며,", line2Pre: "한가위에 어울리는 ", highlight: "특별한 공연", suffix: "을 만나 보세요.", keywords: ["소원", "보름달"] }
        ],
        halloween: [ // 10.31
            { line1: "핼러윈의 밤,", line2Pre: "오싹한 분위기를 즐기는 ", highlight: "호러 체험", suffix: "을 찾아보세요.", keywords: ["할로윈", "호러", "공포"] },
            { line1: "핼러윈 시즌,", line2Pre: "일상에 재미를 더할 ", highlight: "파티와 행사", suffix: "를 모았습니다.", keywords: ["파티", "할로윈"] },
            { line1: "코스튬을 준비하셨다면,", line2Pre: "함께 즐기는 ", highlight: "핼러윈 축제", suffix: " 현장을 확인하세요.", keywords: ["할로윈", "코스튬"] },
            { line1: "오싹하지만 즐겁게,", line2Pre: "아이와 함께 즐길 수 있는 ", highlight: "핼러윈 행사", suffix: "를 소개합니다.", keywords: ["할로윈", "가족"] },
            { line1: "오늘 밤의 주인공은,", line2Pre: "축제를 즐기는 ", highlight: "바로 당신", suffix: "입니다.", keywords: ["할로윈", "주인공"] }
        ],
        christmas: [ // 12.23-25
            { line1: "메리 크리스마스,", line2Pre: "연말 분위기를 더하는 ", highlight: "크리스마스 공연", suffix: "을 확인하세요.", keywords: ["크리스마스", "성탄", "산타"] },
            { line1: "낭만 가득한 성탄절,", line2Pre: "소중한 사람과 함께 ", highlight: "특별한 순간", suffix: "을 만들어 보세요.", keywords: ["크리스마스", "낭만", "연인"] },
            { line1: "즐거운 연휴,", line2Pre: "크리스마스에 어울리는 ", highlight: "공연과 전시", suffix: "를 소개합니다.", keywords: ["홀리데이", "트리"] },
            { line1: "눈이 오지 않아도,", line2Pre: "겨울의 낭만을 담은 ", highlight: "크리스마스 무대", suffix: "를 만나 보세요.", keywords: ["크리스마스", "눈"] },
            { line1: "종소리가 울리는 날,", line2Pre: "평화와 사랑을 전하는 ", highlight: "음악회", suffix: "에 초대합니다.", keywords: ["캐롤", "음악회"] }
        ],
        yearEnd: [ // 12.26-31
            { line1: "한 해의 끝에서,", line2Pre: "마지막 페이지를 장식할 ", highlight: "연말 공연", suffix: "을 찾아보세요.", keywords: ["연말", "콘서트", "음악회"] },
            { line1: "올해도 수고하셨습니다,", line2Pre: "한 해를 보낸 나를 위한 ", highlight: "특별한 공연", suffix: "을 추천합니다.", keywords: ["연말", "보상"] },
            { line1: "새해를 앞두고,", line2Pre: "카운트다운을 함께할 ", highlight: "연말 행사", suffix: "를 확인하세요.", keywords: ["카운트다운", "새해"] },
            { line1: "연말 모임을 계획 중이라면,", line2Pre: "함께 즐길 수 있는 ", highlight: "공연과 전시", suffix: "를 제안합니다.", keywords: ["연말", "모임"] },
            { line1: "한 해를 보내며,", line2Pre: "새해의 희망을 담은 ", highlight: "공연", suffix: "을 만나 보세요.", keywords: ["송년회", "희망"] }
        ]
    },
    genre: {
        volleyball: [
            { line1: "오늘 배구 경기,", line2Pre: "현장에서 함께 응원하는 ", highlight: "배구 직관", suffix: "을 계획해 보세요.", keywords: ["배구", "volleyball", "V-리그"] },
            { line1: "긴장감 넘치는 랠리,", line2Pre: "코트 위의 열기를 느낄 수 있는 ", highlight: "배구장", suffix: "으로 초대합니다.", keywords: ["배구", "volleyball"] },
            { line1: "강력한 스파이크,", line2Pre: "선수들의 투지가 빛나는 ", highlight: "승부의 현장", suffix: "을 만나 보세요.", keywords: ["배구", "스파이크"] },
            { line1: "경기장에서 직접,", line2Pre: "중계보다 생생한 ", highlight: "직관의 매력", suffix: "을 느껴 보세요.", keywords: ["배구", "직관"] },
            { line1: "결정적인 블로킹,", line2Pre: "손에 땀을 쥐게 하는 ", highlight: "명승부", suffix: "가 펼쳐집니다.", keywords: ["배구", "블로킹"] }
        ],
        basketball: [
            { line1: "버저비터의 순간,", line2Pre: "마지막까지 이어지는 ", highlight: "농구 직관", suffix: "의 묘미를 느껴 보세요.", keywords: ["농구", "basketball", "KBL"] },
            { line1: "코트 위의 명장면,", line2Pre: "현장에서 펼쳐지는 ", highlight: "박진감 넘치는 경기", suffix: "가 기다립니다.", keywords: ["농구", "basketball"] },
            { line1: "코트를 누비는 선수들,", line2Pre: "그 열정을 ", highlight: "농구장", suffix: "에서 직접 확인하세요.", keywords: ["농구", "열정"] },
            { line1: "겨울 실내 스포츠의 꽃,", line2Pre: "추위를 잊게 하는 ", highlight: "경기장의 함성", suffix: " 속으로 안내합니다.", keywords: ["농구"] },
            { line1: "화려한 개인기,", line2Pre: "눈앞에서 보는 ", highlight: "덩크슛", suffix: "의 순간을 놓치지 마세요.", keywords: ["농구", "덩크"] }
        ],
        soccer: [
            { line1: "그라운드의 함성,", line2Pre: "푸른 잔디 위에서 펼쳐지는 ", highlight: "축구 경기", suffix: "를 함께 응원하세요.", keywords: ["축구", "soccer", "K리그"] },
            { line1: "축구 보는 날,", line2Pre: "경기장에서 즐기는 ", highlight: "축구장 나들이", suffix: "를 계획해 보세요.", keywords: ["축구", "soccer"] },
            { line1: "함께 응원하는 즐거움,", line2Pre: "경기장을 가득 채우는 ", highlight: "응원전", suffix: "에 함께하세요.", keywords: ["축구", "응원"] },
            { line1: "수준 높은 플레이,", line2Pre: "그라운드를 누비는 ", highlight: "선수들의 열정", suffix: "을 응원합니다.", keywords: ["축구", "국가대표"] },
            { line1: "90분의 드라마,", line2Pre: "예측할 수 없는 승부를 ", highlight: "축구 직관", suffix: "으로 만나 보세요.", keywords: ["축구", "직관"] }
        ],
        baseball: [
            { line1: "야구장으로 떠날 시간,", line2Pre: "9회 말까지 이어지는 ", highlight: "역전의 드라마", suffix: "를 눈앞에서 확인하세요.", keywords: ["야구", "baseball", "KBO"] },
            { line1: "야구장의 즐거움,", line2Pre: "다 함께 부르는 ", highlight: "응원가", suffix: "가 있는 곳으로 안내합니다.", keywords: ["야구", "baseball", "치맥"] },
            { line1: "시원한 타구,", line2Pre: "경기장에서 직접 보는 ", highlight: "홈런", suffix: "의 순간을 함께하세요.", keywords: ["야구", "홈런"] },
            { line1: "가을 야구를 향해,", line2Pre: "매 경기 이어지는 ", highlight: "순위 경쟁", suffix: "을 지켜보세요.", keywords: ["야구", "가을야구"] },
            { line1: "끝날 때까지 끝나지 않는,", line2Pre: "마지막 이닝까지 이어지는 ", highlight: "승부", suffix: "를 지켜보세요.", keywords: ["야구", "명언"] }
        ],
        handball: [
            { line1: "코트 위의 감동,", line2Pre: "작은 공 하나에 담긴 ", highlight: "투지와 열정", suffix: "을 만나 보세요.", keywords: ["핸드볼", "handball"] },
            { line1: "스피드와 파워의 조화,", line2Pre: "실내에서 즐기는 ", highlight: "핸드볼 경기", suffix: "의 역동적인 승부를 만나 보세요.", keywords: ["핸드볼", "경기"] },
            { line1: "핸드볼 H리그,", line2Pre: "선수들의 숨소리까지 들리는 ", highlight: "경기 현장", suffix: "으로 안내합니다.", keywords: ["핸드볼", "H리그"] },
            { line1: "던지고 막고 달리는,", line2Pre: "한순간도 눈을 뗄 수 없는 ", highlight: "박진감", suffix: " 넘치는 경기입니다.", keywords: ["핸드볼", "스포츠"] },
            { line1: "알고 보면 더 재미있는,", line2Pre: "한 번 보면 빠져드는 ", highlight: "핸드볼의 매력", suffix: "을 발견하세요.", keywords: ["핸드볼", "매력"] }
        ],
        musical: [
            { line1: "오늘은 무대 앞에서,", line2Pre: "화려한 조명 아래 펼쳐지는 ", highlight: "뮤지컬", suffix: " 한 편을 만나 보세요.", keywords: ["뮤지컬", "musical"] },
            { line1: "눈과 귀가 즐거운 시간,", line2Pre: "감성을 채워 줄 ", highlight: "명작 뮤지컬", suffix: "을 만나 보세요.", keywords: ["뮤지컬", "musical"] },
            { line1: "세계적인 수준의 무대,", line2Pre: "국내에서 만나는 ", highlight: "대형 뮤지컬", suffix: "을 소개합니다.", keywords: ["뮤지컬", "대작"] },
            { line1: "넘버의 감동,", line2Pre: "배우들의 가창력이 돋보이는 ", highlight: "뮤지컬 무대", suffix: "를 만나 보세요.", keywords: ["뮤지컬", "넘버"] },
            { line1: "좌석 어디에서나,", line2Pre: "생생한 감동을 전할 ", highlight: "화제의 신작", suffix: "을 소개합니다.", keywords: ["뮤지컬", "신작"] }
        ],
        play: [
            { line1: "대학로의 감성,", line2Pre: "배우들의 숨소리까지 느껴지는 ", highlight: "연극 무대", suffix: "로 초대합니다.", keywords: ["연극", "play", "대학로"] },
            { line1: "소소하지만 확실한 행복,", line2Pre: "웃음과 감동이 있는 ", highlight: "연극 한 편", suffix: "을 관람해 보세요.", keywords: ["연극", "play"] },
            { line1: "스크린과는 다른 매력,", line2Pre: "눈앞에서 펼쳐지는 ", highlight: "배우의 연기", suffix: "에 빠져 보세요.", keywords: ["연극", "배우"] },
            { line1: "로맨스부터 스릴러까지,", line2Pre: "취향대로 골라 보는 ", highlight: "다양한 연극", suffix: "을 만나 보세요.", keywords: ["연극", "취향"] },
            { line1: "오늘 볼 만한 연극,", line2Pre: "친구나 연인과 함께 ", highlight: "특별한 추억", suffix: "을 만들어 보세요.", keywords: ["연극", "데이트"] }
        ],
        classical: [
            { line1: "우아한 하루의 완성,", line2Pre: "마음을 차분하게 해 줄 ", highlight: "클래식 선율", suffix: "을 추천합니다.", keywords: ["클래식", "classical", "음악회"] },
            { line1: "복잡한 생각은 잠시 내려놓고,", line2Pre: "오케스트라의 ", highlight: "웅장한 울림", suffix: "에 귀 기울여 보세요.", keywords: ["클래식", "classical"] },
            { line1: "마음을 울리는 선율,", line2Pre: "지친 마음을 위로하는 ", highlight: "클래식 공연", suffix: "을 소개합니다.", keywords: ["클래식", "힐링"] },
            { line1: "발레의 우아함,", line2Pre: "손끝 하나에도 감정이 담긴 ", highlight: "아름다운 몸짓", suffix: "을 감상하세요.", keywords: ["무용", "발레"] },
            { line1: "오전의 클래식,", line2Pre: "여유로운 시간에 즐기는 ", highlight: "브런치 콘서트", suffix: "를 추천합니다.", keywords: ["클래식", "브런치"] }
        ],
        concert: [
            { line1: "함께 노래하는 무대,", line2Pre: "관객이 하나 되는 ", highlight: "콘서트 현장", suffix: "으로 안내합니다.", keywords: ["콘서트", "concert"] },
            { line1: "좋아하는 아티스트를 만나는 날,", line2Pre: "오래 기다려 온 ", highlight: "그 순간", suffix: "을 현장에서 만나 보세요.", keywords: ["콘서트", "팬미팅"] },
            { line1: "음악에 빠지는 밤,", line2Pre: "라이브로 듣는 ", highlight: "전율의 무대", suffix: "가 기다립니다.", keywords: ["콘서트", "라이브"] },
            { line1: "함성으로 가득한 공연장,", line2Pre: "모두가 하나 되는 ", highlight: "열정의 현장", suffix: "을 만나 보세요.", keywords: ["콘서트", "열정"] },
            { line1: "감성 보컬의 라이브,", line2Pre: "지친 마음을 어루만지는 ", highlight: "따뜻한 노래", suffix: "를 들어 보세요.", keywords: ["콘서트", "감성"] }
        ],
        exhibition: [
            { line1: "조용한 사색이 필요한 날,", line2Pre: "나만의 속도로 즐기는 ", highlight: "미술관 나들이", suffix: "를 추천합니다.", keywords: ["전시", "exhibition", "미술관"] },
            { line1: "새로운 영감이 필요하다면,", line2Pre: "감각을 깨우는 ", highlight: "전시", suffix: "를 찾아보세요.", keywords: ["전시", "exhibition"] },
            { line1: "사진으로 남기고 싶은 날,", line2Pre: "촬영하기 좋은 ", highlight: "포토존", suffix: "이 있는 전시를 모았습니다.", keywords: ["전시", "인생샷"] },
            { line1: "예술과 기술의 만남,", line2Pre: "공간 전체를 활용한 ", highlight: "몰입형 미디어아트", suffix: "를 만나 보세요.", keywords: ["전시", "미디어아트"] },
            { line1: "도슨트와 함께,", line2Pre: "해설을 들으며 더 깊이 이해하는 ", highlight: "전시 관람", suffix: "을 추천합니다.", keywords: ["전시", "도슨트"] }
        ],
        activity: [
            { line1: "몸을 움직이고 싶은 날,", line2Pre: "직접 참여하며 즐기는 ", highlight: "액티비티", suffix: "를 찾아보세요.", keywords: ["액티비티", "activity"] },
            { line1: "일상에 활력이 필요할 때,", line2Pre: "스트레스를 풀어 줄 ", highlight: "체험 프로그램", suffix: "을 소개합니다.", keywords: ["액티비티", "익사이팅"] },
            { line1: "이번 주말 데이트,", line2Pre: "함께 참여하며 가까워지는 ", highlight: "커플 액티비티", suffix: "를 추천합니다.", keywords: ["액티비티", "데이트"] },
            { line1: "VR부터 실내 스포츠까지,", line2Pre: "날씨와 관계없이 즐기는 ", highlight: "실내 체험", suffix: "을 모았습니다.", keywords: ["액티비티", "실내"] },
            { line1: "추리와 협동이 필요한 시간,", line2Pre: "단서를 찾아 문제를 푸는 ", highlight: "방탈출 게임", suffix: "에 도전해 보세요.", keywords: ["방탈출", "액티비티"] }
        ],
        class: [
            { line1: "손재주가 없어도 괜찮습니다,", line2Pre: "처음이어도 부담 없는 ", highlight: "취미 클래스", suffix: "에 도전해 보세요.", keywords: ["클래스", "class", "원데이"] },
            { line1: "퇴근 후의 배움,", line2Pre: "일상에 활력을 더할 ", highlight: "원데이 클래스", suffix: "를 추천합니다.", keywords: ["클래스", "직장인"] },
            { line1: "나만의 향기 만들기,", line2Pre: "세상에 하나뿐인 ", highlight: "선물", suffix: "을 직접 만들어 보세요.", keywords: ["클래스", "공방"] },
            { line1: "요리부터 드로잉까지,", line2Pre: "배우는 즐거움이 있는 ", highlight: "다양한 클래스", suffix: "로 안내합니다.", keywords: ["클래스", "배움"] },
            { line1: "베이킹을 배우고 싶다면,", line2Pre: "디저트를 직접 만드는 ", highlight: "쿠킹 클래스", suffix: "를 찾아보세요.", keywords: ["클래스", "베이킹"] }
        ],


        movie: [
            { line1: "영화 같은 하루,", line2Pre: "극장에서 즐기는 ", highlight: "스크린 여행", suffix: "을 떠나 보세요.", keywords: ["영화", "movie"] },
            { line1: "많은 관객이 선택한,", line2Pre: "지금 주목받는 ", highlight: "블록버스터", suffix: "를 확인하세요.", keywords: ["영화", "movie"] },
            { line1: "감동의 대서사시,", line2Pre: "깊은 여운을 남기는 ", highlight: "인기 영화", suffix: "를 추천합니다.", keywords: ["영화", "감동"] },
            { line1: "긴장감 넘치는 스릴러,", line2Pre: "반전을 거듭하는 ", highlight: "스토리", suffix: "에 빠져 보세요.", keywords: ["영화", "스릴러"] },
            { line1: "달콤한 로맨스,", line2Pre: "설렘을 전하는 ", highlight: "로맨스 영화", suffix: "를 추천합니다.", keywords: ["영화", "로맨스"] }
        ],


    },
    location_mode: [
        { line1: "내 주변에는 무엇이 있을까요?", line2Pre: "지금 있는 곳에서 ", highlight: "가까운 콘텐츠", suffix: "를 찾아 드립니다.", keywords: [] },
        { line1: "멀리 가기 어려울 때,", line2Pre: "집 근처에서 즐기는 ", highlight: "동네 문화생활", suffix: "을 찾아보세요.", keywords: [] },
        { line1: "지도에서 한눈에,", line2Pre: "내 위치를 기준으로 ", highlight: "주변 문화 정보", suffix: "를 모았습니다.", keywords: [] },
        { line1: "지금 바로 갈 수 있는,", line2Pre: "내 근처 ", highlight: "공연 정보", suffix: "를 확인하세요.", keywords: [] },
        { line1: "동네 가까운 곳에서,", boldPrefix: "동네 전시장", line2Pre: "과 ", highlight: "작은 무대", suffix: "를 발견해 보세요.", keywords: [] }
    ],
    search_mode: [
        { line1: "찾고 싶은 것이 있나요?", line2Pre: "원하는 ", highlight: "키워드", suffix: "로 맞는 콘텐츠를 찾아보세요.", keywords: [] },
        { line1: "취향에 맞는 탐색,", line2Pre: "좋아할 만한 ", highlight: "테마별 추천", suffix: "을 준비했습니다.", keywords: [] },
        { line1: "궁금한 작품이 있다면,", line2Pre: "화제의 작품부터 ", highlight: "숨은 명작", suffix: "까지 검색해 보세요.", keywords: [] },
        { line1: "이름으로 바로 찾기,", line2Pre: "관심 있는 ", highlight: "아티스트나 작품", suffix: "을 찾아보세요.", keywords: [] },
        { line1: "무엇을 볼지 고민될 때,", line2Pre: "많이 찾는 ", highlight: "인기 검색어", suffix: "를 참고해 보세요.", keywords: [] }
    ]
};
