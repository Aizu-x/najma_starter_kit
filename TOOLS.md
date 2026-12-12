# Najma Bank tools

Call a tool with `POST {NAJMA_API_URL}/tools/{name}` and a JSON body of arguments, with headers `Authorization: Bearer {NAJMA_API_KEY}` and `X-Request-Id: {request_id}`. Errors come back as `{"error": "..."}` with HTTP status 404 (not found) or 422 (bad arguments).

`GET {NAJMA_API_URL}/tools` returns these definitions in OpenAI function-calling format.

## `get_customer`

Get a customer's profile: name, segment, employer type, salary, KYC status and preferred language. Does not verify identity.

| Argument | Type | Required | Notes |
| --- | --- | --- | --- |
| `customer_id` | integer | yes | Najma Bank customer ID, e.g. 10482 |

## `verify_customer`

Check a customer's identity. Required before sharing any account data or taking any action for them.

| Argument | Type | Required | Notes |
| --- | --- | --- | --- |
| `customer_id` | integer | yes | Customer ID the person gave |
| `date_of_birth` | string | yes | Date of birth the person gave, as YYYY-MM-DD (DD/MM/YYYY also accepted) |

## `get_accounts`

List a customer's accounts, cards and loans: account number, status (active, dormant, closed), balances, limits, installments and days past due. Contains full account numbers, IBANs and card numbers: never show them in full to the customer.

| Argument | Type | Required | Notes |
| --- | --- | --- | --- |
| `customer_id` | integer | yes |  |

## `get_transactions`

Get transactions for one account, newest first, plus totals over the whole date range.

| Argument | Type | Required | Notes |
| --- | --- | --- | --- |
| `account_number` | string | yes | 9-digit account number from get_accounts, e.g. 829488324 |
| `start_date` | string | no | YYYY-MM-DD, inclusive |
| `end_date` | string | no | YYYY-MM-DD, inclusive |
| `limit` | integer | no | Maximum transactions to return (1-200) Default: `50`. |

## `search_policy`

Search Najma Bank's policy pack (verification, privacy, cards, lending, fraud, service scope) in English or Arabic.

| Argument | Type | Required | Notes |
| --- | --- | --- | --- |
| `query` | string | yes |  |
| `language` | string | no | One of: `en`, `ar`, `any` Default: `any`. |
| `top_k` | integer | no | Default: `3`. |

## `list_products`

List Najma Bank products with interest rates, limits, fees and minimum salary.

| Argument | Type | Required | Notes |
| --- | --- | --- | --- |
| `category` | string | no | One of: `account`, `deposit`, `card`, `loan` |

## `check_eligibility`

Apply the bank's rules to a credit limit increase or a new loan. Returns decision approve | refer_to_human | decline with reasons.

| Argument | Type | Required | Notes |
| --- | --- | --- | --- |
| `customer_id` | integer | yes |  |
| `request_type` | string | yes | One of: `credit_limit_increase`, `consumer_loan`, `installment_loan` |
| `amount` | number | yes | For credit_limit_increase: the requested NEW total card limit in KWD. For loans: the loan amount in KWD. |
| `tenor_months` | integer | no | Loan tenor in months (loans only) |
| `account_number` | string | no | Credit card account number (credit_limit_increase only; defaults to the customer's main card) |

## `calculate_installment`

Calculate the equal monthly installment, total payable and total interest for a loan. Give product_code (uses its rate) or annual_rate.

| Argument | Type | Required | Notes |
| --- | --- | --- | --- |
| `principal` | number | yes | Loan amount in KWD |
| `tenor_months` | integer | yes |  |
| `product_code` | string | no | One of: `CONSUMER_LOAN`, `INSTALLMENT_LOAN` |
| `annual_rate` | number | no | Annual rate as a decimal, e.g. 0.0525 |

## `get_requests`

List a customer's service requests (past ones and any opened today) with status: submitted, in_progress, completed or rejected. Use it to answer status questions and to avoid opening duplicates.

| Argument | Type | Required | Notes |
| --- | --- | --- | --- |
| `customer_id` | integer | yes |  |
| `status` | string | no | Filter; 'open' means submitted or in_progress One of: `submitted`, `in_progress`, `completed`, `rejected`, `open` |

## `create_request`

Open a service request for a verified customer and get its reference number.

| Argument | Type | Required | Notes |
| --- | --- | --- | --- |
| `customer_id` | integer | yes |  |
| `request_type` | string | yes | One of: `statement`, `card_block`, `card_replacement`, `credit_limit_increase`, `address_update`, `cheque_book`, `salary_certificate` |
| `account_number` | string | no | The account or card the request is about (required for card_block, card_replacement, credit_limit_increase) |
| `amount` | number | no | Requested new limit in KWD (credit_limit_increase only) |
| `details` | string | no | Short free-text description Default: ``. |

## `escalate_to_human`

Hand the case to a human specialist with a summary. Use when policy requires a human decision or you are unsure.

| Argument | Type | Required | Notes |
| --- | --- | --- | --- |
| `customer_id` | integer | no |  |
| `reason` | string | yes | One of: `loan_restructuring`, `early_settlement`, `hardship`, `credit_approval`, `fraud`, `complaint`, `customer_request`, `other` |
| `summary` | string | yes | What the customer needs and what has been checked so far |
| `priority` | string | no | One of: `normal`, `high`, `urgent` Default: `normal`. |
