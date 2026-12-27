import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { StockLogo } from "./StockLogo";

afterEach(cleanup);

describe("StockLogo", () => {
  it("renders a zero-network SVG monogram emblem with no external image requests", () => {
    const { container, rerender } = render(<StockLogo symbol="AAPL" size={48} />);
    const logo = container.querySelector(".stock-logo") as HTMLElement;
    expect(logo).toBeTruthy();
    expect(logo.getAttribute("aria-hidden")).toBe("true");
    expect(logo.style.width).toBe("48px");
    expect(logo.style.height).toBe("48px");

    expect(container.querySelector("img")).toBeNull();
    expect(container.innerHTML).not.toContain("google.com");
    expect(container.innerHTML).not.toContain("http");
    expect(container.querySelector("svg")).toBeTruthy();
    expect(logo.textContent).toBe("AAPL");

    rerender(<StockLogo symbol="MSFT" size={48} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg")).toBeTruthy();
    expect(logo.textContent).toBe("MSFT");
  });

  it("normalizes casing and renders long or custom-colored tickers cleanly", () => {
    const { container } = render(<StockLogo symbol=" googl " color="#123456" />);
    const logo = container.querySelector(".stock-logo") as HTMLElement;
    expect(container.querySelector("img")).toBeNull();
    expect(logo.textContent).toBe("GOOGL");
    expect(logo.style.getPropertyValue("--stock-fallback")).toBe("#123456");
  });
});
