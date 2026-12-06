# NN-47 · Shareable view-only portfolio link (#190)

Owner: Kai (`KaiNabea`). Cross-tester: Jayraj (`jayparmarsectionA`). Trace: Stakeholder Meeting 2, Q4.

A developer shares a read-only copy of their portfolio with anyone, signed in
or not, and can turn the link off or replace it at any time.

## Using it

1. Sign in as a developer and open **your portfolio** (dashboard → "Your
   portfolio", or `/developers/me`).
2. In **Share your portfolio**, choose **Create share link**. Copy it, or
   **Preview** what others see.
3. **Make a new link** replaces it: the old link stops working at once.
   **Turn off link** stops it with no replacement. Both ask first.
4. Anyone opening `/share/portfolios/<token>` sees the portfolio read-only,
   without signing in. A turned-off, replaced or unknown link shows "This
   portfolio link doesn't work".

## What is public

Name, headline, bio, skills, projects (title, code link, live demo), GitHub,
and "Available for work". **Never:** email, account id, resume link,
certificates or their files, ratings, references, or any private comment.
The API sends an allow-list (`PublicPortfolioView`), so a field added to the
portfolio later stays private until someone adds it on purpose.

## API

| Method | Path | Who | Answer |
| --- | --- | --- | --- |
| GET | `/api/developers/me/portfolio/share/` | the developer | `{token, created_at}`, both `null` when not shared |
| POST | `/api/developers/me/portfolio/share/` | the developer | `201`, a new link; the old one stops |
| DELETE | `/api/developers/me/portfolio/share/` | the developer | `{token: null, created_at: null}` |
| GET | `/api/share/portfolios/{token}/` | **anyone** | the public portfolio, or `404` |

- The token is 256 random bits (`secrets.token_urlsafe(32)`), never derived
  from the account. One live link per developer (a database constraint).
- The owner endpoints take no account id: each acts on the caller's own link.
  Clients get `403` ("Only developer accounts have a portfolio").
- The public endpoint is the only one that serves data without signing in.
  It is **rate-limited to 60 requests a minute per client address**, and
  wrong guesses count. Unknown, revoked, replaced and deactivated-account
  links all answer the same `404`. Responses are `Cache-Control: no-store`
  and `X-Robots-Tag: noindex`; the page also sets `noindex` and
  `Referrer-Policy: no-referrer`.
- The share page fetches from the visitor's browser, not the Next.js server,
  so the limit counts each visitor separately.
- Deleting an account erases its share links
  (`DjangoAccountLifecycleStore.erase()`); a deactivated account's link
  answers `404` until the account is activated again.

## Code

- Backend: `domain/accounts/portfolio_share.py`,
  `application/accounts/portfolio_sharing.py`,
  `persistence/portfolio_share_models.py` + `portfolio_shares.py`,
  `infrastructure/portfolio_share_wiring.py`,
  `presentation/api/portfolio_shares.py`, migration
  `0029_portfolio_share_link`. Tests: `tests/test_portfolio_share.py`.
- Frontend: `features/share-portfolio` (the owner's card, on
  `views/portfolio` for the owner only), `views/shared-portfolio` and
  `app/share/portfolios/[token]` (the public page), `getSharedPortfolio` /
  `sharedPortfolioPath` / `PublicPortfolio` in `entities/developer`. Uses the
  shared `CopyLinkButton` (NN-49). The public page says "Code link" for the
  repository (B7).

## Open points for the Team Lead

- **Behind a proxy in production**, set DRF's `NUM_PROXIES` so the rate limit
  reads the real client address, and use a shared cache (not the default
  per-process memory cache) so the limit holds across server processes.
- The resume link is left off the public page (resumes usually carry an
  email and phone number). Say if it should be shared.
