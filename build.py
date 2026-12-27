#!/usr/bin/env python3
"""Bundle CitePrism Kernel v2 into both standalone index.html and artifact."""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent
KERNEL_JS = ROOT / "src" / "kernel.js"
TEMPLATE = ROOT / "src" / "template.html"
DEMO_JSON = ROOT / "data" / "demo_compchem.json"
LOCAL_OUT = ROOT / "index.html"
ARTIFACT_ENV = __import__("os").environ.get("CITEPRISM_ARTIFACT_OUT", "")
ARTIFACT_OUT = Path(ARTIFACT_ENV) if ARTIFACT_ENV else None

STANDALONE_THEME = """  <style id="standalone-theme">
    :root {
      --background: #0b1120;
      --content: #0f172a;
      --card: #162036;
      --card-border: #22314c;
      --border: #334563;
      --foreground: #f1f5f9;
      --muted-foreground: #94a3b8;
      --placeholder: #64748b;
      --primary: #3b82f6;
      --primary-foreground: #ffffff;
      --secondary: #1e293b;
      --secondary-foreground: #e2e8f0;
      --link: #60a5fa;
      --success: #10b981;
      --warning: #f59e0b;
      --error: #ef4444;
    }
    @media (prefers-color-scheme: light) {
      :root {
        --background: #f1f5f9;
        --content: #ffffff;
        --card: #ffffff;
        --card-border: #e2e8f0;
        --border: #cbd5e1;
        --foreground: #0f172a;
        --muted-foreground: #475569;
        --placeholder: #64748b;
        --primary: #2563eb;
        --primary-foreground: #ffffff;
        --secondary: #e2e8f0;
        --secondary-foreground: #0f172a;
        --link: #2563eb;
        --success: #059669;
        --warning: #d97706;
        --error: #dc2626;
      }
    }
  </style>
"""


def main() -> None:
    tmpl = TEMPLATE.read_text(encoding="utf-8")
    kernel = KERNEL_JS.read_text(encoding="utf-8").replace("</script", "<\\/script")
    demo = DEMO_JSON.read_text(encoding="utf-8").replace("</script", "<\\/script").replace("</SCRIPT", "<\\/SCRIPT")

    artifact_html = tmpl.replace("__KERNEL_JS__", kernel).replace("__DEMO_COMPCHEM_JSON__", demo)
    if ARTIFACT_OUT is not None:
        ARTIFACT_OUT.write_text(artifact_html, encoding="utf-8")
        print(f"Built artifact: {ARTIFACT_OUT} ({ARTIFACT_OUT.stat().st_size / 1024:.1f} KB)")

    # 2. Local / GitHub Pages standalone copy (uses public Tailwind CDN + prefers-color-scheme fallback)
    local_html = (
        artifact_html
        .replace(
            "https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js",
            "https://cdn.tailwindcss.com",
        )
        .replace("</head>", STANDALONE_THEME + "</head>", 1)
    )
    LOCAL_OUT.write_text(local_html, encoding="utf-8")

    print(f"Built standalone index.html: {LOCAL_OUT} ({LOCAL_OUT.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
