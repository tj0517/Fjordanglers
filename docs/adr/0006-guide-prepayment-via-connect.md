# ADR-0006 — Guide prepayment via Stripe Connect; FA as the guide's agent

**Status:** accepted 2026-12-09 (tj). Partially supersedes ADR-0001.

## Context
Under ADR-0001 the angler's deposit is FA's fee only, and the angler pays the rest to
the guide directly. The payment model changes: the angler pays one link, and the deposit
is FA's fee plus a prepayment to the guide (e.g. 700 = 200 fee + 500 guide prepayment).
FA stays an agency acting in the name and on behalf of the guide. It does not buy the
guide's service and resell it. The open questions on the mechanism (O-60, O-61, O-62)
were resolved by tj on 2026-12-09.

## Decision
1. **Whose money.** FA's fee stays FA's revenue. The guide's prepayment is the guide's
   money. FA collects it as the guide's agent, under the agency agreement with the guide.
   The funds sit on the Stripe balance (Stripe is a licensed e-money institution) and
   never in FA's own bank account.
2. **Mechanism.** An ordinary Payment Link on FA's Stripe account. After payment, the
   webhook makes a Stripe transfer of the guide's part to the guide's Connect account.
   The guide covers the exact Stripe fee on the full amount, deducted from the guide's
   part (O-60).
3. **Timing and risk.** The guide receives the transfer right after payment and pays it
   out to their bank on the standard schedule (O-61). **Risk accepted by tj on
   2026-12-09:** if the guide cancels after the payout, the angler's refund is charged to
   FA's Stripe balance and FA is left with a claim against the guide.
4. **Amount.** The prepayment amount is entered manually when the link is created (O-62).
5. **Countries.** From a platform in Poland, transfers go only to accounts in the EEA,
   the UK, Switzerland, the US and Canada (Stripe cross-border payouts). Guides in Chile,
   Argentina and other countries outside this list stay on the old model: the deposit is
   FA's fee only, and the rest is paid to the guide on site.
6. **No payout account.** A guide without an active payout account gets an ordinary
   link, as today.

## Consequences
- ADR-0001 still holds for the agency model, for "not a marketplace" and for "no
  cancellation engine". This ADR replaces only its money flow (deposit = FA's fee only,
  no Connect).
- Connect is used only to transfer the guide's prepayment.
- The deposit refund policy (O-35) does not change. Point 3 is the only refund rule this
  ADR adds.
- Stripe settings, the guide's Connect account, the link and the transfer are built in
  FA-M.17–M.21. The agency annex to the guide contract, ToS §6 and the payment-page copy
  are FA-M.22.
