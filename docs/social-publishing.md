# SOCIQ Social Publishing & Platform Integration Reference

This document outlines the official API requirements, authentication architectures, token lifecycles, media specifications, and known limitations for LinkedIn and Instagram automated publishing within SOCIQ.

---

## 1. LinkedIn Integration Architecture

### 1.1 Official API Specification
- **Current Supported Version:** `202601` (Per Microsoft Learn API Versioning schedule, `202401` was retired on August 17, 2026).
- **Protocol Headers Required:**
  - `LinkedIn-Version: 202601`
  - `X-Restli-Protocol-Version: 2.0.0`
  - `Authorization: Bearer <access_token>`
  - `Content-Type: application/json`
- **Posts Endpoint:** `POST https://api.linkedin.com/rest/posts`
- **User Profile / Author Endpoint:** `GET https://api.linkedin.com/v2/userinfo`

### 1.2 OAuth 2.0 & Permissions
- **Authorization Endpoint:** `https://www.linkedin.com/oauth/v2/authorization`
- **Token Exchange Endpoint:** `https://www.linkedin.com/oauth/v2/accessToken`
- **Required Scopes:**
  - `openid` — OpenID Connect identity
  - `profile` — Member name and picture
  - `email` — Member email
  - `w_member_social` — Publish, modify, and delete posts on behalf of the member
  - *(Optional for Organization Pages)* `w_organization_social`
- **Token Lifecycle:**
  - Access Token: 60-day lifetime.
  - Refresh Token: 365-day lifetime (issued when offline access is granted).
  - Token Refresh: `POST https://www.linkedin.com/oauth/v2/accessToken` with `grant_type=refresh_token`.

### 1.3 Supported Content
- **Text Posts:** UTF-8 strings up to 3,000 characters.
- **Article / URL Links:** Formatted in `content.article` object with `source`, `title`, and `description`.
- **Media Assets:** Single images and multi-image carousels uploaded via the LinkedIn Images API (`/rest/images?action=initializeUpload`).

### 1.4 Known Limitations & Edge Cases
1. **Idempotency & Distributed Transactions:**
   - LinkedIn's `/rest/posts` endpoint does not natively support arbitrary client idempotency headers.
   - If a network drop occurs after LinkedIn has processed the post but before SOCIQ receives the HTTP response, blindly retrying could create a duplicate post.
   - *SOCIQ Mitigation:* Atomic job locks and pre-flight publication checks prevent concurrent dispatches. Before re-dispatching any unconfirmed retry, SOCIQ validates whether an `external_post_id` or publication marker was already registered.
2. **Rate Limits:**
   - Enforces member-level limits (max ~100 posts per 24 hours per personal account) and application-level limits.
   - HTTP 429 responses return a `Retry-After` header which SOCIQ's exponential backoff calculator honors.
3. **Session Expiry:**
   - If a member revokes access or the refresh token expires, the API returns `401 Unauthorized` (`AUTH_EXPIRED`).
   - SOCIQ automatically flags the account with `status = "attention_required"` and alerts the workspace admin in Settings to reconnect.

---

## 2. Instagram (Meta Graph API) Integration Architecture

### 2.1 Official API Specification
- **Current Supported Version:** Meta Graph API `v20.0`
- **Base URL:** `https://graph.facebook.com/v20.0`
- **Required Account Prerequisites:**
  - **Account Type:** Instagram Professional (Business or Creator) account. **Personal accounts cannot publish via API.**
  - **Facebook Page Connection:** The Instagram Professional account must be connected to a Facebook Page managed by the authenticating Meta user.
- **Publishing Pipeline:**
  1. Create Container: `POST /{ig-user-id}/media`
  2. Poll Container Status: `GET /{ig-container-id}?fields=status_code` (Expected: `FINISHED`)
  3. Publish Container: `POST /{ig-user-id}/media_publish`
  4. Query Permalink: `GET /{media-id}?fields=permalink`

### 2.2 OAuth 2.0 & Permissions
- **Authorization Endpoint:** `https://www.facebook.com/v20.0/dialog/oauth`
- **Token Exchange Endpoint:** `https://graph.facebook.com/v20.0/oauth/access_token`
- **Required Scopes:**
  - `instagram_basic` — Read basic account info and media
  - `instagram_content_publish` — Create and publish posts on Instagram
  - `pages_show_list` — Enumerate Facebook Pages linked to the user
  - `pages_read_engagement` — Verify administrative role on the linked Page
- **Token Lifecycle:**
  - Short-Lived User Token: Valid for 1 to 2 hours.
  - Long-Lived User Token: Exchanged via `fb_exchange_token` grant; valid for 60 days.
  - Page Access Token: Never-expiring or 60-day token retrieved from `/me/accounts`.
  - Token Refresh: Long-lived tokens can be refreshed before expiration via `GET /refresh_access_token`.

### 2.3 Media Specifications & Requirements
- **No Text-Only Posts:** Instagram requires visual media for every post. Text is accepted solely as the caption (maximum 2,200 characters, up to 30 hashtags).
- **Single Image Requirements:**
  - **Format:** JPEG (`image/jpeg`). PNG files must be converted or served with appropriate MIME type.
  - **Aspect Ratio:** Between `4:5` (portrait, 0.8) and `1.91:1` (landscape).
  - **File Size:** Maximum 8MB.
  - **URL Accessibility:** Must be a publicly accessible, direct HTTPS URL. Redirects and IP-restricted firewalls will cause Meta container creation to fail (`INVALID_MEDIA_URL`).
- **Video Requirements (Reels):**
  - **Format:** MP4 or MOV container, H.264 video codec, AAC audio.
  - **Aspect Ratio:** `9:16` recommended (Reels).
  - **Duration:** 3 seconds to 15 minutes.

### 2.4 Known Limitations & Edge Cases
1. **Daily Publishing Quotas:**
   - Meta enforces a strict quota of **25 API-published posts per rolling 24-hour window** per Instagram Professional account. Carousel posts count as 1 post against this quota.
2. **Asynchronous Container Processing:**
   - Container creation is asynchronous. For images, processing typically completes within 1–5 seconds. For videos, processing may take up to several minutes.
   - Polling must employ exponential backoff with a timeout (default 30 seconds for images). If processing fails with `EXPIRED` or `ERROR`, the publication is marked failed with error code `CONTAINER_PROCESSING_FAILED`.
3. **Account Eligibility Failures:**
   - If an account is downgraded to a Personal account or disconnected from its Facebook Page, API calls return Meta OAuth Error code `190` or `10`.
   - SOCIQ transitions the account to `status = "attention_required"` with an explicit instruction to check Professional account connection in the Meta Business Suite.

---

## 3. X (Twitter) Integration Architecture

### 3.1 Official API Specification
- **Current Supported Version:** X API v2 (`https://api.x.com/2`)
- **Posts Endpoint:** `POST https://api.x.com/2/tweets`
- **User Identity Endpoint:** `GET https://api.x.com/2/users/me`
- **Token Endpoint:** `POST https://api.x.com/2/oauth2/token`

### 3.2 Current Pricing Model & ₹0 Operating Feasibility
- **Current Model:** X utilizes credit-based **pay-per-usage pricing** (prepaid credits in the Developer Console):
  - `Post: Create`: **$0.015 per request** (1.5 cents/post).
  - `Post: Create (with URL)`: **$0.200 per request** (20 cents/post).
  - `Owned Reads`: **$0.001 per resource**.
- **Free Allowance:** **None for write operations.** The legacy 500-post free tier has been phased out. Every post creation requires a positive prepaid balance.
- **Architectural Decision:** To strictly uphold SOCIQ's core ₹0 free operating requirement:
  - **BYO X API (Option B):** Users who require autonomous API publishing provide their own X Developer App credentials (`X_CLIENT_ID`, `X_CLIENT_SECRET`) and fund their own credits with X.
  - **Assisted X Publishing (Option C):** Standard users utilize SOCIQ's 100% free assisted publishing pipeline (Generate → Schedule → Notify → 1-Click Web Composer).

### 3.3 OAuth 2.0 with PKCE Specification
- **Authorization Endpoint:** `https://x.com/i/oauth2/authorize`
- **Challenge Method:** Mandatory **RFC 7636 PKCE S256** (`code_challenge_method=S256`).
- **Required Scopes:**
  - `tweet.read` — View posts
  - `tweet.write` — Create posts
  - `users.read` — Retrieve authenticated user profile
  - `offline.access` — Issue refresh tokens
- **Token Lifecycles:**
  - Access Token: Valid for **2 hours** (7,200 seconds).
  - Refresh Token: Handled via `POST https://api.x.com/2/oauth2/token` with `grant_type=refresh_token`.

### 3.4 Supported Content & Limitations
- **Character Limit:** Maximum 280 characters for standard tier.
- **Media Upload:** V1.1 / v2 chunked upload pipeline; text-only supported initially for Phase 7.
- **Rate Limits:** 200 write requests per 15-minute window for user-context endpoints.
- **Distributed Transactions:** X does not provide client-supplied idempotency keys on `POST /2/tweets`. SOCIQ uses pre-flight job locks and external post ID verification to prevent duplicate retries.

---

## 4. SOCIQ Security & Token Safeguards

1. **At-Rest Encryption:**
   - All OAuth access tokens and refresh tokens are encrypted using **AES-256-GCM** with a 256-bit workspace key (`SOCIQ_ENCRYPTION_KEY`).
   - The initialization vector (IV) and authentication tag are stored alongside the ciphertext.
2. **In-Transit Protection:**
   - Decryption occurs strictly on the server or Supabase Edge Function runtime at the exact moment of dispatching the HTTP request to LinkedIn, Meta, or X.
   - Plaintext access tokens and encrypted payloads are stripped from all client-facing REST APIs (`/api/social-accounts`).
3. **Audit & Observability:**
   - Publishing logs record attempt numbers, platform, publication ID, duration in milliseconds, external post IDs, and safe error codes.
   - Client secrets, access tokens, and encryption keys are strictly omitted from log streams.
