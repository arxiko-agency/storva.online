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
}));

import {
  ConfirmDestructiveDialog,
  GiftCodeDialog,
  UpgradeRequiredDialog,
} from "@/components/shared-dialogs";

describe("Shared dialogs", () => {
  it("verifies a gift code, shows preview card, and shows error on invalid code", () => {
    const onRedeemed = vi.fn();
    render(
      <GiftCodeDialog open onOpenChange={() => {}} onRedeemed={onRedeemed} />,
    );

    const input = screen.getByLabelText("Gift code");
    fireEvent.change(input, { target: { value: "BADCODE" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/not found/i);

    fireEvent.change(input, { target: { value: "STORVA30" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(screen.getByText("Free activation")).toBeInTheDocument();
    expect(screen.getByText("Growth")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Redeem" }));
    expect(onRedeemed).toHaveBeenCalledTimes(1);
  });

  it("renders ConfirmDestructiveDialog with optional reason and red confirm", () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmDestructiveDialog
        open
        onOpenChange={() => {}}
        title="Cancel order #1048?"
        description="Provide a reason."
        confirmLabel="Confirm cancel"
        showReason
        onConfirm={onConfirm}
      />,
    );

    fireEvent.change(screen.getByLabelText("Reason"), {
      target: { value: "Customer asked" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm cancel" }));
    expect(onConfirm).toHaveBeenCalledWith("Customer asked");
  });

  it("renders UpgradeRequiredDialog with View plans link", () => {
    render(<UpgradeRequiredDialog open onOpenChange={() => {}} feature="AI Design" />);
    expect(screen.getByText(/Upgrade to unlock AI Design/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View plans" })).toHaveAttribute("href", "/billing");
  });
});
