# Frontend

The frontend uses Vue 3 `<script setup>` SFCs, check out the [script setup docs](https://v3.vuejs.org/api/sfc-script-setup.html#sfc-script-setup) to learn more.

Run `npm run dev` to start the development server and `npm run test` to run all tests.

## PrimeVue Version

PrimeVue stays on version 4, together with `@primeuix/themes` 2 and `primeicons` 7.
From PrimeVue 5, `@primeuix/themes` 3 and `primeicons` 8 on, these packages are under the commercial [PrimeUI license](https://primeui.dev/licenses) instead of MIT.
Without a license key, PrimeVue 5 shows an "Invalid PrimeUI License" banner on every page.

## Automatic Rental Note

New offers and invoices get a "Hinweis Standmiete" heading as their last position.
It tells the client how much rent is charged per calendar week when the scaffolding stays longer than four weeks:
5 % of the net sum if the net sum of the line items is above 1000 €, 10 % if it is 1000 € or less.
The note only informs the client: it has no amount or price, and the app does not charge the extension.

While the offer or invoice is new, the note cannot be edited and its percentage follows the line items; it can be deleted.
On save, it is stored as a normal heading, so it can be edited later and its percentage no longer changes with the line items.
Credit notes do not get the note.
