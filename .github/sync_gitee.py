"""Mirror published versioned portable packages. Never replace an existing asset."""
import hashlib
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path

REPO = "LORDBEIJI/PlugMind"
DEST = "xinhang-li-LORD/PlugMind"
API = f"https://gitee.com/api/v5/repos/{DEST}/releases"


def run(*args, data=None):
    return subprocess.check_output(args, input=data, text=True).strip()


def get_release(tag):
    response = run("curl", "-sS", "--retry", "3", "--max-time", "60",
                   "-w", "\n%{http_code}", f"{API}/tags/{tag}")
    body, code = response.rsplit("\n", 1)
    if code == "404":
        return None
    if code != "200":
        raise RuntimeError(f"Gitee read failed: HTTP {code}")
    return json.loads(body)


def post(url, *fields):
    # Send the credential on stdin; never forward it through redirects.
    return run("curl", "-fsS", "--max-time", "600", "-F", "access_token=<-",
               *fields, url, data=os.environ["GITEE_TOKEN"])


def verify(path, digest):
    actual = "sha256:" + hashlib.sha256(path.read_bytes()).hexdigest()
    if actual != digest:
        raise ValueError(f"Checksum mismatch for {path.name}, refusing to overwrite")


def sync(release, folder):
    tag = release["tag_name"]
    if tag in {"v1.0.0", "v1.0.1"}:  # Pre-mirror releases
        return
    if release["draft"] or release["prerelease"] or not re.fullmatch(r"v[\w.-]+", tag, re.ASCII):
        return
    name = f"PlugMind-{tag}-win64.zip"
    asset = next((a for a in release["assets"] if a["name"] == name), None)
    if not asset:
        return
    digest = asset["digest"]
    if not re.fullmatch(r"sha256:[0-9a-f]{64}", digest or ""):
        raise ValueError(f"Missing GitHub digest for {name}")
    remote = get_release(tag)
    exists = remote and any(a["name"] == name for a in remote["assets"])
    path = folder / name
    if not exists:
        if asset["size"] > 100 * 1024 * 1024:
            raise ValueError(f"{name} exceeds the Gitee attachment limit")
        run("gh", "release", "download", tag, "-R", REPO, "-p", name, "-D", str(folder))
        verify(path, digest)
        if not remote:
            body = (f"下载 **{name}**，解压后放入模型，双击 启动AI.bat。便携版不含模型。\n\n"
                    f"[GitHub 发布说明](https://github.com/{REPO}/releases/tag/{tag})\n\n"
                    f"SHA-256 `{digest[7:]}`")
            post(API, "-F", f"tag_name={tag}", "-F", "target_commitish=main",
                 "-F", f"name=PLUGMIND. {tag} · Windows x64 便携版",
                 "--form-string", f"body={body}")
            remote = get_release(tag)
        post(f"{API}/{int(remote['id'])}/attach_files", "-F", f"file=@{path}")
    if not exists or os.getenv("VERIFY") == "true":
        run("curl", "-fsSL", "--retry", "3", "--retry-all-errors", "--max-time", "360",
            "-o", str(path), f"https://gitee.com/{DEST}/releases/download/{tag}/{name}")
        verify(path, digest)
        print("Verified", name, digest)
    else:
        print("Already published", name)


if __name__ == "__main__":
    pages = json.loads(run("gh", "api", "--paginate", "--slurp",
                           f"repos/{REPO}/releases?per_page=100"))
    for page in pages:
        for release in page:
            with tempfile.TemporaryDirectory() as folder:
                sync(release, Path(folder))
