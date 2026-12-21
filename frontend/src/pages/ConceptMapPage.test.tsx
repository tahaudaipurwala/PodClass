import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConceptMapPage } from "./ConceptMapPage";
import { layoutMap } from "../map/layout";
import type { ConceptMap } from "../api/types";

const map: ConceptMap = {
  lessonId: "lsn_0123456789abcdef", title: "Photosynthesis",
  nodes: [
    { id: "c1", label: "Light", summary: "Energy from the sun." },
    { id: "c2", label: "Sugar", summary: "Food the plant makes." },
    { id: "c3", label: "Plant", summary: "Makes sugar." },
    { id: "c4", label: "Lonely idea", summary: "No links." },
  ],
  edges: [{ from: "c3", to: "c2", label: "makes" }, { from: "c1", to: "c3", label: "powers" }],
};

describe("layoutMap", () => {
  it("puts every idea somewhere, the best connected first, linked ideas in neighbouring rows, and is repeatable", () => {
    const a = layoutMap(map.nodes, map.edges);
    expect(a.placed).toHaveLength(4);
    const y = (id: string) => a.placed.find((p) => p.id === id)!.y;
    expect(y("c3")).toBeLessThan(y("c1"));       // the hub is the top row
    expect(y("c1")).toBe(y("c2"));               // its neighbours share the next row
    expect(y("c4")).toBeGreaterThan(y("c3"));    // an unlinked idea still appears
    expect(layoutMap(map.nodes, map.edges)).toEqual(a);
    for (const p of a.placed) expect(p.x - p.width / 2).toBeGreaterThanOrEqual(0);
  });
  it("copes with no links and with a loop", () => {
    expect(layoutMap(map.nodes, []).placed).toHaveLength(4);
    const loop = layoutMap(map.nodes.slice(0, 3), [{ from: "c1", to: "c2", label: "" }, { from: "c2", to: "c3", label: "" }, { from: "c3", to: "c1", label: "" }]);
    expect(loop.placed).toHaveLength(3);
  });
});

describe("ConceptMapPage", () => {
  it("draws the map, lists the links in words and shows a summary when an idea is chosen", async () => {
    const api = { getConceptMap: vi.fn(async () => map) };
    render(<ConceptMapPage api={api} lessonId="lsn_0123456789abcdef" />);
    expect(await screen.findByRole("button", { name: "Light" })).toBeInTheDocument();
    expect(screen.getAllByTestId("edge")).toHaveLength(2);
    expect(screen.getByText("Plant → makes → Sugar")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(screen.getByText("Energy from the sun.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Draw it again" }));
    expect(api.getConceptMap).toHaveBeenLastCalledWith("lsn_0123456789abcdef", true);
  });
  it("says plainly when the server refuses", async () => {
    render(<ConceptMapPage api={{ getConceptMap: vi.fn(async () => { throw new Error("Finish the lesson first"); }) }} lessonId="lsn_0123456789abcdef" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Finish the lesson first");
  });
});
