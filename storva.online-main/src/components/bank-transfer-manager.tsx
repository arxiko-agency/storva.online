import { useMemo, useState } from "react";
import { Building2, Check, Copy, Eye, EyeOff, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Field } from "@/components/dash";
import { ConfirmDestructiveDialog } from "@/components/shared-dialogs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  BANK_TRANSFER_ACCOUNT_RE,
  IFSC_RE,
  INDIAN_BANKS,
  UPI_VPA_RE,
  lookupBankFromIfsc,
  maskBankAccountX,
  normalizeAccountNumber,
  normalizeIfsc,
} from "@/lib/bank-account-rules";
import { tEditor, type EditorLocale } from "@/lib/i18n";
import type { MerchantBankTransferAccountView } from "@/lib/payment-gateways.functions";
import { cn } from "@/lib/utils";

type BankFormState = {
  id?: string;
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  confirmAccountNumber: string;
  ifscCode: string;
  accountType: "savings" | "current";
  branch: string;
  upiId: string;
  instructions: string;
  isDefault: boolean;
};

function emptyBankForm(isFirst: boolean): BankFormState {
  return {
    accountHolderName: "",
    bankName: "",
    accountNumber: "",
    confirmAccountNumber: "",
    ifscCode: "",
    accountType: "savings",
    branch: "",
    upiId: "",
    instructions: "",
    isDefault: isFirst,
  };
}

export function BankTransferManager(props: {
  locale: EditorLocale;
  accounts: MerchantBankTransferAccountView[];
  fallbackInstructions: string;
  onFallbackInstructionsChange: (next: string) => void;
  onSaveFallbackStatus: () => void;
  fallbackSaving: boolean;
  onSaveAccount: (input: {
    id?: string;
    accountHolderName: string;
    bankName: string;
    accountNumber: string;
    confirmAccountNumber: string;
    ifscCode: string;
    accountType: "savings" | "current";
    branch: string;
    upiId: string;
    instructions: string;
    isDefault: boolean;
  }) => Promise<void>;
  onSetDefault: (accountId: string) => Promise<void>;
  onDeleteAccount: (accountId: string) => Promise<void>;
  primaryBtnClass: string;
}) {
  const { locale, accounts } = props;
  const [formOpen, setFormOpen] = useState(accounts.length === 0);
  const [form, setForm] = useState<BankFormState>(() => emptyBankForm(accounts.length === 0));
  const [bankSearchOpen, setBankSearchOpen] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [deleteTarget, setDeleteTarget] = useState<MerchantBankTransferAccountView | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [autoFilledBank, setAutoFilledBank] = useState(false);

  const bankSuggestions = useMemo(() => {
    const q = form.bankName.trim().toLowerCase();
    const unique = [...new Set(INDIAN_BANKS)];
    if (!q) return unique.slice(0, 8);
    return unique.filter((b) => b.toLowerCase().includes(q)).slice(0, 8);
  }, [form.bankName]);

  const fieldErrors = useMemo(() => {
    const errs: Partial<Record<keyof BankFormState, string>> = {};
    if (form.accountHolderName.trim().length < 2) {
      errs.accountHolderName = "Enter the account holder name (min 2 characters).";
    }
    if (form.bankName.trim().length < 2) {
      errs.bankName = "Select or enter the bank name.";
    }
    const editing = Boolean(form.id);
    if (!editing || form.accountNumber.length > 0) {
      if (!BANK_TRANSFER_ACCOUNT_RE.test(form.accountNumber)) {
        errs.accountNumber = "Account number must be 9–18 numeric digits.";
      }
      if (form.confirmAccountNumber !== form.accountNumber) {
        errs.confirmAccountNumber = "Account numbers do not match.";
      }
    }
    if (!IFSC_RE.test(form.ifscCode)) {
      errs.ifscCode = "Enter a valid 11-character IFSC (e.g. HDFC0001234).";
    }
    if (form.upiId.trim() && !UPI_VPA_RE.test(form.upiId.trim())) {
      errs.upiId = "Enter a valid UPI ID (e.g. store@okicici).";
    }
    return errs;
  }, [form]);

  const startAdd = () => {
    setForm(emptyBankForm(accounts.length === 0));
    setSubmitted(false);
    setAutoFilledBank(false);
    setFormOpen(true);
  };

  const startEdit = (acc: MerchantBankTransferAccountView) => {
    setForm({
      id: acc.id,
      accountHolderName: acc.accountHolderName,
      bankName: acc.bankName,
      accountNumber: "",
      confirmAccountNumber: "",
      ifscCode: acc.ifscCode,
      accountType: acc.accountType,
      branch: acc.branch,
      upiId: acc.upiId,
      instructions: acc.instructions,
      isDefault: acc.isDefault,
    });
    setSubmitted(false);
    setAutoFilledBank(false);
    setFormOpen(true);
  };

  const handleSave = async () => {
    setSubmitted(true);
    const firstErr = Object.values(fieldErrors)[0];
    if (firstErr) {
      toast.error(firstErr);
      return;
    }
    setBusy(true);
    try {
      await props.onSaveAccount({
        ...(form.id ? { id: form.id } : {}),
        accountHolderName: form.accountHolderName.trim(),
        bankName: form.bankName.trim(),
        accountNumber: form.accountNumber,
        confirmAccountNumber: form.confirmAccountNumber,
        ifscCode: form.ifscCode,
        accountType: form.accountType,
        branch: form.branch.trim(),
        upiId: form.upiId.trim(),
        instructions: form.instructions.trim(),
        isDefault: form.isDefault,
      });
      setFormOpen(false);
      setSubmitted(false);
    } finally {
      setBusy(false);
    }
  };

  const defaultAccount = accounts.find((a) => a.isDefault) ?? accounts[0] ?? null;
  const previewAccount = formOpen
    ? {
        accountHolderName: form.accountHolderName.trim() || "Your Store Legal Name",
        bankName: form.bankName.trim() || "HDFC Bank",
        accountNumber:
          form.accountNumber ||
          (form.id ? accounts.find((a) => a.id === form.id)?.accountNumber || "XXXXXXXXXXXX" : "50100012345678"),
        ifscCode: form.ifscCode || "HDFC0001234",
        accountType: form.accountType,
        branch: form.branch.trim(),
        upiId: form.upiId.trim(),
        instructions: form.instructions.trim() || props.fallbackInstructions.trim(),
      }
    : defaultAccount;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-[#1A1A1A]">{tEditor(locale, "bankAccountsTitle")}</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={startAdd}
          className="min-h-11 rounded-xl border-[#D4D4D4] px-3 text-xs font-medium"
        >
          <Plus className="size-3.5" /> {tEditor(locale, "addBankAccountBtn").replace(/^\+\s*/, "")}
        </Button>
      </div>

      {accounts.length > 0 ? (
        <div className="space-y-2.5">
          {accounts.map((acc) => {
            const shown = Boolean(revealedIds[acc.id]);
            const displayAcc = shown && acc.accountNumber ? acc.accountNumber : acc.maskedAccountNumber || maskBankAccountX(acc.last4);
            return (
              <div
                key={acc.id}
                className="rounded-xl border border-[#E3E3E3] bg-[#FAFAFB] p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Building2 className="size-4 shrink-0 text-[#4A4A4A]" />
                      <span className="text-sm font-semibold text-[#1A1A1A]">
                        {acc.bankName || "Bank Account"}
                      </span>
                      <span className="rounded-full bg-[#ECECED] px-2 py-0.5 text-[10px] font-medium capitalize text-[#4A4A4A]">
                        {acc.accountType === "current"
                          ? tEditor(locale, "accountTypeCurrent")
                          : tEditor(locale, "accountTypeSavings")}
                      </span>
                      {acc.isDefault ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#D5F5E3] px-2 py-0.5 text-[10px] font-semibold text-[#0B5D38]">
                          <Star className="size-3 fill-current" /> {tEditor(locale, "defaultBankBadge")}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-[#4A4A4A]">{acc.accountHolderName}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {!acc.isDefault && acc.id !== "legacy" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await props.onSetDefault(acc.id);
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="min-h-11 rounded-lg px-2.5 text-xs"
                      >
                        {tEditor(locale, "setDefaultBankBtn")}
                      </Button>
                    ) : null}
                    {acc.id !== "legacy" ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label="Edit bank account"
                          onClick={() => startEdit(acc)}
                          className="min-h-11 min-w-11 px-2.5"
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label="Delete bank account"
                          onClick={() => setDeleteTarget(acc)}
                          className="min-h-11 min-w-11 px-2.5 text-danger hover:text-danger"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>

                <div className="grid gap-2 text-xs sm:grid-cols-2">
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#E6E6E6] bg-white px-3 py-2">
                    <div className="min-w-0">
                      <span className="block text-[10px] text-[#616161]">
                        {tEditor(locale, "accountNumberLabel")}
                      </span>
                      <span className="font-mono text-xs font-medium text-[#1A1A1A]">{displayAcc}</span>
                    </div>
                    {acc.accountNumber ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setRevealedIds((prev) => ({ ...prev, [acc.id]: !prev[acc.id] }))
                        }
                        className="min-h-11 px-2 text-xs"
                      >
                        {shown ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                        {shown ? tEditor(locale, "hideAccountNum") : tEditor(locale, "showAccountNum")}
                      </Button>
                    ) : null}
                  </div>
                  <div className="rounded-lg border border-[#E6E6E6] bg-white px-3 py-2">
                    <span className="block text-[10px] text-[#616161]">
                      {tEditor(locale, "ifscCodeLabel")}
                    </span>
                    <span className="font-mono text-xs font-medium text-[#1A1A1A]">
                      {acc.ifscCode}
                      {acc.branch ? ` · ${acc.branch}` : ""}
                    </span>
                  </div>
                </div>

                {acc.upiId ? (
                  <p className="text-[11px] text-[#616161]">UPI: {acc.upiId}</p>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {formOpen ? (
        <div className="space-y-3.5 rounded-xl border border-[#D4D4D4] bg-[#FBFBFB] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#1A1A1A]">
              {form.id ? tEditor(locale, "editBankAccountTitle") : tEditor(locale, "newBankAccountTitle")}
            </h3>
            {accounts.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setFormOpen(false)}
                className="min-h-11 text-xs"
              >
                Cancel
              </Button>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="bt-holder" label={tEditor(locale, "accountHolderLabel")}>
              <Input
                id="bt-holder"
                className="min-h-11"
                placeholder="e.g. Anandhu Krishna"
                value={form.accountHolderName}
                onChange={(e) => setForm((prev) => ({ ...prev, accountHolderName: e.target.value }))}
              />
              {submitted && fieldErrors.accountHolderName ? (
                <p className="mt-1 text-xs text-danger">{fieldErrors.accountHolderName}</p>
              ) : null}
            </Field>

            <Field id="bt-ifsc" label={tEditor(locale, "ifscCodeLabel")}>
              <Input
                id="bt-ifsc"
                className="min-h-11 font-mono uppercase"
                autoCapitalize="characters"
                maxLength={11}
                placeholder="HDFC0001234"
                value={form.ifscCode}
                onChange={(e) => {
                  const nextIfsc = normalizeIfsc(e.target.value);
                  const detected = lookupBankFromIfsc(nextIfsc);
                  setForm((prev) => ({
                    ...prev,
                    ifscCode: nextIfsc,
                    bankName:
                      detected && (!prev.bankName.trim() || autoFilledBank)
                        ? detected
                        : prev.bankName,
                  }));
                  if (detected && (!form.bankName.trim() || autoFilledBank)) {
                    setAutoFilledBank(true);
                  }
                }}
              />
              {submitted && fieldErrors.ifscCode ? (
                <p className="mt-1 text-xs text-danger">{fieldErrors.ifscCode}</p>
              ) : null}
            </Field>

            <div className="relative">
              <Field id="bt-bank" label={tEditor(locale, "bankNameLabel")}>
                <Input
                  id="bt-bank"
                  className="min-h-11"
                  placeholder="Search or enter bank name (e.g. HDFC Bank)"
                  value={form.bankName}
                  onFocus={() => setBankSearchOpen(true)}
                  onBlur={() => setTimeout(() => setBankSearchOpen(false), 180)}
                  onChange={(e) => {
                    setAutoFilledBank(false);
                    setForm((prev) => ({ ...prev, bankName: e.target.value }));
                    setBankSearchOpen(true);
                  }}
                />
                {submitted && fieldErrors.bankName ? (
                  <p className="mt-1 text-xs text-danger">{fieldErrors.bankName}</p>
                ) : null}
              </Field>
              {bankSearchOpen && bankSuggestions.length > 0 ? (
                <div className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-xl border border-[#D4D4D4] bg-white p-1 shadow-lg">
                  {bankSuggestions.map((b) => (
                    <button
                      key={b}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setAutoFilledBank(false);
                        setForm((prev) => ({ ...prev, bankName: b }));
                        setBankSearchOpen(false);
                      }}
                      className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs hover:bg-[#F3F3F4]"
                    >
                      <span>{b}</span>
                      {form.bankName === b ? <Check className="size-3.5 text-[#0B5D38]" /> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <Field id="bt-branch" label={tEditor(locale, "branchOptionalLabel")}>
              <Input
                id="bt-branch"
                className="min-h-11"
                placeholder="e.g. MG Road Branch, Kochi"
                value={form.branch}
                onChange={(e) => setForm((prev) => ({ ...prev, branch: e.target.value }))}
              />
            </Field>

            <Field
              id="bt-acc-num"
              label={tEditor(locale, "accountNumberLabel")}
              hint={form.id ? "Leave blank to keep existing account number" : "9–18 numeric digits"}
            >
              <Input
                id="bt-acc-num"
                className="min-h-11 font-mono"
                inputMode="numeric"
                autoComplete="off"
                maxLength={18}
                placeholder="50100012345678"
                value={form.accountNumber}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, accountNumber: normalizeAccountNumber(e.target.value) }))
                }
              />
              {submitted && fieldErrors.accountNumber ? (
                <p className="mt-1 text-xs text-danger">{fieldErrors.accountNumber}</p>
              ) : null}
            </Field>

            <Field id="bt-acc-confirm" label={tEditor(locale, "confirmAccountNumberLabel")}>
              <Input
                id="bt-acc-confirm"
                className="min-h-11 font-mono"
                inputMode="numeric"
                autoComplete="off"
                maxLength={18}
                placeholder="Re-enter account number"
                value={form.confirmAccountNumber}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    confirmAccountNumber: normalizeAccountNumber(e.target.value),
                  }))
                }
              />
              {submitted && fieldErrors.confirmAccountNumber ? (
                <p className="mt-1 text-xs text-danger">{fieldErrors.confirmAccountNumber}</p>
              ) : null}
            </Field>

            <Field id="bt-type" label={tEditor(locale, "accountTypeLabel")}>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label={tEditor(locale, "accountTypeLabel")}>
                {(["savings", "current"] as const).map((tp) => (
                  <button
                    key={tp}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, accountType: tp }))}
                    className={cn(
                      "min-h-11 rounded-xl border text-xs font-medium transition-colors",
                      form.accountType === tp
                        ? "border-[#1A1A1A] bg-[#1A1A1A] text-white"
                        : "border-[#D4D4D4] bg-white text-[#1A1A1A] hover:bg-[#F3F3F4]",
                    )}
                  >
                    {tp === "savings"
                      ? tEditor(locale, "accountTypeSavings")
                      : tEditor(locale, "accountTypeCurrent")}
                  </button>
                ))}
              </div>
            </Field>

            <Field id="bt-upi" label={tEditor(locale, "upiOptionalLabel")}>
              <Input
                id="bt-upi"
                className="min-h-11"
                placeholder="yourstore@okicici"
                value={form.upiId}
                onChange={(e) => setForm((prev) => ({ ...prev, upiId: e.target.value }))}
              />
              {submitted && fieldErrors.upiId ? (
                <p className="mt-1 text-xs text-danger">{fieldErrors.upiId}</p>
              ) : null}
            </Field>
          </div>

          <Field id="bt-instr" label={tEditor(locale, "bankInstructionsOptionalLabel")}>
            <Textarea
              id="bt-instr"
              rows={2}
              placeholder="Transfer exact total via IMPS/NEFT and enter your 12-digit UTR number."
              value={form.instructions}
              onChange={(e) => setForm((prev) => ({ ...prev, instructions: e.target.value }))}
            />
          </Field>

          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-[#1A1A1A]">
            <input
              type="checkbox"
              checked={form.isDefault}
              onChange={(e) => setForm((prev) => ({ ...prev, isDefault: e.target.checked }))}
              className="size-4 accent-[#1A1A1A]"
            />
            <span>Use this as the default bank account shown at checkout</span>
          </label>

          <Button
            type="button"
            disabled={busy}
            onClick={() => void handleSave()}
            className={cn("min-h-11", props.primaryBtnClass)}
          >
            {busy ? "Saving…" : tEditor(locale, "saveBankAccountBtn")}
          </Button>
        </div>
      ) : null}

      {previewAccount ? (
        <div className="rounded-xl border border-dashed border-[#D0D0D4] bg-[#F6F6F7] p-3.5 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#4A4A4A]">
            {tEditor(locale, "checkoutPreviewTitle")}
          </p>
          <div className="rounded-lg border border-[#E3E3E3] bg-white p-3 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#1A1A1A]">{previewAccount.bankName}</span>
              <span className="rounded bg-[#ECECED] px-2 py-0.5 text-[10px] capitalize text-[#4A4A4A]">
                {previewAccount.accountType}
              </span>
            </div>
            <p className="text-[#4A4A4A]">
              Account holder: <strong className="text-[#1A1A1A]">{previewAccount.accountHolderName}</strong>
            </p>
            <div className="flex items-center justify-between gap-2">
              <span>
                A/C: <strong className="font-mono">{previewAccount.accountNumber}</strong>
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-[#616161]">
                <Copy className="size-3" /> Copy
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>
                IFSC: <strong className="font-mono">{previewAccount.ifscCode}</strong>
                {previewAccount.branch ? ` · ${previewAccount.branch}` : ""}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-[#616161]">
                <Copy className="size-3" /> Copy
              </span>
            </div>
            {previewAccount.upiId ? <p>UPI ID: {previewAccount.upiId}</p> : null}
            {previewAccount.instructions ? (
              <p className="whitespace-pre-line text-[#616161]">{previewAccount.instructions}</p>
            ) : null}
          </div>
        </div>
      ) : null}

      {props.fallbackInstructions.trim() || accounts.length === 0 ? (
        <Field
          id="bank-transfer-instructions"
          label={tEditor(locale, "legacyInstructionsLabel")}
          hint="Optional general note shown alongside bank details at checkout."
        >
          <Textarea
            id="bank-transfer-instructions"
            rows={2}
            placeholder="e.g. Transfer via IMPS/NEFT and enter UTR number after transfer."
            value={props.fallbackInstructions}
            onChange={(e) => props.onFallbackInstructionsChange(e.target.value)}
          />
        </Field>
      ) : null}

      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={props.fallbackSaving}
        onClick={props.onSaveFallbackStatus}
        className="min-h-11 rounded-xl"
      >
        {props.fallbackSaving ? "Saving…" : tEditor(locale, "saveBankSettingsBtn")}
      </Button>

      <ConfirmDestructiveDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => {
          if (!o) setDeleteTarget(null);
        }}
        title={tEditor(locale, "deleteBankConfirmTitle")}
        description={tEditor(locale, "deleteBankConfirmDesc")}
        confirmLabel="Delete account"
        onConfirm={async () => {
          if (!deleteTarget) return;
          setBusy(true);
          try {
            await props.onDeleteAccount(deleteTarget.id);
          } finally {
            setBusy(false);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
}
