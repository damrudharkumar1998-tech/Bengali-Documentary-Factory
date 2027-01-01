# Architecture and product rules

## Product principle

The browser is the control room; the Mac folder is the source of truth. GitHub is only the code home. Compute sessions are disposable.

## Storage contract

All user-generated documentary material must be written to the user-selected local directory. Never silently upload project content to GitHub, Drive, or another cloud storage provider.

Each project uses:

```
projects/<project-slug>/
  project.json
  research/
  script/
  narration/
  visuals/
  scenes/
  subtitles/
  exports/
```

The root folder also contains an `exports/` directory for final deliverables.

## Browser contract

Use the File System Access API to request a directory handle from the user. Persist the handle in IndexedDB where supported, but always handle permission revocation and ask the user to reconnect. Never imply that a folder is connected unless a real handle is available and permission has been granted.

## Compute contract

Google Colab is an optional worker, not a server. A notebook may read inputs uploaded by the user and must provide explicit download/export steps. Do not build a long-running web server on Colab Free. Save results back to the Mac.

## Cost and privacy guardrails

- No paid API dependency in the core product.
- No card-required infrastructure.
- No cloud media storage.
- No automatic billing or upgrade flow.
- No private documentary assets in the public Git repository.
- Clearly disclose free-tier limits and session volatility.
