import type { ReactNode } from "react";

/** A browser window drawn in CSS from the theme tokens. Decorative: its content is a picture of the app, so the parent hides it from screen readers. */
export function SafariFrame({ url = "podclass.app", children }: { url?: string; children: ReactNode }) {
  return (
    <div className="safari">
      <div className="safari-bar">
        <span className="safari-dots"><i /><i /><i /></span>
        <span className="safari-url">{url}</span>
      </div>
      <div className="safari-body">{children}</div>
    </div>
  );
}

/** A phone with a Dynamic Island, drawn in CSS from the theme tokens. */
export function Iphone15ProFrame({ children }: { children: ReactNode }) {
  return (
    <div className="iphone">
      <span className="iphone-btn iphone-btn-l" /><span className="iphone-btn iphone-btn-r" />
      <div className="iphone-screen">
        <span className="iphone-island" />
        {children}
        <span className="iphone-home" />
      </div>
    </div>
  );
}
