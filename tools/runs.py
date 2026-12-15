# Ascend run logs: copies every run the game saved (RunLogService, data store "RunLogs") into data/runs.json through
# Open Cloud. Needs a read-only API key (scopes universe-datastores.objects:list and :read on this experience), from the
# ASCEND_RUNLOGS_KEY environment variable or the file ~/.ascend/runlogs.key. The key never goes in this folder.
# Runs already copied are kept and not fetched again. Run: python tools/runs.py (tools/build.py runs it too).
# Without a key, copy them through Studio instead: tools/export_runs.luau, then --merge <file> (--keys lists the known ones).
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "data", "runs.json")
UNIVERSE = "10782972338"
STORE = "RunLogs"
BASE = f"https://apis.roblox.com/cloud/v2/universes/{UNIVERSE}/data-stores/{STORE}"
KEY_ENV = "ASCEND_RUNLOGS_KEY"
KEY_FILE = os.path.join(os.path.expanduser("~"), ".ascend", "runlogs.key")
AGENT = "ascend-wiki-build/1.0"
GAP = 0.25
TRIES = 4
RETRY_CODES = (429, 500, 502, 503, 504)


def read_key():
	key = os.environ.get(KEY_ENV, "").strip()
	if key:
		return key
	if os.path.exists(KEY_FILE):
		with open(KEY_FILE, encoding="utf-8") as handle:
			return handle.read().strip() or None
	return None


def call(url, key):
	for attempt in range(TRIES):
		request = urllib.request.Request(url, headers={"x-api-key": key, "User-Agent": AGENT})
		try:
			with urllib.request.urlopen(request, timeout=30) as reply:
				return json.load(reply)
		except urllib.error.HTTPError as error:
			if error.code in RETRY_CODES and attempt < TRIES - 1:
				time.sleep(2 * 2 ** attempt)
				continue
			raise


def list_ids(key):
	ids, token = [], None
	while True:
		query = {"maxPageSize": 256}
		if token:
			query["pageToken"] = token
		page = call(BASE + "/entries?" + urllib.parse.urlencode(query), key)
		ids += [entry["id"] for entry in page.get("dataStoreEntries", []) if entry.get("id")]
		token = page.get("nextPageToken")
		if not token:
			return ids
		time.sleep(GAP)


def load_cached():
	if not os.path.exists(OUT):
		return {}
	with open(OUT, encoding="utf-8") as handle:
		return {run["Key"]: run for run in json.load(handle).get("Runs", []) if run.get("Key")}


def read_value(entry):
	value = entry.get("value")
	if isinstance(value, str):
		try:
			value = json.loads(value)
		except ValueError:
			return None
	return value if isinstance(value, dict) and value.get("Key") else None


def save(runs):
	ordered = sorted(runs.values(), key=lambda run: run["Key"], reverse=True)
	stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
	with open(OUT, "w", encoding="utf-8") as handle:
		json.dump({"Fetched": stamp, "Runs": ordered}, handle, separators=(",", ":"))
	return len(ordered)


# What an entry that held no readable run looked like: field names and types only (the job's log is public).
def describe(entry):
	value = entry.get("value")
	shape = f"value is {type(value).__name__}"
	if isinstance(value, dict):
		shape += f" with fields {sorted(value)[:12]}"
	elif isinstance(value, str):
		shape += f" of {len(value)} characters"
	return f"entry fields {sorted(entry)}, {shape}"


# Open Cloud names an entry "<scope>/<key>" (scope "global" unless the game set one): the run's own Key is the last part.
def split_id(entry_id):
	scope, _, key = entry_id.rpartition("/")
	return scope, key


def entry_url(entry_id):
	scope, key = split_id(entry_id)
	place = f"/scopes/{urllib.parse.quote(scope, safe='')}" if scope else ""
	return BASE + place + "/entries/" + urllib.parse.quote(key, safe="")


# One entry's run and None, or None and why not (gone since it was listed, or not a run) so one bad entry can't stall
# every later copy.
def read_entry(entry_id, key):
	try:
		entry = call(entry_url(entry_id), key)
	except urllib.error.HTTPError as error:
		if error.code == 404:
			return None, "not found (404)"
		raise
	value = read_value(entry)
	return (value, None) if value else (None, describe(entry))


def fetch_runs():
	key = read_key()
	if not key:
		print(f"run logs skipped: no key (set {KEY_ENV} or put it in {KEY_FILE})")
		return
	runs = load_cached()
	try:
		new = [entry_id for entry_id in list_ids(key) if split_id(entry_id)[1] not in runs]
		added = 0
		for entry_id in new:
			value, why = read_entry(entry_id, key)
			if value:
				runs[value["Key"]] = value
				added += 1
			else:
				print(f"run logs: skipped {entry_id}: {why}")
			time.sleep(GAP)
	except urllib.error.HTTPError as error:
		hint = " (check the key's scopes and that this experience is added to it)" if error.code in (401, 403) else ""
		print(f"run logs: Open Cloud said {error.code}{hint}; kept {len(runs)} already copied")
		return
	if not added:
		print(f"run logs: none new, {len(runs)} in all")
		return
	print(f"run logs: {added} new, {save(runs)} in all")


def merge(path):
	runs = load_cached()
	with open(path, encoding="utf-8") as handle:
		new = [run for run in json.load(handle).get("Runs", []) if isinstance(run, dict) and run.get("Key")]
	for run in new:
		runs[run["Key"]] = run
	print(f"run logs: merged {len(new)}, {save(runs)} in all")


def print_keys():
	print("{" + ", ".join(json.dumps(key) for key in sorted(load_cached())) + "}")


if __name__ == "__main__":
	if len(sys.argv) > 2 and sys.argv[1] == "--merge":
		merge(sys.argv[2])
	elif len(sys.argv) > 1 and sys.argv[1] == "--keys":
		print_keys()
	else:
		fetch_runs()
