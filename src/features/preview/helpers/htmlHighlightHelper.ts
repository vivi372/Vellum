// .html 샌드박스 iframe(allow-scripts)용 경량 하이라이트 스크립트 및 postMessage 헬퍼

import type { PreviewHighlight } from "../types/preview";

export const VELLUM_HIGHLIGHT_MSG_TYPE = "VELLUM_HIGHLIGHT";

const HIGHLIGHT_RUNTIME_SCRIPT = `
<script data-vellum-highlight="true">
(function () {
  var MARK_ATTR = "data-vellum-hl-mark";
  function clearMarks() {
    var marks = document.querySelectorAll("mark[" + MARK_ATTR + "]");
    for (var i = 0; i < marks.length; i++) {
      var mark = marks[i];
      var parent = mark.parentNode;
      if (parent) {
        parent.replaceChild(document.createTextNode(mark.textContent || ""), mark);
        parent.normalize();
      }
    }
  }
  function applyQueryHighlight(query) {
    var trimmedQuery = query ? String(query).trim() : "";
    if (!trimmedQuery || !document.body) return;
    var lowerQuery = trimmedQuery.toLowerCase();
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    var firstMark = null;
    var nodes = [];
    var node;
    while ((node = walker.nextNode())) {
      if (node.parentElement && (node.parentElement.tagName === "SCRIPT" || node.parentElement.tagName === "STYLE")) continue;
      if (node.nodeValue && node.nodeValue.toLowerCase().indexOf(lowerQuery) !== -1) {
        nodes.push(node);
      }
    }
    for (var i = 0; i < nodes.length; i++) {
      var textNode = nodes[i];
      var text = textNode.nodeValue || "";
      var idx = text.toLowerCase().indexOf(lowerQuery);
      if (idx === -1 || !textNode.parentNode) continue;
      var before = document.createTextNode(text.slice(0, idx));
      var mark = document.createElement("mark");
      mark.setAttribute(MARK_ATTR, "true");
      mark.style.backgroundColor = "#fde047";
      mark.style.color = "#111827";
      mark.style.padding = "0 2px";
      mark.style.borderRadius = "2px";
      mark.textContent = text.slice(idx, idx + trimmedQuery.length);
      var after = document.createTextNode(text.slice(idx + trimmedQuery.length));
      var parent = textNode.parentNode;
      parent.replaceChild(after, textNode);
      parent.insertBefore(mark, after);
      parent.insertBefore(before, mark);
      if (!firstMark) firstMark = mark;
    }
    if (firstMark && typeof firstMark.scrollIntoView === "function") {
      firstMark.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }
  window.addEventListener("message", function (event) {
    if (!event.data || event.data.type !== "${VELLUM_HIGHLIGHT_MSG_TYPE}") return;
    clearMarks();
    var hl = event.data.highlight;
    if (hl && hl.query && String(hl.query).trim()) {
      applyQueryHighlight(String(hl.query).trim());
    }
  });
})();
</script>`;

/**
 * 원본 디스크 파일을 수정하지 않고 `iframe srcDoc` 문자열에만 경량 하이라이트 수신 스크립트를 주입합니다.
 */
export function injectHtmlHighlightScript(rawHtml: string): string {
  if (rawHtml.includes('data-vellum-highlight="true"')) {
    return rawHtml;
  }
  const bodyCloseIdx = rawHtml.lastIndexOf("</body>");
  if (bodyCloseIdx !== -1) {
    return (
      rawHtml.slice(0, bodyCloseIdx) +
      HIGHLIGHT_RUNTIME_SCRIPT +
      rawHtml.slice(bodyCloseIdx)
    );
  }
  return `${rawHtml}\n${HIGHLIGHT_RUNTIME_SCRIPT}`;
}

/**
 * 샌드박스 `iframe`에 하이라이트 적용 또는 해제(`undefined`) 메시지를 전송합니다.
 */
export function postHighlightToIframe(
  iframe: HTMLIFrameElement | null,
  highlight?: PreviewHighlight
): void {
  if (!iframe?.contentWindow) {
    return;
  }
  iframe.contentWindow.postMessage(
    {
      type: VELLUM_HIGHLIGHT_MSG_TYPE,
      highlight: highlight ?? null,
    },
    "*"
  );
}
