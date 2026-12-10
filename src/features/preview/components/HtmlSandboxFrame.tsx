// .html 샌드박스 iframe(allow-scripts) 및 postMessage 하이라이트 연동 컴포넌트

import type React from "react";
import { useEffect, useMemo, useRef } from "react";
import {
  injectHtmlHighlightScript,
  postHighlightToIframe,
} from "../helpers/htmlHighlightHelper";
import type { PreviewHighlight } from "../types/preview";

const SCROLLBAR_STYLE = `<style>::-webkit-scrollbar{width:5px;height:5px}::-webkit-scrollbar-button{display:none;width:0;height:0}::-webkit-scrollbar-track{background:transparent}::-webkit-scrollbar-thumb{background:#D6D6D1}</style>`;

interface HtmlSandboxFrameProps {
  tabId: string;
  fileName: string;
  content: string;
  highlight?: PreviewHighlight;
  refreshVersion: number;
}

/**
 * `sandbox="allow-scripts"` iframe으로 HTML 문서를 렌더링하고 디스크 원본 수정 없이 하이라이트를 제어합니다.
 */
export const HtmlSandboxFrame: React.FC<HtmlSandboxFrameProps> = ({
  tabId,
  fileName,
  content,
  highlight,
  refreshVersion,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const srcDoc = useMemo(() => {
    const withScrollbar = content.includes("</head>")
      ? content.replace("</head>", `${SCROLLBAR_STYLE}</head>`)
      : content;
    return injectHtmlHighlightScript(withScrollbar);
  }, [content]);

  useEffect(() => {
    postHighlightToIframe(iframeRef.current, highlight);
  }, [highlight, srcDoc]);

  const handleIframeLoad = () => {
    postHighlightToIframe(iframeRef.current, highlight);
  };

  return (
    <iframe
      ref={iframeRef}
      key={`${tabId}-${refreshVersion}`}
      title={fileName}
      sandbox="allow-scripts"
      srcDoc={srcDoc}
      onLoad={handleIframeLoad}
      className="w-full h-full border-0 bg-[#FAFAF9]"
    />
  );
};
