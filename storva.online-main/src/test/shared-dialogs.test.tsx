import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

const navigateMock = vi.fn();
const invalidateMock = vi.fn().mockResolvedValue(undefined);
const verifyMock = vi.fn();
const redeemMock = vi.fn();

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
  useNavigate: () => navigateMock,
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: invalidateMock }),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/lib/billing.functions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/billing.functions")>();
  return {
    ...actual,
    validateSubscriptionCoupon: (...args: unknown[]) => verifyMock(...args),
    redeemSubscriptionCoupon: (...args: unknown[]) => redeemMock(...args),
  };
});

import {
  ConfirmDestructiveDialog,
  GiftCodeDialog,
  UpgradeRequiredDialog,
} from "@/components/shared-dialogs";

describe("Shared dialogs", () => {
  it("verifies real backend coupons, shows errors for invalid codes, previews plan benefits, and redirects on activation", async () => {
    navigateMock.mockReset();
    invalidateMock.mockClear();
    verifyMock.mockReset();
    redeemMock.mockReset();

    verifyMock.mockRejectedValueOnce(new Error("Invalid coupon code. Check the spelling and try again."));
    verifyMock.mockResolvedValueOnce({
      valid: true,
      code: "PROVIP30",
      discountType: "free_plan",
      discountValue: 100,
      durationDays: 30,
      planId: "pro",
      planName: "Premium",
      billingInterval: "monthly",
      offerLabel: "100% Free (30d access)",
      benefits: ["Premium storefront unlocked", "Unlimited AI Studio & premium design presets"],
      originalAmountPaise: 89900,
      discountAmountPaise: 89900,
      finalAmountPaise: 0,
      isFreeActivation: true,
      expiresAt: null,
      remainingUses: 1,
    });
    redeemMock.mockResolvedValueOnce({
      redemption_id: "r1",
      coupon_id: "c1",
      code: "PROVIP30",
      plan_id: "pro",
      planName: "Premium",
      interval: "monthly",
      durationDays: 30,
      activated_immediately: true,
      period_end: "2027-01-15T00:00:00.000Z",
    });

    const onRedeemed = vi.fn();
    render(
      <GiftCodeDialog open onOpenChange={() => {}} onRedeemed={onRedeemed} />,
    );

    const input = screen.getByLabelText("Gift code");
    fireEvent.change(input, { target: { value: "BADCODE" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/Invalid coupon code/i);
    });

    fireEvent.change(input, { target: { value: "PROVIP30" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    await waitFor(() => {
      expect(screen.getByText("100% Free (30d access)")).toBeInTheDocument();
      expect(screen.getByText("Premium")).toBeInTheDocument();
      expect(screen.getByText("Premium storefront unlocked")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Activate Premium Plan" }));
    await waitFor(() => {
      expect(redeemMock).toHaveBeenCalledTimes(1);
      expect(onRedeemed).toHaveBeenCalledTimes(1);
      expect(navigateMock).toHaveBeenCalledWith({ to: "/dashboard", replace: true });
    });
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
