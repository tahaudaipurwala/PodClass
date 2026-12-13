import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PwaBar } from "./PwaBar";
import { canUseServiceWorker, registerServiceWorker } from "./registerServiceWorker";
import type { PwaState } from "./usePwa";
import { usePwa } from "./usePwa";

type Listener = (...a: unknown[]) => void;
class Emitter {
  private handlers = new Map<string, Listener[]>();
  addEventListener(type: string, fn: Listener) {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), fn]);
  }
  fire(type: string) {
    for (const fn of this.handlers.get(type) ?? []) fn();
  }
}

function fakeWorld(opts: { controller: boolean; waiting: boolean }) {
  const waitingWorker = { postMessage: vi.fn() };
  const installing = Object.assign(new Emitter(), { state: "installing" });
  const registration = Object.assign(new Emitter(), { waiting: opts.waiting ? waitingWorker : null, installing });
  const container = Object.assign(new Emitter(), {
    controller: opts.controller ? {} : null,
    register: vi.fn(() => Promise.resolve(registration)),
  });
  const reload = vi.fn();
  const win = { isSecureContext: true, navigator: { serviceWorker: container }, location: { reload } } as unknown as Window & typeof globalThis;
  return { win, container, registration, waitingWorker, installing, reload };
}

describe("registerServiceWorker", () => {
  it("is off in development, on insecure pages and in browsers without support", async () => {
    const w = fakeWorld({ controller: true, waiting: false });
    expect(await registerServiceWorker({ onUpdateReady: vi.fn() }, w.win, false)).toBe(false);
    expect(w.container.register).not.toHaveBeenCalled();
    expect(canUseServiceWorker({ isSecureContext: false, navigator: { serviceWorker: {} } as unknown as Navigator })).toBe(false);
    expect(canUseServiceWorker({ isSecureContext: true, navigator: {} as Navigator })).toBe(false);
  });

  it("does not call a first install an update", async () => {
    const w = fakeWorld({ controller: false, waiting: true });
    const onUpdateReady = vi.fn();
    expect(await registerServiceWorker({ onUpdateReady }, w.win, true)).toBe(true);
    expect(onUpdateReady).not.toHaveBeenCalled();
  });

  it("announces a waiting update and reloads exactly once when it takes over", async () => {
    const w = fakeWorld({ controller: true, waiting: true });
    const onUpdateReady = vi.fn();
    await registerServiceWorker({ onUpdateReady }, w.win, true);
    expect(onUpdateReady).toHaveBeenCalledTimes(1);
    onUpdateReady.mock.calls[0]?.[0].apply();
    expect(w.waitingWorker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(w.reload).not.toHaveBeenCalled(); // not before the new worker is in charge
    w.container.fire("controllerchange");
    w.container.fire("controllerchange");
    expect(w.reload).toHaveBeenCalledTimes(1);
  });

  it("announces an update that finishes installing later", async () => {
    const w = fakeWorld({ controller: true, waiting: false });
    const onUpdateReady = vi.fn();
    await registerServiceWorker({ onUpdateReady }, w.win, true);
    expect(onUpdateReady).not.toHaveBeenCalled();
    w.registration.fire("updatefound");
    w.installing.state = "installed";
    w.registration.waiting = { postMessage: vi.fn() } as never;
    w.installing.fire("statechange");
    expect(onUpdateReady).toHaveBeenCalledTimes(1);
  });

  it("returns false (and the app still works) when registration fails", async () => {
    const w = fakeWorld({ controller: true, waiting: false });
    w.container.register.mockRejectedValueOnce(new Error("blocked"));
    expect(await registerServiceWorker({ onUpdateReady: vi.fn() }, w.win, true)).toBe(false);
  });
});

describe("usePwa", () => {
  it("follows online/offline and offers install once", async () => {
    const { result } = renderHook(() => usePwa());
    expect(result.current.online).toBe(true);
    act(() => void window.dispatchEvent(new Event("offline")));
    expect(result.current.online).toBe(false);
    act(() => void window.dispatchEvent(new Event("online")));
    expect(result.current.online).toBe(true);

    const prompt = vi.fn(() => Promise.resolve());
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt, userChoice: Promise.resolve({ outcome: "accepted" }) });
    act(() => void window.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(true);
    expect(result.current.canInstall).toBe(true);
    await act(async () => {
      result.current.install();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(result.current.canInstall).toBe(false);
  });
});

describe("PwaBar", () => {
  const base: PwaState = { online: true, updateReady: false, applyUpdate: vi.fn(), canInstall: false, install: vi.fn() };
  it("is empty when there is nothing to say", () => {
    const { container } = render(<PwaBar pwa={base} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("says so when offline", () => {
    render(<PwaBar pwa={{ ...base, online: false }} />);
    expect(screen.getByRole("status")).toHaveTextContent("You are offline");
  });
  it("offers the update and the install", async () => {
    const applyUpdate = vi.fn();
    const install = vi.fn();
    render(<PwaBar pwa={{ ...base, updateReady: true, canInstall: true, applyUpdate, install }} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Reload to update" }));
    await user.click(screen.getByRole("button", { name: "Install PodClass on this device" }));
    expect(applyUpdate).toHaveBeenCalled();
    expect(install).toHaveBeenCalled();
  });
});
