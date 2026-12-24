#!/usr/bin/env python3
"""Dependency-free README publication checks. Run: python3 scripts/validate_readme.py README.md"""

from __future__ import annotations

import argparse
import re
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import unquote, urlsplit

REQUIRED_SECTIONS = (
    "see it in action",
    "key capabilities",
    "quick start",
    "prerequisites and compatibility",
    "architecture",
    "development and testing",
    "configuration and security",
    "documentation and support",
    "contributing",
    "license",
)
EXAMPLE_MEDIA_NAMES = {
    "hero-example.webp",
    "feature-example.webp",
    "architecture-example.svg",
    "agent-workflow-example.svg",
    "hero-example.png",
    "feature-example.png",
}
TOKEN_RE = re.compile(r"\{\{\s*[A-Z][A-Z0-9_]*\s*\}\}")
MARKDOWN_LINK_RE = re.compile(r"(?P<img>!)?\[(?P<alt>[^\]]*)\]\((?P<dest>[^)\n]+)\)")
HTML_IMAGE_RE = re.compile(r"<img\b[^>]*\bsrc\s*=\s*['\"]([^'\"]+)['\"][^>]*>", re.I)
HTML_ALT_RE = re.compile(r"\balt\s*=\s*['\"]([^'\"]*)['\"]", re.I)
HTML_COMMENTS_RE = re.compile(r"<!--.*?-->", re.S)
FENCED_BLOCKS_RE = re.compile(r"^(```|~~~)(.*)$")


def strip_comments(text: str) -> str:
    return HTML_COMMENTS_RE.sub("", text)


def link_target(raw: str) -> str:
    raw = raw.strip()
    if raw.startswith("<") and ">" in raw:
        return raw[1:raw.index(">")]
    return raw.split(maxsplit=1)[0] if raw else ""


def is_local(destination: str) -> bool:
    return bool(destination) and not (
        destination.startswith(("#", "//", "/"))
        or urlsplit(destination).scheme
    )


def github_anchors(md: str) -> set[str]:
    md = strip_comments(md)
    seen: Counter[str] = Counter()
    anchors: set[str] = set()
    in_fence = False
    fence = ""
    for line in md.splitlines():
        f = FENCED_BLOCKS_RE.match(line.strip())
        if f:
            delim = f.group(1)[:3]
            if not in_fence:
                in_fence, fence = True, delim
            elif delim == fence:
                in_fence, fence = False, ""
            continue
        if in_fence:
            continue
        head = re.match(r"^#{1,6}\s+(.+?)\s*#*\s*$", line)
        if head:
            title = re.sub(r"<[^>]*>", "", head.group(1))
            title = re.sub(r"\[([^]]+)\]\([^)]+\)", r"\1", title)
            title = re.sub(r"[^\w\-\s]", "", title.lower(), flags=re.UNICODE)
            slug = title.strip().replace(" ", "-")
            if slug:
                count = seen[slug]
                seen[slug] += 1
                anchors.add(f"{slug}-{count}" if count else slug)
        for id_ in re.findall(r"\bid\s*=\s*['\"]([^'\"]+)['\"]", line):
            anchors.add(id_)
    return anchors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", nargs="?", default="README.md", type=Path)
    parser.add_argument("--max-image-kb", type=int, default=1024)
    parser.add_argument("--check-linked-docs", action="store_true", help="Reject template tokens or example media in directly linked Markdown files")
    args = parser.parse_args()
    path = args.file.resolve()
    if not path.is_file():
        print(f"ERROR: README file not found: {path}")
        return 1

    raw = path.read_text(encoding="utf-8")
    md = strip_comments(raw)
    errors: list[str] = []
    warnings: list[str] = []
    tokens = sorted(set(TOKEN_RE.findall(md)))
    if tokens:
        errors.append(f"Unresolved template tokens ({len(tokens)}): " + ", ".join(tokens[:12]) + (" ..." if len(tokens) > 12 else ""))

    headings = set(re.findall(r"^##\s+(.+?)\s*$", md.lower(), re.M))
    for heading in REQUIRED_SECTIONS:
        if heading not in headings:
            errors.append(f"Missing required section: ## {heading}")

    for media in sorted(EXAMPLE_MEDIA_NAMES):
        if re.search(r"(?<![a-z0-9-])" + re.escape(media) + r"\b", md, re.I):
            errors.append(f"Replace the sample media before publishing: {media}")

    if re.search(r"\b(?:TODO|TBD|FIXME|REPLACE_ME)\b", md, re.I):
        warnings.append("README contains TODO, TBD, FIXME, or REPLACE_ME; verify these are intentional.")

    checked: set[tuple[str, str]] = set()
    media_checked: set[Path] = set()
    own_anchors = github_anchors(md)
    linked_md: set[Path] = set()

    def check_reference(destination: str, label: str, is_image: bool) -> None:
        dest = link_target(destination)
        if dest.startswith("#"):
            fragment = unquote(dest[1:])
            if fragment and fragment not in own_anchors:
                errors.append(f"Missing README anchor #{fragment} in link '{label}'")
            return
        if not is_local(dest):
            return
        if TOKEN_RE.search(dest):
            return  # Already reported as an unresolved token.
        result = urlsplit(dest)
        rel = unquote(result.path)
        if not rel:
            return
        target = (path.parent / rel).resolve()
        if not target.is_relative_to(Path(__file__).resolve().parents[1]):
            errors.append(f"Local target escapes the repository root: {dest}")
            return
        key = (str(target), result.fragment)
        if key in checked:
            return
        checked.add(key)
        if not target.exists():
            errors.append(f"Broken local {'image' if is_image else 'link'} '{label}': {dest}")
            return
        if target.is_file() and target.suffix.lower() in {'.md', '.markdown'} and target != path:
            linked_md.add(target)
        if result.fragment and target.is_file() and target.suffix.lower() in {'.md', '.markdown'}:
            anchors = github_anchors(target.read_text(encoding="utf-8"))
            anchor = unquote(result.fragment)
            if anchor not in anchors:
                errors.append(f"Missing anchor #{anchor} in {target.relative_to(Path(__file__).resolve().parents[1])}")
        if is_image and target.suffix.lower() in {'.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg'} and target not in media_checked:
            media_checked.add(target)
            size_kb = target.stat().st_size / 1024
            if size_kb > args.max_image_kb:
                warnings.append(f"Large local image: {target.name} ({size_kb:,.0f} KB)")

    for m in MARKDOWN_LINK_RE.finditer(md):
        if m.group('img') and not m.group('alt').strip():
            errors.append(f"Image has empty alt text: {m.group('dest')}")
        check_reference(m.group('dest'), m.group('alt'), bool(m.group('img')))

    for m in HTML_IMAGE_RE.finditer(md):
        alt = HTML_ALT_RE.search(m.group(0))
        if not alt or not alt.group(1).strip():
            errors.append(f"HTML image has missing or empty alt text: {m.group(1)}")
        check_reference(m.group(1), alt.group(1) if alt else 'img', True)

    if args.check_linked_docs:
        for doc in sorted(linked_md):
            content = strip_comments(doc.read_text(encoding="utf-8"))
            doc_tokens = sorted(set(TOKEN_RE.findall(content)))
            doc_name = str(doc.relative_to(Path(__file__).resolve().parents[1]))
            if doc_tokens:
                errors.append(f"Linked doc {doc_name} has {len(doc_tokens)} unresolved template token(s)")
            for media in sorted(EXAMPLE_MEDIA_NAMES):
                if re.search(r"(?<![a-z0-9-])" + re.escape(media) + r"\b", content, re.I):
                    errors.append(f"Linked doc {doc_name} still uses example asset: {media}")

    for warning in warnings:
        print(f"WARNING: {warning}")
    for error in errors:
        print(f"ERROR: {error}")
    if errors:
        print(f"README validation failed: {len(errors)} error(s), {len(warnings)} warning(s).")
        return 1
    print(f"README validation passed: {len(warnings)} warning(s).")
    return 0


if __name__ == '__main__':
    sys.exit(main())
