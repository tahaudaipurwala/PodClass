import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ClaimsPage } from "./ClaimsPage";
import type { ClaimCheck } from "../api/types";

describe("ClaimsPage", () => {
  it("needs a text, sends text and source, and shows verdicts with their verified quotes", async () => {
    const result: ClaimCheck = { checkedAgainstSource: true, claims: [
      { claim: "It is 330 m tall", verdict: "supported", quote: "is 330 metres tall", note: "" },
      { claim: "It opened in 1900", verdict: "not_found", quote: "", note: "The quote it gave is not in the source." },
    ] };
    const api = { checkClaims: vi.fn(async () => result) };
    render(<ClaimsPage api={api} />);
    const button = screen.getByRole("button", { name: "Check the claims" });
    expect(button).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Text to check"), "The tower is 330 m tall.");
    await userEvent.type(screen.getByLabelText(/Source to check/), "The Eiffel Tower is 330 metres tall.");
    await userEvent.click(button);
    expect(api.checkClaims).toHaveBeenCalledWith("The tower is 330 m tall.", "The Eiffel Tower is 330 metres tall.", "en");
    expect(await screen.findByText(/Supported by your source/)).toBeInTheDocument();
    expect(screen.getByText("“is 330 metres tall”")).toBeInTheDocument();
    expect(screen.getByText(/Not found in your source/)).toBeInTheDocument();
    expect(screen.getByText(/not in the source/)).toBeInTheDocument();
  });
  it("says nothing is confirmed when there is no source, and shows server problems", async () => {
    const api = { checkClaims: vi.fn(async (): Promise<ClaimCheck> => ({ checkedAgainstSource: false, claims: [{ claim: "Water boils at 100 C", verdict: "unchecked", quote: "", note: "Depends on pressure." }] })) };
    render(<ClaimsPage api={api} />);
    await userEvent.type(screen.getByLabelText("Text to check"), "Water boils at 100 C");
    await userEvent.click(screen.getByRole("button", { name: "Check the claims" }));
    expect(await screen.findByRole("status")).toHaveTextContent("none of these is confirmed or refuted");
    api.checkClaims.mockRejectedValueOnce(new Error("The AI did not return a usable answer."));
    await userEvent.click(screen.getByRole("button", { name: "Check the claims" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("usable answer");
  });
});
