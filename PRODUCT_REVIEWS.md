# Product details and verified reviews

## Storefront

Open a soap from Shop or Search to see its product photo, description, ingredient highlights, availability and reviews. The review section shows the current average, star distribution, sorting and pagination. Customers can also open a review from an eligible order in Order Details.

A signed-in customer can create or edit one review per product after a paid, non-cancelled Razorpay order for that product. Pending, failed, simulated, cancelled and refunded orders do not qualify. Payment is the eligibility point, so delivery is not required. A customer can remove their own review. Ratings are calculated from published reviews and no sample reviews are seeded.

## Store administration

In **Products & inventory**, add ingredient highlights as one `Ingredient | What it does` entry per line. Use the actual product formulation and supported claims. Add up to six additional image URLs from the store’s Cloudinary account. The primary product image remains the first image.

Existing catalogue names have short highlights derived from their existing descriptions. The papaya and sandal entries describe an inspired-by experience. These highlights are not a complete ingredient declaration. Review and replace them with the verified formulation and packaging information before making ingredient-specific claims.

In **Customer reviews**, administrators can hide a review with a reason or restore it. Hidden reviews are excluded from public lists and rating totals. A customer’s edits and resubmissions retain a hidden review’s moderation state. The latest 50 moderation events are retained with the review. Removing a review withdraws it and clears its title and comment while retaining the moderation record.

## API

- `GET /api/products/:productId` returns product details and highlights.
- `GET /api/products/:productId/reviews?sort=newest&page=1` returns published reviews and their summary. Sort options are newest, oldest, highest and lowest.
- `GET`, `PUT` and `DELETE /api/products/:productId/reviews/me` use the signed-in customer’s account. The PUT body contains a numeric rating from 1 to 5 and optional title and comment.
- `GET /api/reviews/admin` and `PATCH /api/reviews/admin/:id/visibility` are for administrators. The PATCH body contains `visibility` and a required reason when hiding.

The new review collection is created on first use. No existing orders or product records need a migration. Existing products can be edited in the admin dashboard to add their gallery and formulation details.

## Verification

Run `npm test` in `backend-inzemt` and `npm run lint` and `npm run build` in `frontend-inzemt`. To run the MongoDB integration test as well, set `INZEMT_TEST_MONGO_URI` to a local temporary MongoDB instance. The test creates and removes a uniquely named test database. The integration test is skipped when this variable is absent.
