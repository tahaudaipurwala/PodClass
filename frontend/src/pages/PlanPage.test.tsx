import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PlanPage } from "./PlanPage";

const a = { id: "lsn_aaaaaaaaaaaaaaaa", status: "completed", title: "Ohm", language: "en", level: "school", created_at: 0, segment_count: 4 };
const b = { id: "lsn_bbbbbbbbbbbbbbbb", status: "completed", title: "Newton", language: "en", level: "school", created_at: 0, segment_count: 2 };
const api = (list: unknown[] = [a, b, { ...a, id: "lsn_cccccccccccccccc", title: "Unfinished", status: "generating" }]) => ({ listLessons: vi.fn().mockResolvedValue(list) }) as never;

describe("PlanPage", () => {
  it("makes a plan from chosen lessons, shows today, saves ticks", async () => {
    const save = vi.fn();
    render(<PlanPage api={api()} today="2026-12-22" initial={null} save={save} />);
    expect(await screen.findByLabelText(/Ohm/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Unfinished/)).toBeNull(); // only finished lessons
    await userEvent.type(screen.getByLabelText("Exam date"), "2026-12-30");
    await userEvent.click(screen.getByLabelText(/Ohm/));
    await userEvent.click(screen.getByRole("button", { name: "Make my plan" }));
    const today = screen.getByRole("heading", { name: "Today" }).nextElementSibling!.nextElementSibling as HTMLElement;
    expect(within(today).getByText("Ohm")).toBeInTheDocument();
    expect(save).toHaveBeenCalledTimes(1);
    await userEvent.click(within(today).getByRole("checkbox"));
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ done: [`study:${a.id}`] }));
    expect(screen.getByRole("status", { name: "" })).toHaveTextContent("1 of");
  });
  it("explains a bad form instead of making a plan", async () => {
    render(<PlanPage api={api()} today="2026-12-22" initial={null} save={vi.fn()} />);
    await screen.findByLabelText(/Ohm/);
    await userEvent.click(screen.getByRole("button", { name: "Make my plan" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/valid exam date/);
  });
  it("an exam date that has passed asks for a new one", async () => {
    render(<PlanPage api={api()} today="2027-02-01" initial={{ examDate: "2027-01-01", minutesPerDay: 30, lessons: [{ id: a.id, title: "Ohm", minutes: 20 }], createdOn: "2026-12-01", done: [] }} save={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/has passed/);
  });
  it("a plan made earlier keeps its days: yesterday's undone study is listed as not done yet", async () => {
    render(<PlanPage api={api()} today="2026-12-23" initial={{ examDate: "2026-12-30", minutesPerDay: 60, lessons: [{ id: a.id, title: "Ohm", minutes: 20 }], createdOn: "2026-12-22", done: [] }} save={vi.fn()} />);
    expect(await screen.findByText("Not done yet from earlier days")).toBeInTheDocument();
    expect(screen.getAllByText(/Study:/).length).toBeGreaterThan(0);
  });
  it("says so when nothing fits", async () => {
    render(<PlanPage api={api()} today="2026-12-22" initial={{ examDate: "2026-12-24", minutesPerDay: 20, lessons: [{ id: a.id, title: "Ohm", minutes: 20 }, { id: b.id, title: "Newton", minutes: 20 }, { id: "lsn_dddddddddddddddd", title: "Third", minutes: 20 }], createdOn: "2026-12-22", done: [] }} save={vi.fn()} />);
    expect(await screen.findByText(/Not everything fits/)).toBeInTheDocument();
  });
});
