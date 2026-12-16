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
  it("renders nav groups without demo badges or hardcoded demo counts", () => {
    render(
      <AppShell>
        <div>Page body</div>
      </AppShell>,
    );

    expect(screen.getAllByText("STORVA").length).toBeGreaterThan(0);
    expect(screen.queryByText("12")).not.toBeInTheDocument();
    expect(screen.queryByText("8 / 25 products")).not.toBeInTheDocument();
    expect(screen.getByText(/Workspace \//)).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Mobile tabs" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open STORVA AI Assistant" })).toBeInTheDocument();
  });

  it("opens quick-jump search results for routes and Gift Code dialog", () => {
    render(
      <AppShell>
        <div>Page body</div>
      </AppShell>,
    );

    const search = screen.getByLabelText("Search the dashboard");
    fireEvent.change(search, { target: { value: "Products" } });
    expect(screen.getAllByText("Products").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Ananya Iyer/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Gift Code" }));
    expect(screen.getByRole("heading", { name: "Redeem Gift Code" })).toBeInTheDocument();
  });

  it("opens the STORVA AI Assistant sheet without demo credit counts", () => {
    render(
      <AppShell>
        <div>Page body</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Open STORVA AI Assistant" }));
    expect(screen.getByText("STORVA AI Assistant")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open STORVA AI" })).toBeInTheDocument();
    expect(screen.queryByText(/42 AI credits left/)).not.toBeInTheDocument();
  });
});
