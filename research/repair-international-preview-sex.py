"""Repair the sex classification of preview horses from their pinned source revisions.

The v2 research artifact collapsed gelding into male. Do not infer from names,
relationships or images. Re-read only the relevant recorded English Wikipedia
revisions and retain their original identity/revision evidence.
"""
import collections, json, pathlib, runpy

root = pathlib.Path(__file__).resolve().parent
audit = runpy.run_path(str(root / "audit-international-v2.py"))
api, chunks, infobox, clean, norm = (audit[k] for k in ("api", "chunks", "infobox", "clean", "norm"))

def classify(raw):
    v = norm(raw)
    return {"stallion":"male", "colt":"male", "horse":"male",
            "filly":"female", "mare":"female", "gelding":"gelding"}.get(v)

assert classify("Gelding") == "gelding" and classify("Colt") == "male"
assert classify("Mare") == "female" and classify("rig") is None

base = root / "international-v2-output"
horses_file = base / "horses.json"
horses = json.loads(horses_file.read_text())
samples = json.loads((base / "sample-boards.json").read_text())
ids = {p["id"] for levels in samples.values() for boards in levels.values()
       for sample in boards for p in sample["stage"]["people"]}
by_revision = {}
for q in sorted(ids):
    h = horses[q]
    if h.get("sex") != "male":
        continue
    rev = h.get("revision")
    if not isinstance(rev, int) or not h.get("article"):
        # A historical collapsed value with no revision is not reliable.
        h["sex"] = None
        continue
    if rev in by_revision and by_revision[rev] != q:
        raise ValueError(f"Shared source revision {rev}")
    by_revision[rev] = q
seen = set()
for batch in chunks(by_revision, 15):
    result = api(audit["WP"], action="query", prop="revisions",
                 revids="|".join(map(str, batch)), rvprop="ids|content", rvslots="main")
    for page in result["query"]["pages"]:
        for rev in page.get("revisions", []):
            rid = rev["revid"]
            if rid not in by_revision or rid not in batch:
                continue
            q = by_revision[rid]
            code = rev.get("slots", {}).get("main", {}).get("content")
            if not isinstance(code, str):
                raise ValueError(f"Unavailable source content for {q}")
            raw = clean(infobox(code).get("sex", ""))
            horses[q]["sex"] = classify(raw)
            seen.add(rid)
if seen != set(by_revision):
    raise ValueError("Could not verify all pinned male/gelding source revisions")
horses_file.write_text(json.dumps(horses, ensure_ascii=False, indent=2) + "\n")
print("PREVIEW_HORSE_SEX_COUNTS", dict(collections.Counter(horses[q].get("sex") for q in ids)))
print("PREVIEW_PINNED_SEX_REVISIONS_VERIFIED", len(seen))
