# Security Summary

**Reviewed Files**: 39
**Issues Resolved**: 8 (7 Fixed in Code, 1 Needs Follow-Up)

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Permissive URL Validation | `src/utils/formatters.ts` | 209 | `sanitizeUrl` only checked prefixes and passed `photoURL` values directly into `<img>` tags without validating URL syntax or credentials. | Medium | Fixed | Replaced with strict `new URL()` parsing (`sanitizeHttpUrl`) that blocks non-HTTP(S) schemes, control characters, and embedded credentials across inputs and renders. |
| Unsafe Image Attachment Preview | `src/components/JobWorkspace.tsx` | 295 | File attachment previews accepted any `image/*` MIME type (including SVG scripts) without validating stored `previewDataUrl` values. | Medium | Fixed | Restricted previews to raster formats (`png`, `jpeg`, `webp`, `gif`) and validated `data:image/...;base64,...` strings on both write and render (`sanitizeImageDataUrl`). |
| Unsanitized Contact URI Links | `src/components/JobWorkspace.tsx` | 457 | Raw `clientPhone` and `clientEmail` strings were interpolated directly into `tel:` and `mailto:` `href` attributes in `JobWorkspace.tsx` and `ContextPanel.tsx`. | Low | Fixed | Added `sanitizePhoneHref` and `sanitizeEmailHref` to strip dialer/header injection characters (`?`, `&`, `#`, control characters) before rendering links. |
| Untrusted Backup JSON Import | `src/context/TemPadContext.tsx` | 1280 | `importBackupJSON` used raw `JSON.parse` without size caps, spread nested job arrays directly, and bypassed preference enum validation. | Medium | Fixed | Added a 5 MB file limit, `safeParseJson` stripping `__proto__`/`constructor`/`prototype` keys, strict field/enum/nested-array sanitizers, per-collection item caps, and chunked batch deletes. |
| Profile Photo URL Rule | `firestore.rules` | 58 | Firestore rules checked string length for `photoURL` but did not restrict the URI scheme at the database layer. | Low | Fixed | Updated `isValidUserProfile` to enforce empty strings or `http(s)://` URLs and redeployed rules. |
| Verbose Error UI | `src/components/ErrorBoundary.tsx` | 24 | Raw thrown error JSON strings (including internal database operation paths) could render directly inside the error fallback card. | Low | Fixed | Replaced raw error text rendering with safe, user-friendly fallback copy. |
| Browser Security Directives | `index.html` | 61 | The HTML entry point lacked explicit referrer isolation and plugin/base-URI restrictions. | Low | Fixed | Added `strict-origin-when-cross-origin` referrer policy and `object-src 'none'; base-uri 'self';` CSP directives. |
| Firebase Web API Key Scope | `firebase-applet-config.json` | 4 | Automated secret scanning flagged the public Firebase Web `apiKey` (`AIzaSy...`) committed in `firebase-applet-config.json`. | Low | Needs Follow-Up | Confirmed this is a public project identifier required by browser Firebase SDKs (not a private secret). Restrict the key by HTTP referrer and allowed APIs in Google Cloud Console, and rotate it there if required by repository policy. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Private Secrets | `.env.example`, `src/` | Verified zero `GEMINI_API_KEY` values, service-account keys, OAuth client secrets, or admin credentials exist anywhere in client source code or built assets. |
| Account & Data Isolation | `firestore.rules` | Default-deny master gate (`allow read, write: if false`) with verified Google Auth (`email_verified == true`), strict `request.auth.uid == userId` path ownership, and schema/size validation on all collections. |
| Safe DOM Rendering | `src/components/` | Zero `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function` usage anywhere in the application; all user content renders via React's auto-escaped JSX text bindings. |
| Client Storage Hygiene | `src/utils/formatters.ts`, `src/hooks/useNotifications.ts` | `localStorage` stores only non-sensitive UI theme mode, device identifier, and validated boolean notification toggles—no tokens or personal client records. |
| Dependency Advisories | `package.json` | Audited transitive packages (`@grpc/grpc-js` for Node transport, `glob`/`minimatch` for build tooling) and confirmed none are bundled into client runtime scripts. |

---

## PoC Verification

### 1. Unsafe Link & Profile Picture URL Rejection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe URI Scheme Handling |
| Impact | Medium |
| Affected File | `src/utils/formatters.ts:209` |
| Test Scenario | Submitting `javascript:alert(1)` or `data:text/html,<script>alert(1)</script>` as a job reference link or profile `photoURL`. |

#### How It Was Fixed
`sanitizeHttpUrl` strips ASCII control characters, rejects any explicit scheme other than `http` or `https`, parses through `new URL()`, rejects embedded credentials, and returns `''` on invalid input.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload `javascript:alert(1)` is submitted in `JobWorkspace.tsx:261`, `JobModal.tsx:61`, `OnboardingScreen.tsx:25`, or `SettingsView.tsx:76`. | Enters `sanitizeHttpUrl()` |
| 2 | Scheme regex at `src/utils/formatters.ts:215-218` detects scheme `javascript` (`!/^https?$/i.test("javascript")`). | Returns `''` immediately |
| 3 | UI handler aborts save with validation feedback; render-time guard at `JobWorkspace.tsx:924` also skips creating an `<a>` tag for invalid URLs. | **Handled Safely** |

---

### 2. SVG Script Payload in File Attachment Previews
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Data URI Preview |
| Impact | Medium |
| Affected File | `src/components/JobWorkspace.tsx:295` |
| Test Scenario | Selecting an `.svg` file (`image/svg+xml`) under 150 KB or importing a backup containing `data:image/svg+xml;base64,...` in `attachments[].previewDataUrl`. |

#### How It Was Fixed
Attachment preview generation accepts only raster MIME types in `SAFE_RASTER_IMAGE_MIME_TYPES`, and `sanitizeImageDataUrl` strictly validates `data:image/(png|jpeg|jpg|webp|gif);base64,...` strings up to 250 KB on save, import, and render.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User picks an `image/svg+xml` file in `JobWorkspace.tsx:287`, or crafted JSON enters `TemPadContext.tsx:136`. | Checked against `SAFE_RASTER_IMAGE_MIME_TYPES` / `sanitizeImageDataUrl` |
| 2 | `SAFE_RASTER_IMAGE_MIME_TYPES.has('image/svg+xml')` is `false`, and `sanitizeImageDataUrl` at `src/utils/formatters.ts:251-258` fails the raster base64 regex. | Returns `''` |
| 3 | Metadata records file name without a `previewDataUrl`, and `JobWorkspace.tsx:996` omits `<img>` rendering. | **Handled Safely** |

---

### 3. Untrusted JSON Backup Import & Prototype Keys
#### Summary
| Field | Value |
|---|---|
| Issue Type | Untrusted JSON Deserialization & Nested Payload Injection |
| Impact | Medium |
| Affected File | `src/context/TemPadContext.tsx:1280` |
| Test Scenario | Importing a tampered `.json` backup containing `"__proto__": {"polluted": true}`, invalid preference enums, oversized arrays, and `javascript:` reference links inside `jobs[0].referenceLinks`. |

#### How It Was Fixed
`importBackupJSON` enforces a 5 MB size cap, parses through `safeParseJson` (stripping `__proto__`, `constructor`, and `prototype`), caps imported records at 500 per collection, and filters every nested object and enum through strict sanitizers.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Backup file is read in `SettingsView.tsx:134` and passed to `importBackupJSON` at `src/context/TemPadContext.tsx:1280`. | Size checked (`<= 5 MB`) and parsed via `safeParseJson` |
| 2 | `safeParseJson` (`src/utils/formatters.ts:287-294`) drops `__proto__`, `constructor`, and `prototype` keys; `createJob` (`src/context/TemPadContext.tsx:824-827`) runs `sanitizeReferenceLinks`, `sanitizeChecklist`, `sanitizeAttachments`, and `sanitizePayment`. | Invalid nested links and malformed fields stripped |
| 3 | Only validated primitives and safe HTTP(S) URLs are written to Firestore. | **Handled Safely** |

---

### 4. Contact URI Header & Dialer Injection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated `mailto:` / `tel:` URI Construction |
| Impact | Low |
| Affected File | `src/components/JobWorkspace.tsx:457` |
| Test Scenario | Saving a client email containing query parameters (`client@example.com?cc=attacker@evil.com`) or a phone number with `#`/`?` control characters. |

#### How It Was Fixed
`sanitizeEmailHref` rejects whitespace, control characters, `?`, `&`, `#`, `<`, and `>`, while `sanitizePhoneHref` keeps only digits and an optional leading `+`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Stored `clientEmail` enters `sanitizeEmailHref` at `JobWorkspace.tsx:458` and `ContextPanel.tsx:120`. | Evaluated by `sanitizeEmailHref` |
| 2 | Regex at `src/utils/formatters.ts:276` rejects `?` in the address and returns `''`. | Empty `href` |
| 3 | The `mailto:` anchor is omitted from the DOM so no query-injected email action can fire. | **Handled Safely** |
