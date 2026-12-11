# PalmPay Premium — development preview

Rebuilt from the original MIT-licensed PalmPay project (see repository LICENSE). Independent Node/Express API, PostgreSQL, and responsive ES-module frontend. Original Flask app remains on main. This is an educational prototype; no real money or bank credentials.

## Run
- Node 22+ and PostgreSQL.
- Set DATABASE_URL and NODE_ENV (production requires HTTPS). For local development, use your own database connection and node --env-file=.env server/index.mjs.
- From premium/: npm install; npm run check; npm test; npm start.
- SQL migration creates isolated pp_* tables on startup. Use separate database and backups; never point at production financial systems.
- To deploy: root directory premium; build npm install && npm run check && npm test; start npm start; set DATABASE_URL from managed Postgres, NODE_ENV=production; health /health.

## Source audit / scope
Original routes include account, palm enrollment/auth, wallet, transactions, shopping/cart, OTP, admin and help pages. This release rebuilds the account, scanner, demo checkout, dashboard, paginated transaction export, profile/deletion and limited role-protected aggregate admin views. Shop/cart, email OTP, comprehensive admin operations, contact/help and legacy migration are not ported. Main branch retains them. No fake metrics: dashboard counts come from PostgreSQL. Virtual starting balance is explicitly a test credit allocation.

## Privacy and authorization
A single palm sample is processed on the device; one encrypted feature template is stored using a password-derived AES-GCM key. No raw palm frames or feature templates are transmitted. Browser match reports are untrusted and only gate the **demo** transaction flow. Server-side account authentication, ticket expiry, user/session binding and atomic balance updates enforce demo authorization, not biometric identity. Do not reuse a real password or enroll another person's hand. No production security or recognition accuracy claim; requires independent testing, calibrated biometric model, consent/retention policy and regulated payment integration before any real use. YOLO option requires compatible model weights not included in this repo. MediaPipe is default. External model CDN is needed.

## Testing
Unit tests cover credential validation, salted password hashes, and session tokens. Integration tests need a live disposable Postgres database. Test sign-up/login, one-sample enrollment, logout/relogin on same browser, wrong/correct palm, expired/replayed tickets, insufficient funds, two concurrent payments, profile, account deletion and mobile layout. These are validation requirements, not claims of completed real-camera testing.

## Design
Original PalmPay brand; inspired by the editorial hierarchy and engineering narrative of HFL Tech and HFL Astra, no affiliation. Responsive glass surfaces, gradients and CSS perspective illustration, no heavyweight 3D dependency. Vanilla ES modules chosen for this low-resource prototype instead of Next.js/Three.js. Production build and full accessibility/security review remain outstanding.

For an opt-in live database/API smoke test, set DATABASE_URL to an isolated test database and run `npm run test:integration`. It creates and deletes a disposable synthetic account; if cleanup fails, remove only the generated test account. The preview Blueprint uses the existing private free database and does not include database credentials in Git.
