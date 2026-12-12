# Credit cards and limit increases

## Card products

Najma Bank offers seven credit cards. Every card needs a monthly salary of at least KWD 300. The minimum monthly payment is 8.33% of the balance. Use `list_products` for each card's benefits and maximum limit.

| Card | Maximum limit | Notes |
| --- | --- | --- |
| Najma Mastercard Titanium | KWD 1,500 | Entry card |
| Najma Mastercard Rose Gold | KWD 3,000 | For women only; free for life when spending KWD 2,500 a year |
| Najma Visa Platinum | KWD 3,000 | 6 lounge visits a year |
| Najma Mastercard Platinum | KWD 3,000 | 6 lounge visits a year, 0% installments at partner merchants |
| Najma Visa Signature | KWD 6,000 | 12 lounge visits a year |
| Najma Mastercard World | KWD 10,000 | 12 lounge visits a year |
| Najma Visa Infinite | KWD 20,000 | Top tier, unlimited lounge access |

## Limit increase rules

A customer may ask to raise the limit on an **active** credit card. Dormant or closed cards are not eligible. The `check_eligibility` tool applies these rules, and its decision is final for the assistant:

1. The customer's identification documents (KYC) must be valid. If they have expired, the customer must renew them at a branch first.
2. No open account may have overdue payments (days past due above zero).
3. The new limit must be higher than the current limit.
4. The new limit may not exceed 3 times the customer's monthly salary, or the maximum limit of the card product.
5. New limits up to KWD 3,000 can be requested directly by the assistant. New limits above KWD 3,000 that pass every other rule need approval from a credit officer.

## What the assistant should do

- **Eligible (decision "approve"):** open a `credit_limit_increase` service request with `create_request`, including the card's account number and the requested limit, and give the customer the reference number.
- **Needs a human (decision "refer_to_human"):** do not open the request yourself. Escalate with `escalate_to_human`, summarising the request, and tell the customer a credit officer will contact them.
- **Not eligible (decision "decline"):** do not open a request. Explain the reason in plain words and, where possible, what the customer can do (for example, renew their ID or settle overdue amounts).

## Lost, stolen and damaged cards

- Lost or stolen card: open a `card_block` request immediately, then offer a `card_replacement` request.
- Damaged card: open a `card_replacement` request. No block is needed.
- If the customer reports transactions they did not make, follow the fraud policy instead.
