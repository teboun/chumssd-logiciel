# Roadmap

## Requirements (agreed 2026-11-04)

- One shop, one computer (Windows or macOS). Offline app, separate from Massar ERP.
- French + Arabic, owner + staff logins (staff can't see costs or delete).
- Payers: CNAS / CASNOS, mutuelles / companies, and clients paying in full.
- Hardware: barcode scanner, label printer (frame tags), 80 mm receipt printer, A4 printer.
- Prescriptions come from doctors (no eye exams in the shop).
- No consignment stock.
- Client notification when glasses are ready: decided later.

## Phases

Each phase ends with something usable, and passes `npm run check` and `npm run e2e`.

| Phase | Scope | Status |
|---|---|---|
| 1. Foundation | App shell, FR/AR with RTL, logins and roles, shop identity (NIF, NIS, RC, AI), versioned legal values, append-only audit log, automatic backups + restore | Done |
| 2. Clients | Client files, prescriptions per eye (SPH, CYL, axis, ADD, PD), doctor, renewal list, CNAS / mutuelle membership | |
| 3. Stock | Frames, lenses (power grid for stock lenses), contact lenses (expiry), accessories; suppliers and purchases; barcode labels; stock counts with scanner; Excel import | |
| 4. Sales | Quotes, orders, deposits and balances, receipts and A4 invoices, CNAS / mutuelle split, credit notes (never delete), daily cash closing. Adds stamp duty and CNAS tariff keys to legal values | |
| 5. Workshop | Job sheets (PD, fitting height, frame measurements), lab orders, status board ordered → received → mounted → ready → delivered | |
| 6. Reports & installers | Dashboard, profit (owner only), unpaid balances, reimbursement lists (bordereaux), Windows and macOS installers | |
