# Customer app — rate a purchase from the receipt QR

After a sale, the printed receipt (80mm and A4) carries a QR code. The
customer scans it in the app, rates the visit, and gets loyalty points if the
shop has set any. Each invoice can be rated once, only by its own customer.

Backend: Laravel 8 API at `/api/v1`. All endpoints below need the customer's
Sanctum token (`Authorization: Bearer <token>`), the same one used for
`/profile`.

---

## 1. Process

```
Sale saved in POS (customer has a phone number)
   │
Receipt printed with QR  →  https://<shop-domain>/rate/{invoice_reference}/{token}
   │
Customer opens app → Rate → scans QR
   │
POST /ratings/scan { code }      → show invoice + rating form
   │
POST /ratings { code, rating, … } → thank-you screen (+ points)
```

The receipt only carries a QR when the sale is to a registered customer with
a phone number, and the invoice has not been rated yet. Walk-in ("General
Customer") sales have no QR.

### Scanned with the phone camera instead of the app

The QR is a normal https link. Opening it in a browser shows a page that
tells the customer to install the app, log in, and scan again in the app.
If `MOBILE_APP_SCHEME` is set on the server (e.g. `moptic`), the page also
has an **Open M-Optic app** button linking to:

```
moptic://rate?code=<the full QR link, URL-encoded>
```

Handle that deep link by sending `code` to `POST /ratings/scan`.

---

## 2. What to send as `code`

Send the **raw text of the QR** — the full link. The server also accepts just
`{invoice_reference}/{token}`. Do not try to parse or validate it in the app;
the server checks the token.

---

## 3. `POST /ratings/scan`

Check a scanned code and get the invoice to show above the rating form.

Request:

```json
{ "code": "https://m-eyewear.com/rate/I2610271430151230042/087df025abf3fbd9" }
```

`200 OK`:

```json
{
  "invoice": {
    "reference": "I2610271430151230042",
    "date": "2026-10-27 14:30:15",
    "branch": "Toul Kork",
    "salesperson": "Sok Dara",
    "grand_total_usd": 120,
    "items": [{ "name": "Ray-Ban RB5154", "quantity": 1 }]
  },
  "reward_points": 10,
  "options": {
    "price_opinions": ["expensive", "fair", "cheap"],
    "heard_from": ["facebook", "tiktok", "telegram", "friend", "other"]
  }
}
```

`reward_points` is `0` when the shop gives no points — hide the points
message then.

---

## 4. `POST /ratings`

Submit the rating. Send the same `code` again.

| Field | Type | Required | Notes |
|---|---|---|---|
| `code` | string | yes | Raw QR text |
| `rating` | integer 1–5 | yes | Stars: how was the service |
| `price_opinion` | string | no | One of `options.price_opinions` |
| `heard_from` | string | no | How they found the shop; one of `options.heard_from` |
| `comment` | string ≤ 1000 | no | Free text |

The questions match the paper survey on the receipt:

| Field | Khmer question |
|---|---|
| `rating` | តើលោកអ្នកយល់យ៉ាងដូចម្តេចចំពោះសេវាកម្មក្នុងហាង? |
| `price_opinion` | តើលោកអ្នកយល់យ៉ាងណាដែរចំពោះតម្លៃទំនិញ? (ថ្លៃ / សមរម្យ / ថោក) |
| `heard_from` | តើលោកអ្នកអញ្ជើញមកហាងរបស់យើងតាមរយៈអ្វីដែរ? |
| `comment` | លោកអ្នកអាចបញ្ចេញមតិយោបល់ … |

`201 Created`:

```json
{
  "message": "Thank you for your rating!",
  "rating": {
    "id": 42,
    "invoice_reference": "I2610271430151230042",
    "branch": "Toul Kork",
    "rating": 5,
    "price_opinion": "fair",
    "heard_from": "tiktok",
    "comment": "Friendly staff",
    "points_awarded": 10,
    "created_at": "2026-10-27T14:35:02+07:00"
  },
  "points_awarded": 10,
  "loyalty_points": 130
}
```

`loyalty_points` is the customer's new balance — update the profile screen
without another request.

---

## 5. Errors (scan and submit)

Every error has a `reason` to switch on and a `message` you can show.

| HTTP | `reason` | When | Suggested app behaviour |
|---|---|---|---|
| 422 | `invalid_code` | Not an M-Optic receipt QR, or tampered | "This QR code is not valid" — let them scan again |
| 404 | `not_found` | Invoice voided/deleted, or a repayment receipt | "We couldn't find this purchase. Please ask the staff." |
| 403 | `not_your_invoice` | Invoice belongs to another customer | Tell them to log in with the phone number given at the store |
| 409 | `already_rated` | Invoice was rated before | Show the existing rating (in `rating`) as read-only |
| 403 | `not_customer` | Token is a staff token | — |
| 403 | `rating_disabled` | The shop has switched rating off in System Config | "Rating is not available right now" |
| 422 | (validation) | Bad `rating`, `price_opinion`, … | Laravel `errors` object |

`409` example:

```json
{
  "reason": "already_rated",
  "message": "You have already rated this purchase. Thank you!",
  "rating": { "id": 42, "rating": 5, "...": "..." }
}
```

Rate limits: `scan` 30/min, submit 10/min per customer (HTTP 429).

---

## 6. `GET /ratings`

The customer's own ratings, newest first, paginated (20 per page, Laravel
paginator: `data`, `current_page`, `last_page`, `total`, …). Each item has the
same shape as `rating` above.

---

## 7. App checklist

- [ ] "Rate" entry point with a QR scanner (camera permission prompt).
- [ ] Not logged in → log in first (OTP + PIN), then return to the scanner.
- [ ] Scan → `POST /ratings/scan` → invoice card + form (stars required,
      the rest optional).
- [ ] Submit → thank-you screen, show `points_awarded` when > 0, refresh points.
- [ ] Handle every `reason` in section 5.
- [ ] Optional: handle the `<scheme>://rate?code=…` deep link.
