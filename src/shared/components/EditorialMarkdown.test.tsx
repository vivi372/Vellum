import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { EditorialMarkdown } from "./EditorialMarkdown";

describe("EditorialMarkdown", () => {
  it("순서 목록(1., 2.) 하위의 들여쓰기 비순서 목록(-)을 번호가 아닌 중첩 ul로 렌더링한다", () => {
    const md = [
      "1. 첫 번째 단계",
      "2. 두 번째 단계",
      "   - (참고: 보조 항목 A)",
      "   - (참고: 보조 항목 B)",
    ].join("\n");

    const { container } = render(<EditorialMarkdown content={md} />);
    const ols = container.querySelectorAll("ol");
    const uls = container.querySelectorAll("ul");

    expect(ols).toHaveLength(1);
    expect(uls).toHaveLength(1);
    expect(ols[0]?.querySelectorAll(":scope > li")).toHaveLength(2);
    expect(uls[0]?.querySelectorAll(":scope > li")).toHaveLength(2);
  });
});
