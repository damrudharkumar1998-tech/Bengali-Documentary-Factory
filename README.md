# Bengali Documentary Factory

A browser-first production studio for Bengali documentary creators.

## Architecture

- **GitHub** stores the application source and Colab notebooks.
- **GitHub Pages** hosts the static browser application.
- **Google Colab Free** is an optional compute workspace for AI-heavy jobs. Availability and limits vary; this project does not promise unlimited free compute.
- **Your Mac** is the permanent storage location for projects and generated media. The browser app writes into a folder you choose using the File System Access API (Chrome/Edge desktop).

No Cloudflare R2, cloud asset bucket, paid API, or card-required storage service is part of the design.

## Run the studio

After GitHub Pages is enabled, open the Pages URL in Chrome on your Mac and choose **Connect local folder**. Create or select a folder such as `~/Documents/Bengali Documentary Factory`.

The app creates this structure inside the selected folder:

```
Bengali Documentary Factory/
  projects/
  exports/
```

Project assets stay on your Mac. The repository must never contain scripts, narration, footage, generated images, credentials, or private research.

## Local browser support

The local-folder workflow requires a Chromium-based desktop browser with File System Access API support. Safari and Firefox do not currently provide the same folder read/write workflow; use Chrome on macOS for the intended experience.

## Cost policy

The application itself is static and can be hosted on GitHub Pages for free on a public repository. Colab Free has dynamic usage limits and hardware availability. We will design workflows to save outputs to your Mac promptly and never rely on a continuously running free notebook.

## Current status

The first foundation release provides:
- Local Mac folder connection
- Project creation and listing
- A structured local project directory
- A story development brief with premise, audience, narrative angle, scope and greenlight criteria
- Research brief and documentary script editors
- Research source metadata: primary / secondary / tertiary classification, source format, author or publisher, publication date and editorial notes
- Project-level research source library and evidence register with multiple source relationships per claim (supports / contradicts / context), backward-compatible legacy records, and manual editorial assessment
- Research quality review signals for claims without supporting sources, contradictory evidence, unassessed claims, incomplete source metadata, and open critical research questions (editorial workflow checks only)\n- Research question register with priority and investigation notes
- Chronological documentary timeline with locally saved dated events
- A Scene Director workflow that creates a first-pass scene breakdown from script headings and paragraphs in the browser. Narration is extracted from the script without rewriting; proposed scenes can then be edited and saved locally in `scenes/scenes.json`. This initial zero-cost generator is structural/rule-based, not an AI model.
- A clean production dashboard shell

See `docs/ARCHITECTURE.md` for the system design.
