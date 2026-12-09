// 아이콘 클릭(또는 Alt+Q) → 현재 탭에 판서 오버레이를 켜거나 끕니다.
// activeTab 권한만 쓰므로 "모든 사이트 읽기" 같은 넓은 권한이 필요 없습니다.
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content.js"],
    });
  } catch (e) {
    // chrome:// 페이지, 웹스토어 등은 확장이 들어갈 수 없습니다.
    chrome.action.setBadgeText({ tabId: tab.id, text: "×" });
    chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: "#d33" });
    setTimeout(() => chrome.action.setBadgeText({ tabId: tab.id, text: "" }), 2000);
  }
});
