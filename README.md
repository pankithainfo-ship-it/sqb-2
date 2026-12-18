# Style Queen Boutique

A responsive fashion boutique storefront built with React and Vite. It includes a home page, searchable and filterable collections, product details, a persistent shopping bag, customer account/profile management, shipping and demo payment steps, and an order confirmation page.

## Run locally

```sh
npm install
npm run dev
```

Use `npm run build` to create a production build and `npm run lint` to run ESLint.

## Catalog data

Product details live in [`public/products.json`](./public/products.json), independently from [`public/catalog.json`](./public/catalog.json), which contains collection, service, and storefront information. The app fetches both JSON files and uses their data to render product cards, product pages, and collection filters. Product images are served locally from `public/images/`.

Administrators can add catalog products from the **Admin → Add product** page. The server requires an authenticated session and appends validated product records to `public/products.json`.

Admin credentials are stored separately in `data/admin-credentials.json`. Set `SQB_ADMIN_EMAIL` and `SQB_ADMIN_PASSWORD` in the server environment for the first sign-in; those values are then copied into the credential file. If the credential file already exists, it is the source of truth for the admin login.

The shopping bag and wishlist are saved in browser local storage. Customer accounts use the local Vite API: password hashes are stored separately in `data/user-credentials.json`, while customer profile records (contact details, multiple Home/Office/Other shipping addresses with one default selection, order history, preferences, and timestamps) are stored in `data/user-profiles.json`. Successful sign-ins update `lastLoginAt` in both files; passwords are never saved in plaintext. Signed-in orders are added to the customer's history and include a demo tracking timeline; live carrier updates are not connected. The selected default address can be used or changed during checkout. When shipping details are submitted with **Continue to payment**, the API appends them to `data/shipping-details.json`. These files are git-ignored because they contain sensitive or personal information. The API listens on `127.0.0.1`; this file-based account storage is for local prototyping, not a publicly deployed store.

Order confirmation is kept in session storage. Checkout does not charge a payment method or save card details. Do not enter real payment information.
