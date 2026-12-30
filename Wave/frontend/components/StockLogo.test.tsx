import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { StockLogo } from "./StockLogo";

afterEach(cleanup);

describe("StockLogo", () => {
  it("renders high-res offline local PNG logos with zero external HTTP requests", () => {
    const { container, rerender } = render(<StockLogo symbol="AAPL" size={48} />);
    const logo = container.querySelector(".stock-logo") as HTMLElement;
    expect(logo).toBeTruthy();
    expect(logo.getAttribute("aria-hidden")).toBe("true");
    expect(logo.style.width).toBe("48px");
    expect(logo.style.height).toBe("48px");

    const img = container.querySelector("img") as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.getAttribute("src")).toBe("/assets/logos/AAPL.png");
    expect(container.innerHTML).not.toContain("http");

    rerender(<StockLogo symbol="MSFT" size={48} />);
    const img2 = container.querySelector("img") as HTMLImageElement;
    expect(img2.getAttribute("src")).toBe("/assets/logos/MSFT.png");
  });

  it("normalizes casing and falls back cleanly for unbundled tickers", () => {
    const { container, rerender } = render(<StockLogo symbol=" googl " />);
    expect((container.querySelector("img") as HTMLImageElement).getAttribute("src")).toBe("/assets/logos/GOOGL.png");

    rerender(<StockLogo symbol="xyzq" color="#123456" />);
    expect(container.querySelector("img")).toBeNull();
    const fallback = container.querySelector(".stock-logo") as HTMLElement;
    expect(fallback.textContent).toBe("XYZQ");
    expect(fallback.style.backgroundColor).toBe("rgb(18, 52, 86)");
  });
});
