# INZEMT Ecommerce Store

A React/Vite storefront with an Express API, MongoDB Atlas products and orders, Cloudinary image storage, and Razorpay checkout.

## Run locally

1. In `backend-inzemt`, install dependencies and copy `.env.example` to `.env`.
2. Set MongoDB, JWT, Razorpay **test** credentials, Cloudinary values, and SMTP email credentials in `backend-inzemt/.env`. Email is required for account OTPs and phone-change codes. Keep API secrets on the backend; do not add them to any `VITE_*` variable.
3. In `frontend-inzemt`, install dependencies. Leave `VITE_API_URL` blank locally to use the Vite `/api` proxy. For the Cloudflare production build, set `VITE_API_URL` to the public Render backend origin (for example, `https://<your-service>.onrender.com`). The value may include a trailing `/api`; the frontend normalizes it so API paths are not duplicated.
4. Start the backend with `npm run dev` from `backend-inzemt`, then start the frontend with `npm run dev` from `frontend-inzemt`.

## Production API configuration

Set `VITE_API_URL=https://ecommerce-inzemt.onrender.com` in Cloudflare's frontend build environment; it is a public API address, not a secret. The backend allows the production storefront origin `https://ecommerce-inzemt.inzemtsupport.workers.dev` and any additional exact origins listed in Render's `CORS_ORIGINS`. Set `STORE_FRONTEND_URL` to that storefront origin for customer links in emails. Keep MongoDB, Cloudinary API, Razorpay, JWT, and SMTP credentials exclusively in Render backend environment variables.

## Product images and Cloudinary

Cloudinary folders used by the app:

- `inzemt/products` — product photos uploaded from the admin panel.
- `inzemt/site` — homepage, ingredients, and brand images.
- `inzemt/profiles` — customer profile photos.

The existing website images are already synchronized to the configured Cloudinary account. The public URL map is `cloudinary-image-manifest.json`; the frontend imports the generated `frontend-inzemt/src/data/cloudinaryImages.js` file.

To synchronize changed source images, run from `backend-inzemt`:

```sh
npm run cloudinary:sync-images
```

The sync hashes each file and reuses its Cloudinary asset when the same file is synchronized again. It keeps the homepage and About hero on one existing image URL shared with the current Neem product, so no extra hero copy is uploaded.

To add or replace a product image, sign in as admin, open **Products & inventory**, choose the image file, and save. The backend accepts JPEG, PNG, WebP, or AVIF up to 5 MB, uploads it using server-side Cloudinary credentials, and saves the returned HTTPS URL in that product's MongoDB `imageUrl`. Identical image bytes are reused, so uploading the same file again does not create another stored copy. The React product cards read the saved product record; there is no per-product HTML file to edit.

Editing stock or details without selecting a new image keeps the current photo. Replacing a photo uploads the new file and changes the product URL; existing order records keep their purchase-time image URL.

The UPI QR, favicon, and small UI icons remain local static assets. They are not product photos and do not need Cloudinary delivery.

Customer name, contact details, address, and Cloudinary profile-image URL live on the existing MongoDB Atlas `User` document. Profile-image bytes are uploaded to `inzemt/profiles`; customer order queries are filtered by that user's ID.

An Indian mobile number is required for checkout and uniquely claimed on the same `User` document. Adding or changing it requires a one-time code sent to the account's verified email; the number is saved only after that code is checked. Codes expire after 10 minutes, allow five attempts, and have a resend cooldown. No phone/SMS provider is used. The delivery phone is copied into each order when that order is created, so later profile edits affect future orders only. Profile number changes are held while an order is shipping, shipped, or out for delivery; they are allowed again after delivery.

## Existing product image migration

`npm run cloudinary:migrate-products` prints the exact legacy product image matches it would update. Add `-- --apply` to update only those product records' `imageUrl` fields. It does not change prices, stock, users, or orders. This migration has already been applied to the four INZEMT soap products in the configured database.

## Payment and fulfilment

Checkout creates a local pending-payment record and a Razorpay order using prices and stock read from MongoDB. The backend marks the order paid and consumes stock only after it verifies the checkout signature and independently confirms the matching Razorpay payment ID, order, amount, currency, and captured status. A failed, cancelled, or still-processing attempt is not treated as paid. Signed Razorpay webhooks reconcile later payment/refund events; webhook event IDs are deduplicated in the same Atlas database. If Razorpay supplies an acquirer reference such as RRN/UTR, it is saved with the order and shown to the customer and admin.

Admins can move paid orders through the existing fulfillment controls, but dispatch, out-for-delivery, and delivery are now controlled by verified Shiprocket tracking events. A paid order can be cancelled and fully refunded before dispatch; after a courier pickup is confirmed, cancellation is blocked in the admin API. Refund status is checked with Razorpay and inventory is restored only after the refund is processed.

## Shiprocket setup and safe operation

Shiprocket is integrated on the Express backend. Tokens are kept in memory, renewed before Shiprocket's documented 10-day expiry, refreshed after an authorization failure, and never sent to the browser. Tracking is saved to the existing MongoDB order, deduplicated, and synchronized from Shiprocket's AWB tracking API plus a 15-minute backend fallback. Customer order history refreshes from the website API every 60 seconds while a shipment is active. If SMTP is configured, the existing email provider can send order milestone notifications from verified tracking events. Admins can check prepaid courier serviceability, choose a returned courier, create an order/AWB/label, request pickup, generate the Shiprocket manifest/invoice, cancel an eligible AWB, and manually synchronize tracking.

Copy the new Shiprocket values from `backend-inzemt/.env.example` into the backend's secure environment settings. Set the exact existing pickup-location name and its six-digit postcode. Keep credentials out of `VITE_*` variables and Git. The webhook URL is `https://<your-api-host>/api/webhooks/carrier-events`; configure its security token in Shiprocket as the `x-api-key` header and set the same token as `SHIPROCKET_WEBHOOK_TOKEN`. Shiprocket's webhook documentation says its security token is sent in `x-api-key` and recommends a callback URL without Shiprocket brand words.

Automatic carrier-order creation defaults to `SHIPROCKET_AUTO_CREATE=false` and also requires a separate `SHIPROCKET_LIVE_CREATION_APPROVED=true` gate. Leave both off until you explicitly approve live order/AWB creation. Turning them on requires accurate packed parcel weight and dimensions. The worker queues only verified paid orders. Pickup scheduling is independently disabled by default and requires both `SHIPROCKET_AUTO_PICKUP=true` and `SHIPROCKET_LIVE_PICKUP_APPROVED=true`; this can arrange a real courier visit. An ambiguous order-create or pickup timeout is held for manual reconciliation so the worker will not blindly repeat the operation. Existing orders without an AWB are not submitted automatically unless the creation gates are enabled. RTO and return milestones are tracked from verified carrier events; booking a reverse-return shipment remains a separate operator action.

The existing Shiprocket order/AWB/label actions are live operations when real credentials are configured. Do not run them against production while testing. Use Razorpay Test Mode and mocked Shiprocket responses for verification. Tracking calls and webhooks only update orders on the backend; customer access still uses the existing authenticated order-ownership filter. Tracking history is stored independently from payment status and shipment creation never marks an order dispatched.

Shiprocket serviceability, order creation, AWB, label, pickup, manifest, invoice, cancellation, and tracking use the official API paths. Courier rates and delivery estimates are shown only when returned by Shiprocket. API webhooks are deduplicated for 90 days, and the callback rejects missing/mismatched tokens, malformed references, and unknown shipment references.

Production setup remains a manual deployment task: put values in the hosting provider's secret manager, ensure HTTPS, configure `CORS_ORIGINS`, set the webhook URL/token in Shiprocket, and verify database backup/restore and rollback procedures. No production deployment or live shipment has been run as part of this change.

Use Razorpay Test Mode for development. Configure a test webhook in the Razorpay Dashboard at `https://<your-api-host>/api/webhooks/razorpay` for `payment.captured`, `payment.failed`, `order.paid`, and refund events, then put the same webhook secret in the backend `.env`. Before live payments, repeat this with live credentials and the live API URL.
