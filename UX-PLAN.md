# Udhaar Khata mobile redesign plan

The shopkeeper's first task is usually to find a customer, record money or collect a balance. Keep Customers, Rush, Dashboard and Settings in their current order so existing users can still find them. Prototype the first three flows before changing the live interface.

## 1. Find a customer and record an entry

- Customers opens with a sticky name or phone search, recent customers and a compact sync indicator. Each row shows the name, last four phone digits and a plain-language balance such as “₹800 due” or “₹100 advance”. Put filters below search. Offer Add customer when there is no match.
- On the customer page, pin two labeled actions within thumb reach, “Gave credit” and “Received payment”. Open a numeric keypad with the customer name and current balance visible. Keep notes and voice optional.
- Preview the result before saving. For example, “₹800 due − ₹300 received = ₹500 due”. Disable repeated taps during save. Show the saved amount and new balance with a correction action. Distinguish “Saved on device” from “Synced”.
- Rush mode keeps the keypad accessible and resets the customer after each save to prevent entries on the wrong account.

## 2. Collect payment and share Hisaab

- Place “Show QR” beside the outstanding amount. Default to the balance, allow partial payment and display the payee, UPI ID and amount below a high-contrast QR. Missing UPI details lead directly to setup. Hide collection for settled or advance balances.
- Keep recording a payment separate from showing or sharing a QR. Require the shopkeeper to confirm receipt. Never mark a balance paid on QR display.
- Put WhatsApp reminder, share QR image and Hisaab PDF in one share sheet. Preview readable text without raw payment URIs. Offer image download if file sharing is unavailable.
- Preview a printable statement with shop and customer, date range, opening balance, dated credit and payment columns, running balance and final due. Keep the QR and payment details together on the last page.

## 3. Test before rollout

- Compare prototypes with the existing flow on a 360 px phone and desktop. Target three taps from a visible customer row to save, excluding number entry. Use 48 px touch targets, text alongside color and translated labels in every supported language.
- Ask five shopkeepers to record ₹100 credit, collect ₹40 and share the ₹60 statement without help. Target at least four independent completions and zero wrong-customer or reversed entries.
- Automate duplicate taps, offline save and reconnect, deployment during entry, long names, large amounts, and multi-page print. Verify a QR scan on a second phone. Roll out Customers and entry first, then collection and sharing, then dashboard simplification.
