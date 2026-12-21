/* 조향사 직업 자료: 직업 소개 페이지(job.html)와 교사용 슬라이드가 함께 씁니다.
   영상은 직접 만든 것이 아니라 공공기관·방송사가 유튜브에 올린 진로 영상을 그대로 불러옵니다.
   영상을 바꾸려면 id(유튜브 주소의 v= 뒤 글자)와 제목만 고치면 됩니다. start 는 시작 위치(초)입니다. */
const CAREER_VIDEOS = [
  { id: "TLsRyJuJ04o", start: 0, title: "직업탐구 별일입니다, 조향사 서지운", by: "EBS 교양",
    note: "조향사의 하루, 되는 과정, 전망을 조향사가 직접 보여 줍니다." },
  { id: "xNBe0jVUiHY", start: 0, title: "대신맨, 조향사는 무슨 일을 할까", by: "잡플러스TV (한국직업방송)",
    note: "진행자가 조향사의 일을 대신 체험합니다. 11분 38초." },
  { id: "ROuUNM6AdQQ", start: 178, title: "나비라이브 20화, 조향사 진로직업 멘토링", by: "영등포진로직업체험지원센터",
    note: "학생 질문에 조향사가 답합니다. '조향사는 어떤 직업인가요'부터 시작합니다. 전체 22분." },
];

function videoFrame(v) {
  const src = `https://www.youtube.com/embed/${v.id}?rel=0${v.start ? "&start=" + v.start : ""}`;
  return `<div class="video"><iframe src="${src}" title="${v.title}" loading="lazy"
    referrerpolicy="strict-origin-when-cross-origin" allowfullscreen
    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"></iframe></div>`;
}
function videoLink(v) {
  return `https://www.youtube.com/watch?v=${v.id}${v.start ? "&t=" + v.start + "s" : ""}`;
}

/* 출처: 아래 내용을 정리할 때 참고한 자료 */
const CAREER_SOURCES = [
  ["잡코리아 직무인터뷰, 늘 새로운 향을 상상하는 직업 조향사", "https://www.jobkorea.co.kr/starter/interview/view/11259"],
  ["디지털타임스, P&G 조향사 노수진 인터뷰", "https://www.dt.co.kr/article/12087916"],
  ["일본 후생노동성 직업정보 job tag, 조향사", "https://shigoto.mhlw.go.jp/User/Occupation/Detail/419"],
  ["뉴스와이어, 드라마 속 이색 직업 조향사", "https://www.newswire.co.kr/newsRead.php?no=165222"],
];
