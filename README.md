# Atei Devops — UGC Creator Intake

Onboarding form for new UGC talent. Creators fill in their details and upload their videos and photos. Everything lands in your Google Drive and a Google Sheet, and you get an email for each submission.

- `index.html` — the form (a single self-contained page; host it on GitHub Pages or your own site)
- `admin.html` — your private list of all creators and their files (needs your admin key)
- `apps-script/` — Google Apps Script backend that receives the uploads and answers
- **[SETUP.md](SETUP.md)** — a 10-minute setup guide

Until `ENDPOINT` is set in `index.html`, the form works offline. Answers save in the creator's browser and she sends them with **Send on WhatsApp** or **Copy answers**.
