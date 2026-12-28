import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AI_CHAIN, AiSetup, AiSetupNote } from "./AiSetup";

describe("AiSetup", () => {
  it("lists the services in order with Ollama last and required", () => {
    render(<AiSetup />);
    const items = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(AI_CHAIN[AI_CHAIN.length - 1]).toBe("Ollama");
    expect(items[0]).toContain("Groq");
    expect(items[items.length - 1]).toContain("Ollama");
    expect(screen.getByText(/Install Ollama \(required\)/)).toBeInTheDocument();
  });
  it("shows a short reminder on sign-up", () => {
    render(<AiSetupNote />);
    expect(screen.getByText(/ollama pull llama3.2/)).toBeInTheDocument();
  });
});
