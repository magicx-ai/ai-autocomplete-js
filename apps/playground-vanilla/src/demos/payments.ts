import type { OptionOverrides, SuggestionOption } from "@magicx-eng/ai-autocomplete-vanilla";
import { PAYMENT_CONTACTS } from "../paymentContacts";
import type { DemoConfig } from "./types";

const PAYMENT_ACCOUNTS: SuggestionOption[] = [
  { text: "Checking", icon: "🏦", is_tappable: true, kind: null },
  { text: "Savings", icon: "🏦", is_tappable: true, kind: null },
  { text: "Credit card", icon: "💳", is_tappable: true, kind: null },
  { text: "Joint account", icon: "🏦", is_tappable: true, kind: null },
];

const DEFAULT_VALUES: SuggestionOption[] = [
  { text: "$100", icon: "", is_tappable: true, kind: null },
  { text: "$500", icon: "", is_tappable: true, kind: null },
  { text: "$1000", icon: "", is_tappable: true, kind: null },
];

const PAYMENT_OPTION_OVERRIDES: OptionOverrides = {
  contact: () => PAYMENT_CONTACTS,
  account: () => PAYMENT_ACCOUNTS,
  value: (query) => {
    const digits = query.replace(/\D/g, "");
    if (!digits) return DEFAULT_VALUES;
    return [
      { text: `$${digits}`, icon: "", is_tappable: true, kind: null },
      { text: `$${digits}0`, icon: "", is_tappable: true, kind: null },
      { text: `$${digits}00`, icon: "", is_tappable: true, kind: null },
    ];
  },
};

/**
 * A payments flow whose contacts, accounts and amounts come from the app
 * (`optionOverrides`) rather than the server, with completed values masked.
 */
export const paymentsDemo: DemoConfig = {
  label: "Payments",
  optionOverrides: PAYMENT_OPTION_OVERRIDES,
  maskCompletedText: true,
};
