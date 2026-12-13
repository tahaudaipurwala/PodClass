import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { ServerPage } from "../pages/ServerPage";
import { jsonResponse } from "../test/fakes";
import { SERVER_ADDRESS_KEY, getServerAddress, isNativeApp, normalizeServerAddress, setServerAddress, testServer } from "./serverAddress";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  window.location.hash = "";
  delete (window as unknown as { Capacitor?: unknown }).Capacitor;
});

describe("normalizeServerAddress", () => {
  it("accepts an https address, adds the scheme, keeps only the origin", () => {
    expect(normalizeServerAddress("https://pod.example.com")).toEqual({ ok: true, origin: "https://pod.example.com" });
    expect(normalizeServerAddress("  pod.example.com:8443/some/path?x=1#y ")).toEqual({ ok: true, origin: "https://pod.example.com:8443" });
    expect(normalizeServerAddress("https://POD.example.com/")).toEqual({ ok: true, origin: "https://pod.example.com" });
  });
  it("allows http only for the developer's own computer", () => {
    expect(normalizeServerAddress("http://localhost:8080")).toEqual({ ok: true, origin: "http://localhost:8080" });
    expect(normalizeServerAddress("http://127.0.0.1:8080").ok).toBe(true);
    expect(normalizeServerAddress("http://10.0.2.2:8080").ok).toBe(false); // use `adb reverse` and localhost instead
    const plain = normalizeServerAddress("http://pod.example.com");
    expect(plain.ok).toBe(false);
    expect(!plain.ok && plain.reason).toMatch(/https/);
    expect(normalizeServerAddress("http://192.168.1.20:8080").ok).toBe(false); // a LAN address is still plain text over Wi-Fi
  });
  it("refuses empty, other schemes, credentials and rubbish", () => {
    for (const bad of ["", "   ", "ftp://x.example", "javascript:alert(1)", "https://user:pw@x.example", "https://", "ht tp://x"]) {
      expect(normalizeServerAddress(bad).ok, bad).toBe(false);
    }
  });
});

describe("stored address", () => {
  it("round-trips and treats a damaged value as none", () => {
    expect(getServerAddress()).toBeNull();
    expect(setServerAddress("https://pod.example.com")).toBe(true);
    expect(getServerAddress()).toBe("https://pod.example.com");
    localStorage.setItem(SERVER_ADDRESS_KEY, "http://evil.example"); // would not pass today's rules
    expect(getServerAddress()).toBeNull();
  });
  it("survives storage that throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(getServerAddress(broken)).toBeNull();
    expect(setServerAddress("https://x.example", broken)).toBe(false);
  });
});

describe("isNativeApp", () => {
  it("is true only when the native shell says so", () => {
    expect(isNativeApp({})).toBe(false);
    expect(isNativeApp({ Capacitor: { isNativePlatform: () => false } })).toBe(false);
    expect(isNativeApp({ Capacitor: { isNativePlatform: () => true } })).toBe(true);
    expect(isNativeApp({ Capacitor: { isNativePlatform: () => { throw new Error("x"); } } })).toBe(false);
  });
});

describe("testServer", () => {
  it("accepts a PodClass health answer", async () => {
    const f = vi.fn(() => Promise.resolve(jsonResponse(200, { status: "ok" })));
    expect(await testServer("https://pod.example.com", f as unknown as typeof fetch)).toEqual({ ok: true });
    expect(f).toHaveBeenCalledWith("https://pod.example.com/api/v1/health", expect.objectContaining({ cache: "no-store" }));
  });
  it("explains a blocked or missing server, an error status and a wrong server", async () => {
    const down = await testServer("https://x", (() => Promise.reject(new TypeError("Failed to fetch"))) as typeof fetch);
    expect(!down.ok && down.message).toMatch(/PODCLASS_CORS_ORIGINS/);
    const err = await testServer("https://x", (() => Promise.resolve(jsonResponse(502, {}))) as typeof fetch);
    expect(!err.ok && err.message).toMatch(/502/);
    const other = await testServer("https://x", (() => Promise.resolve(jsonResponse(200, { hello: 1 }))) as typeof fetch);
    expect(!other.ok && other.message).toMatch(/not like PodClass/);
  });
  it("gives up after the timeout", async () => {
    const hang = ((_u: string, init: RequestInit) => new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("a", "AbortError"))))) as unknown as typeof fetch;
    const r = await testServer("https://x", hang, 20);
    expect(r.ok).toBe(false);
  });
});

describe("ServerPage", () => {
  it("refuses a bad address without asking the network", async () => {
    const test = vi.fn();
    render(<ServerPage onSaved={vi.fn()} testImpl={test} />);
    await userEvent.setup().type(screen.getByLabelText("Server address"), "http://pod.example.com");
    await userEvent.setup().click(screen.getByRole("button", { name: "Test and save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("https://");
    expect(test).not.toHaveBeenCalled();
  });
  it("saves only after the server answers", async () => {
    const onSaved = vi.fn();
    const test = vi.fn().mockResolvedValueOnce({ ok: false, message: "Could not reach the server." }).mockResolvedValueOnce({ ok: true });
    render(<ServerPage onSaved={onSaved} testImpl={test} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Server address"), "pod.example.com");
    await user.click(screen.getByRole("button", { name: "Test and save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not reach");
    expect(getServerAddress()).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Test and save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(getServerAddress()).toBe("https://pod.example.com");
  });
});

describe("App inside the mobile shell", () => {
  const nativeShell = () => ((window as unknown as { Capacitor: unknown }).Capacitor = { isNativePlatform: () => true });

  it("asks for the server first, with no lesson form behind it", () => {
    nativeShell();
    render(<App />);
    expect(screen.getByRole("heading", { name: "Connect to your PodClass server" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Turn your notes into a lesson" })).toBeNull();
  });

  it("sends every API call to the saved server", async () => {
    nativeShell();
    setServerAddress("https://pod.example.com");
    const fetchMock = vi.fn(() => Promise.resolve(jsonResponse(200, { items: [] })));
    vi.stubGlobal("fetch", fetchMock);
    window.location.hash = "#/library";
    render(<App />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    for (const call of fetchMock.mock.calls as unknown as Array<[string]>) expect(call[0].startsWith("https://pod.example.com/api/v1/")).toBe(true);
    expect(screen.getByRole("link", { name: "Server" })).toBeInTheDocument();
  });

  it("does not offer offline saving or a Server link in a browser", () => {
    render(<App />);
    expect(screen.queryByRole("link", { name: "Server" })).toBeNull();
  });
});
