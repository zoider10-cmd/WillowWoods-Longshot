"""Willow Woods for Longshot, the seed builder's Update button: finds a newer release of the package on its GitHub page,
downloads its zip, checks it against the sha256 GitHub lists for it, and unpacks it in a folder beside this one (the
package's own Python runs from this folder, so it cannot be replaced while it runs). The profile's choices
(willow-woods.json) go with it. Nothing is sent but the request for the release list and the download.

Which releases are offered: a package from a test release (a pre-release, v0.1.0-pre4) is offered newer test releases
and full releases; one from a full release only newer full releases.
"""
import hashlib
import json
import os
import re
import shutil
import tempfile
import urllib.request
import zipfile

REPO = "zoider10-cmd/WillowWoods-Longshot"
API = "https://api.github.com/repos/%s/releases?per_page=30" % REPO
PAGE = "https://github.com/%s/releases" % REPO
AGENT = "WillowWoods-Longshot-seed-builder"
ASSET = re.compile(r"^WillowWoodsForLongshot-(v[0-9][^/\\]*)\.zip$")
TOP = "WillowWoodsForLongshot"   # (the zip's one top folder)
KEPT = "willow-woods.json"


def current_release(root):
    """the package's release tag (VERSION.txt's "release:" line), or None: a package from before the Update button,
    or the tools run from the repository"""
    try:
        with open(os.path.join(root, "VERSION.txt"), encoding="utf-8") as f:
            for line in f:
                if line.startswith("release:"):
                    return line.split(":", 1)[1].strip() or None
    except OSError:
        pass
    return None


def version_key(tag):
    """a tag's order: v0.1.0-pre4 -> (0, 1, 0, 0, 4); v0.1.0 -> (0, 1, 0, 1, 0), after every pre-release of it;
    None when the tag is not one of this package's"""
    m = re.match(r"^v(\d+)\.(\d+)\.(\d+)(?:-pre(\d+))?$", tag or "")
    if not m:
        return None
    pre = m.group(4)
    return (int(m.group(1)), int(m.group(2)), int(m.group(3)), 0 if pre is not None else 1, int(pre or 0))


def is_test(tag):
    return "-pre" in (tag or "")


def newest(releases, current):
    """the release to offer (GitHub's release objects), or None: the newest published one past `current` with the
    package's zip, test releases only when `current` is one"""
    have = version_key(current)
    if have is None:
        return None
    best, best_key = None, have
    for r in releases:
        tag = r.get("tag_name")
        key = version_key(tag)
        if r.get("draft") or key is None or key <= best_key:
            continue
        if (r.get("prerelease") or is_test(tag)) and not is_test(current):
            continue
        if not package_asset(r):
            continue
        best, best_key = r, key
    return best


def package_asset(release):
    """the release's package zip (an asset object), or None"""
    for asset in release.get("assets") or []:
        m = ASSET.match(asset.get("name") or "")
        if m and m.group(1) == release.get("tag_name"):
            return asset
    return None


def fetch_releases(timeout=10):
    """GitHub's list of the releases (raises OSError or ValueError when it cannot be had)"""
    req = urllib.request.Request(API, headers={"User-Agent": AGENT, "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def download(asset, dest, progress=None, timeout=30):
    """the asset saved to dest and checked against the sha256 GitHub lists for it (raises ValueError when it differs)"""
    req = urllib.request.Request(asset["browser_download_url"], headers={"User-Agent": AGENT})
    h = hashlib.sha256()
    got = 0
    with urllib.request.urlopen(req, timeout=timeout) as r, open(dest, "wb") as f:
        while True:
            block = r.read(1 << 20)
            if not block:
                break
            f.write(block)
            h.update(block)
            got += len(block)
            if progress:
                progress(got, asset.get("size") or 0)
    want = (asset.get("digest") or "").lower()
    if want.startswith("sha256:") and want[7:] != h.hexdigest():
        raise ValueError("the download is not the release's file (its sha256 differs): nothing was changed")
    if asset.get("size") and got != asset["size"]:
        raise ValueError("the download stopped short: nothing was changed")


def unpack(zip_path, parent, tag, root=None):
    """the package zip unpacked into parent/WillowWoodsForLongshot-<tag> (returned), with root's willow-woods.json
    copied in. A folder of that name already there is used as it is when it holds a package, else refused"""
    target = os.path.join(parent, "%s-%s" % (TOP, tag))
    if os.path.isfile(os.path.join(target, "Seed builder.bat")):
        copy_kept(root, target)
        return target
    if os.path.exists(target):
        raise ValueError("%s is there already and is not a Willow Woods package: move it, then try again" % target)
    work = tempfile.mkdtemp(prefix=".willow-woods-update-", dir=parent)
    try:
        with zipfile.ZipFile(zip_path) as z:
            for name in z.namelist():
                parts = name.replace("\\", "/").split("/")
                if parts[0] != TOP or ".." in parts or name.startswith("/") or ":" in name:
                    raise ValueError("the zip is not a Willow Woods package (%s): nothing was changed" % name)
            z.extractall(work)
        if not os.path.isfile(os.path.join(work, TOP, "Seed builder.bat")):
            raise ValueError("the zip has no seed builder: nothing was changed")
        os.replace(os.path.join(work, TOP), target)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    copy_kept(root, target)
    return target


def copy_kept(root, target):
    """the profile's choices (willow-woods.json) carried over, when the new folder has none of its own"""
    src = os.path.join(root or "", KEPT)
    if root and os.path.isfile(src) and not os.path.isfile(os.path.join(target, KEPT)):
        shutil.copyfile(src, os.path.join(target, KEPT))


def update(root, release, progress=None):
    """the release downloaded and unpacked beside root: the new folder"""
    asset = package_asset(release)
    parent = os.path.dirname(os.path.abspath(root))
    fd, zip_path = tempfile.mkstemp(prefix=".willow-woods-update-", suffix=".zip", dir=parent)
    os.close(fd)
    try:
        download(asset, zip_path, progress)
        return unpack(zip_path, parent, release["tag_name"], root)
    finally:
        if os.path.exists(zip_path):
            os.remove(zip_path)
