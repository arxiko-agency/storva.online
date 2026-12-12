import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    children,
    ...props
  }: {
    to: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
  useRouterState: ({ select }: { select: (s: { location: { pathname: string } }) => string }) =>
    select({ location: { pathname: "/orders" } }),
}));

vi.mock("@/components/account", () => ({
  useAccount: () => ({
    user: { email: "ashraf@fieldandhearth.in" },
    signOut: vi.fn(),
  }),
}));

import { AppShell } from "@/components/app-shell";

describe("AppShell", () => {
  it("renders nav groups with Orders badge 12, Notifications badge 3, and Workspace breadcrumb", () => {
    render(
      <AppShell>
        <div>Page body</div>
      </AppShell>,
    );

    expect(screen.getAllByText("STORVA").length).toBeGreaterThan(0);
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getAllByText("3").length).toBeGreaterThan(0);
    expect(screen.getByText(/Workspace \//)).toBeInTheDocument();
    expect(screen.getByText("Free plan")).toBeInTheDocument();
    expect(screen.getByText("8 / 25 products")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open STORVA AI Assistant" })).toBeInTheDocument();
    expect(screen.getByAltText("STORVA AI Assistant")).toBeInTheDocument();
  });

  it("opens quick-jump search results and Gift Code dialog", () => {
    render(
      <AppShell>
        <div>Page body</div>
      </AppShell>,
    );

    const search = screen.getByLabelText("Search the dashboard");
    fireEvent.change(search, { target: { value: "Ananya" } });
    expect(screen.getByText("Order #1048 · Ananya Iyer")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Gift Code" }));
    expect(screen.getByRole("heading", { name: "Redeem Gift Code" })).toBeInTheDocument();
  });

  it("opens the STORVA AI Assistant sheet with locked Free plan prompt", () => {
    render(
      <AppShell>
        <div>Page body</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open STORVA AI Assistant" }));
    expect(screen.getByText("STORVA AI Assistant")).toBeInTheDocument();
    expect(screen.getByText("AI is locked on the Free plan")).toBeInTheDocument();
    expect(screen.getByText(/42 AI credits left/)).toBeInTheDocument();
  });
});
