# Atei Devops — UGC Creator Intake

Onboarding form for new UGC talent: basic details, bio, work samples, brands, socials, photos, pricing, setup and website preferences.

## Files
- `index.html` — the full form (single self-contained page).

## How it behaves
- **On claude.ai (artifact):** answers save to the artifact database, photos and videos upload (20 MB max per file), and the owner sees a **Submissions** tab.
- **Anywhere else (e.g. GitHub Pages):** answers save in the browser (localStorage). Uploads and the submissions board are hidden; the creator sends her answers with **Send on WhatsApp** or **Copy answers**.

Set the agency WhatsApp number in `index.html` (`AGENCY_WA`, digits only, e.g. `2547XXXXXXXX`) so the button opens your chat directly.
