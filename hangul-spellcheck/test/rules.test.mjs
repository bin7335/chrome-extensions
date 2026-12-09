import test from "node:test";
import assert from "node:assert/strict";
import "../rules.js";

const { check, applyAll, neisBytes } = globalThis.HSRules;

test("연속 공백을 한 칸으로", () => assert.equal(applyAll("친구와  잘  지냄."), "친구와 잘 지냄."));
test("기호 중복 축약, 말줄임표는 유지", () => {
  assert.equal(applyAll("좋음!!"), "좋음!");
  assert.equal(applyAll("그리고..."), "그리고...");
  assert.equal(applyAll("했음.."), "했음.");
});
test("문장부호 앞 공백 제거", () => assert.equal(applyAll("성실함 ."), "성실함."));
test("문장부호 뒤 띄어쓰기 추가", () => assert.equal(applyAll("성실함.친구를 도움."), "성실함. 친구를 도움."));
test("기호 중복·앞 공백 뒤의 띄어쓰기 누락도 검사 목록에 표시", () => {
  const ids = check("지냄..성실함 .아버지").map((i) => i.rule);
  assert.equal(ids.filter((r) => r === "no-space-after-punct").length, 2);
  assert.equal(applyAll("지냄..성실함 .아버지"), "지냄. 성실함. 아버지");
});
test("소수점은 건드리지 않음", () => assert.equal(applyAll("3.5점"), "3.5점"));
test("줄 앞뒤 공백 제거", () => assert.equal(applyAll("  성실함.  \n 협력함."), "성실함.\n협력함."));
test("괄호 짝 오류는 표시만", () => {
  const issues = check("발표(5회 함.");
  assert.equal(issues.length, 1);
  assert.equal(issues[0].replacement, null);
  assert.equal(applyAll("발표(5회 함."), "발표(5회 함.");
});
test("문제없는 문장은 0건", () => assert.equal(check("친구를 배려하는 태도가 돋보임.").length, 0));
test("검사기 설명문 엔티티 해독(이중 인코딩 포함)", () => {
  const { decodeEntities, stripTags } = globalThis.HSRules;
  assert.equal(decodeEntities("&amp;apos;내지&amp;apos;"), "'내지'");
  assert.equal(decodeEntities("&#39;a&#x27; &lt;b&gt;"), "'a' <b>");
  assert.equal(stripTags("앞<br/>뒤 <b>굵게</b> &apos;x&apos;"), "앞\n뒤 굵게 'x'");
  assert.equal(decodeEntities("&unknown; 그대로"), "&unknown; 그대로");
});
test("나이스 바이트: 한글 3, ASCII 1, 엔터 1", () => {
  assert.equal(neisBytes("가A 1"), 3 + 1 + 1 + 1);
  assert.equal(neisBytes("가\n나"), 7);
  assert.equal(neisBytes("가\r\n나", 2), 8);
});
