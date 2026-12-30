# SePay production configuration

Production credentials are supplied by the deployment secret manager. They are not stored in Prisma, seed data, logs, responses or the finance settings screen.

## Required environment variables

```dotenv
NODE_ENV=production
SEPAY_API_KEY=<secret>
SEPAY_API_BASE_URL=https://api.sepay.vn
SEPAY_BANK_GATEWAY=<SePay bank short name, for example MBBank>
SEPAY_BANK_ACCOUNT_NUMBER=<receiving account number>
SEPAY_BANK_ACCOUNT_NAME=<receiving account name>
```

When `NODE_ENV=production`, the application always selects the real SePay provider. It fails fast if the API key or any receiving-account variable is missing. The QR payload, webhook account check and daily reconciliation read the same environment-managed receiving account.

The student QR is a VietQR code built in the browser. Its bank BIN comes from the table in `apps/web/src/lib/vietqr.ts`, keyed by the `short_name` in <https://vietqr.app/banks.json>. With a name outside that table the page shows no QR, only the transfer details to copy.

## Local and test mode

Local and test processes default to the mock provider. When `SEPAY_BANK_*` is empty, the mock provider uses a fake receiving account defined in code. With `SEPAY_PROVIDER=sepay` the three variables are required. The account cannot be viewed or changed in the finance settings screen (ADR-0023). A test can point reconciliation at a fake HTTP endpoint with `SEPAY_API_BASE_URL` without adding a production credential.

## Deployment checklist

1. Add the five production values to the secret manager.
2. Deploy the API and worker with the same values.
3. Configure SePay's webhook URL as `/api/webhooks/sepay` and send the `Authorization: Apikey ...` header.
4. Confirm the receiving account shown in the student QR matches the configured account.
5. Trigger or wait for the daily reconciliation job and verify the run in the finance screen.
6. Never paste the API key into an issue, commit, seed file or log.
