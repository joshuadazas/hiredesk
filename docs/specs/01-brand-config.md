# 01 – Brand config and public-demo scrub

**Status:** Implemented  
**Priority:** P0  
**Depends on:** none

## Goal

Drive company-facing copy from `src/config/brand.ts`, ship a generic demo consent + `/privacy`, and remove legacy employer strings, URLs, IDs, and personal emails from the tree.

## Delivered

- `src/config/brand.ts` with `privacyDisclosure()`, env-driven `companyName` / `supportEmail` / `privacyUrl`
- Public `/privacy` page; links from apply form, signup, and landing footer
- Apply form stores and displays the same `privacyDisclosure()` text
- Email templates use `brand.supportEmail`, `brand.companyName`, and hiring team signature
- `--brand` CSS token replaces scattered inline purple hex in app code
- `package.json` name `hiredesk`; README rewritten
- Internal `claudedocs/` removed; mockups use `demo@example.com`
- Google Drive folder id from `GOOGLE_DRIVE_FOLDER_ID`

## Verification

Run the repo grep from issue #1 acceptance criteria (legacy pattern list). Expect zero matches outside `node_modules`, `.git`, and `package-lock.json`.

## Env

See `.env.example` (`NEXT_PUBLIC_COMPANY_NAME`, `NEXT_PUBLIC_SUPPORT_EMAIL`, `NEXT_PUBLIC_PRIVACY_URL`).