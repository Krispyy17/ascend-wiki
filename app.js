// Ascend wiki: every page is drawn from data/game.json (tools/export.luau). Copy lives in BLURBS; numbers never do.
"use strict";

const BLURBS = {
	home: "Every power, relic, enemy and room in the game, straight from its configs",
	engines: "Hades style boons, one per slot plus as many passives as you find",
	relics: "Small stacking upgrades from elites, treasure and shops",
	enemies: "What spawns, when it starts showing up and how long it takes to drop",
	boss: "The three act bosses, their phases and every attack they throw",
	rooms: "Room kinds, how often they roll and what they hand out",
	weapon: "The AK, its Special, the grenade and the Hammer upgrades",
	systems: "Keywords, rarities and how enemies scale with floors",
	runs: "Every run played, how it went and what got picked",
};
const PAGES = [
	["", "Overview"], ["engines", "Powers"], ["relics", "Relics"], ["enemies", "Enemies"], ["boss", "Bosses"],
	["rooms", "Rooms"], ["weapon", "Weapon"], ["systems", "Systems"], ["runs", "Runs"],
];
const SLOT_ORDER = ["Shot", "Special", "Throw", "Dash", "Passive"];
const SLOT_NAMES = { Shot: "Attack", Throw: "Grenade" };
const slotName = (s) => SLOT_NAMES[s] || s;
const FLOORS = [1, 5, 9, 11, 15, 19, 21, 25, 29];
const LEVELS = [1, 2, 3, 4, 5];
const SNOW = '<svg viewBox="-50 -50 100 100"><g stroke="currentColor" stroke-width="13" stroke-linecap="square">' +
	'<line y1="-44" y2="44"/><line y1="-44" y2="44" transform="rotate(60)"/><line y1="-44" y2="44" transform="rotate(120)"/></g></svg>';

let D = null;
const View = { family: "All", slot: "All", rarity: "All", q: "", tier: "Common", source: "Live", version: "All" };

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const round = (n, p = 1) => (typeof n === "number" ? +n.toFixed(p) : n);
const pct = (n) => round(n * 100, 0) + "%";
const sum = (a) => a.reduce((t, n) => t + n, 0);
const sortBy = (items, key) => [...items].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
const deep = (o, path) => path.split(".").reduce((v, k) => (v == null ? v : v[k]), o);

// colours and icons ------------------------------------------------------------------------------------------------
const famColor = (f) => D.Build.COLORS[f] || "#9aa1aa";
const rarColor = (r) => (D.Build.RARITIES[r] || {}).Color || "#ebebeb";
function famIcon(f, size) {
	const c = famColor(f);
	const style = size ? `width:${size}px;height:${size}px;` : "";
	if (f === "Frost") return `<span class="ico svg" style="${style}--c:${c}">${SNOW}</span>`;
	const img = deep(D.Rewards, `${f}.Icon.Image`);
	if (!img) return `<span class="ico" style="${style}--c:${c};border-radius:50%;-webkit-mask:none;mask:none"></span>`;
	return `<span class="ico" style="${style}--c:${c};--img:url(img/icons/${img.replace("rbxassetid://", "")}.png)"></span>`;
}
function rich(text) {
	return esc(text).replace(/\{(\w+)\}/g, (_, k) => {
		const kw = D.Keywords[k];
		return kw ? `<span class="kw" style="--c:${kw.Color}" title="${esc(kw.Text)}">${k}</span>` : k;
	});
}
const stat = (label, value) => `<span class="stat"><i>${esc(label)}</i>${esc(value)}</span>`;
const rows = (pairs) => `<dl class="rows">${pairs.filter((p) => p[1] != null && p[1] !== "").map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("")}</dl>`;
function table(head, body, nums = []) {
	const th = head.map((h, i) => `<th class="${nums.includes(i) ? "num" : ""}">${esc(h)}</th>`).join("");
	const tr = body.map((r) => `<tr>${r.map((c, i) => `<td class="${nums.includes(i) ? "num" : ""}">${c}</td>`).join("")}</tr>`).join("");
	return `<div class="table-wrap"><table><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`;
}
const meter = (share, c) => `<div class="meter" style="--c:${c || "var(--accent)"}"><i style="width:${Math.min(share * 100, 100)}%"></i></div>`;
const chips = (key, options, colors = {}, names = {}) => options.map((o) =>
	`<button class="chip ${View[key] === o ? "on" : ""}" data-key="${key}" data-value="${esc(o)}">` +
	`${colors[o] ? `<span class="dot" style="--c:${colors[o]}"></span>` : ""}${esc(names[o] || o)}</button>`).join("");
const head = (title, blurb, side = "") => `<div class="head"><div><h1>${esc(title)}</h1><p class="blurb">${esc(blurb)}</p></div>${side}</div>`;

// game maths -------------------------------------------------------------------------------------------------------
const gun = () => D.Weapons[(D.Weapon || {}).DEFAULT_WEAPON] || Object.values(D.Weapons)[0];
// Powers and the grenade give damage as per cent of the gun's base hit (Build HIT_PERCENT).
const hitDamage = (v) => Math.round(v * gun().Stats.Damage * (D.Build.HIT_PERCENT || 0.01));
const scaling = () => Object.values(D.Scaling)[0];
// The act a floor is in: each act is its rooms plus a boss floor (RoomService ReadAct).
const floorAct = (floor) => Math.max(Math.ceil(floor / (scaling().Acts.Rooms + 1)), 1);
// An enemy multiplier on a floor (RoomService BuildFloorPlan GrowScale).
function growScale(rule, floor, players = 1) {
	const grown = 1 + rule.PerFloor * (floor - 1) + (rule.PerAct || 0) * (floorAct(floor) - 1);
	return Math.min(grown * (1 + (rule.PerPlayer || 0) * (players - 1)), rule.Max);
}
const healthScale = (floor, players = 1) => growScale(scaling().Health, floor, players);
const bossScale = (floor) => growScale(scaling().BossHealth || scaling().Health, floor, 1);
const damageScale = (floor) => growScale(scaling().Damage, floor, 1);
function aliveAt(floor) {
	const a = scaling().Alive;
	return Math.min(a.Base + Math.floor((floor - 1) / a.EveryFloors), a.Max) + (a.PerAct || 0) * (floorAct(floor) - 1);
}
function gunNumbers(stats) {
	const rate = stats.FireRate / 60;
	const perShot = stats.Damage * (stats.Pellets || 1);
	const burst = perShot * rate;
	const sustained = (stats.MagazineSize * perShot) / (stats.MagazineSize / rate + stats.ReloadTime);
	return { rate, perShot, burst, sustained };
}
function killTime(health, stats) {
	const g = gunNumbers(stats);
	const shots = Math.ceil(health / g.perShot);
	const reloads = Math.floor((shots - 1) / stats.MagazineSize);
	return { shots, time: (shots - 1) / g.rate + reloads * stats.ReloadTime };
}
function applyMods(stats, mods) {
	const out = JSON.parse(JSON.stringify(stats));
	for (const [k, v] of Object.entries((mods && mods.Multiply) || {})) if (typeof deep(out, k) === "number" && !k.includes(".")) out[k] *= v;
	for (const [k, v] of Object.entries((mods && mods.Add) || {})) if (typeof out[k] === "number") out[k] += v;
	return out;
}
function statValue(cfg, st, level, tier, bare) {
	let v = deep(cfg, st.Key);
	if (typeof v !== "number") return "?";
	const scale = cfg.Families ? 1 : (D.Build.RARITIES[tier] || { Scale: 1 }).Scale;
	if (st.PerLevel) v = v + level - 1;
	else if (st.Grows) v = v * scale * (1 + D.Build.LEVEL_STEP * (level - 1));
	const full = ((D.Enemy || {}).CHILL || { Max: 100 }).Max;
	const shown = st.Hit ? hitDamage(v) : st.Freeze ? Math.ceil(full / Math.max(v, 1e-6) - 1e-6)
		: st.Fill ? pct(v / full) : st.Share ? pct(v) : round(v);
	return (st.Prefix || "") + shown + (bare ? "" : st.Suffix || "");
}
const rosterOf = (name) => scaling().Roster.find((r) => r.Enemy === name);
const nameOf = (e) => e.Title || e.Name;
const relicOrder = () => [...D.Build.RARITY_ORDER, "Cursed"];

// overview ---------------------------------------------------------------------------------------------------------
function pageHome() {
	const c = (o) => Object.keys(o).length;
	const tiles = [[c(D.Engines), "powers"], [c(D.Relics), "relics"], [c(D.Enemies), "enemies"], [c(D.Rooms), "room layouts"],
		[c(D.Events), "events"], [D.Ascension.Default.length, "ascension levels"]];
	const go = PAGES.slice(1).map(([id, name]) => `<a href="#/${id}"><b>${name}</b><p>${esc(BLURBS[id])}</p></a>`).join("");
	return `<section class="hero"><h1>Ascend<span>.</span></h1><p class="blurb">${esc(BLURBS.home)}</p>
		<div class="tiles">${tiles.map(([n, l]) => `<div class="tile"><b>${n}</b><span>${l}</span></div>`).join("")}</div></section>
		<h2>Sections</h2><div class="go">${go}</div>`;
}

// engines ----------------------------------------------------------------------------------------------------------
function engineMatches(e) {
	const fam = View.family;
	if (fam === "Duo" && !e.Families) return false;
	if (fam !== "All" && fam !== "Duo" && e.Element !== fam && !(e.Families || []).includes(fam)) return false;
	if (View.slot !== "All" && e.Slot !== View.slot) return false;
	const q = View.q.trim().toLowerCase();
	return !q || (e.Title + " " + e.Text).toLowerCase().includes(q);
}
function engineIcons(e, size) {
	return e.Families ? `<span style="display:flex;gap:2px">${e.Families.map((f) => famIcon(f, size || 24)).join("")}</span>` : famIcon(e.Element, size);
}
function engineCard(e) {
	const st = (e.Stats || []).map((s) => stat(s.Label, statValue(e, s, 1, "Common"))).join("");
	const tag = e.Families ? `<span class="badge" style="--c:${rarColor("Duo")}">Duo</span>` : "";
	const when = e.Trigger ? `On ${e.Trigger.toLowerCase()}` : e.Rider ? `Rides ${e.Rider}` : "";
	return `<article class="card" style="--c:${famColor(e.Element)}" data-open="engine:${e.Name}">
		<div class="top">${engineIcons(e)}<div><h3>${esc(e.Title)}</h3><div class="sub">${esc(slotName(e.Slot))}${when ? ", " + esc(when) : ""}</div></div>
		<span style="margin-left:auto">${tag}</span></div><p>${rich(e.Text)}</p><div class="foot-row">${st}</div></article>`;
}
function pageEngines() {
	const all = Object.values(D.Engines);
	const fams = ["All", ...D.Build.FAMILIES, "Duo"];
	const colors = Object.fromEntries(D.Build.FAMILIES.map((f) => [f, famColor(f)]));
	colors.Duo = rarColor("Duo");
	const list = sortBy(all.filter(engineMatches), (e) => [D.Build.FAMILIES.indexOf(e.Element), SLOT_ORDER.indexOf(e.Slot), e.Title].join("|"));
	return head("Powers", BLURBS.engines, `<span class="label">${list.length} of ${all.length}</span>`) +
		`<div class="filters">${chips("family", fams, colors)}<span class="gap"></span>${chips("slot", ["All", ...SLOT_ORDER], {}, SLOT_NAMES)}
		<input class="search" placeholder="Search powers" value="${esc(View.q)}"></div>
		<div class="grid">${list.map(engineCard).join("") || '<p class="blurb">Nothing matches</p>'}</div>`;
}
const SKIP_KEYS = new Set(["Name", "Title", "Text", "Stats", "Slot", "Element", "Families", "Effect", "Quiet", "Versus", "Trigger", "Rider", "Requires", "Explosion", "At", "Split", "Fling"]);
function detailPairs(cfg) {
	return Object.entries(cfg).filter(([k, v]) => !SKIP_KEYS.has(k) && (typeof v === "number" || typeof v === "string"))
		.map(([k, v]) => [k, esc(typeof v === "number" ? round(v, 2) : v)]);
}
// What a power or relic waits for before it is offered (its Needs groups, all of them, one of each).
const NEED_SLOTS = ["Shot", "Special", "Throw", "Dash"];
function needOne(n) {
	if (n === "Power") return "any power";
	if (NEED_SLOTS.includes(n)) return `a ${esc(slotName(n))} power`;
	if (D.Engines[n]) return esc(titleOf(n));
	return `a ${rich(`{${n}}`)} power`;
}
function needsText(needs) {
	if (!needs || !needs.length) return null;
	return needs.map((g) => (Array.isArray(g) ? g.map(needOne).join(" or ") : needOne(g))).join(", and ");
}
function drawerEngine(e) {
	const tiers = e.Families ? ["Duo"] : D.Build.RARITY_ORDER;
	if (!tiers.includes(View.tier)) View.tier = tiers[0];
	const body = (e.Stats || []).map((s) => [esc(s.Label + (s.Suffix && !s.Share ? ` (${s.Suffix.trim()})` : "")), ...LEVELS.map((l) => esc(statValue(e, s, l, View.tier, true)))]);
	const facts = [
		["Slot", esc(slotName(e.Slot))], ["Family", esc((e.Families || [e.Element]).join(" and "))],
		["Goes off", e.Trigger ? esc(`When you ${e.Trigger === "Kill" ? "kill an enemy" : "freeze an enemy"}`) : e.Rider ? esc(`With every ${e.Rider} you deal`) : e.At ? esc(e.At === "Start" ? "As the dash starts" : "Where the dash ends") : null],
		["Needs", e.Requires ? rich(`{${e.Requires}}`) + " target" : null],
		["Offered once you have", needsText(e.Needs)],
		["Versus", e.Versus ? rich(`x${e.VersusScale} on {${e.Versus.Status}} with ${e.Versus.On}`) : null],
		["Against", e.AgainstStatus ? rich(`Everything you deal hits {${e.AgainstStatus}} enemies harder (by level below)`) : null],
		["Bomblets", e.Split ? esc(`${e.Splits} that fly ${e.Fling.Min} to ${e.Fling.Max} studs, ${e.Split.Damage} damage in ${e.Split.Radius} studs`) : null],
	];
	return `<div class="lead">${engineIcons(e, 48)}<div><h1>${esc(e.Title)}</h1><span class="label">${esc(e.Name)}</span></div></div>
		<p class="text">${rich(e.Text)}</p>${rows(facts)}
		<h2>By level <small>${e.Families ? "duos are one rarity" : "rarity scales every number that grows"}</small></h2>
		<div class="filters">${chips("tier", tiers, Object.fromEntries(tiers.map((t) => [t, rarColor(t)])))}</div>
		${body.length ? table(["", ...LEVELS.map((l) => "Lv " + l)], body, [1, 2, 3, 4, 5]) : '<p class="blurb">No numbers that grow</p>'}
		<h2>Raw numbers</h2>${rows(detailPairs(e))}`;
}

// relics -----------------------------------------------------------------------------------------------------------
function relicPairs(r) {
	const out = [];
	for (const [k, v] of Object.entries(r)) {
		if (["Name", "Title", "Text", "Rarity"].includes(k)) continue;
		if (k === "Weapon") {
			for (const [m, x] of Object.entries(v.Multiply || {})) out.push([m, "x" + round(x, 2)]);
			for (const [m, x] of Object.entries(v.Add || {})) out.push([m, (x > 0 ? "+" : "") + x]);
			for (const [m, x] of Object.entries((v.Special || {}).Multiply || {})) out.push(["Special " + m, "x" + round(x, 2)]);
		} else if (typeof v === "number") out.push([k, round(v, 2)]);
	}
	return out;
}
function pageRelics() {
	const all = sortBy(Object.values(D.Relics), (r) => relicOrder().indexOf(r.Rarity) + r.Title);
	const list = all.filter((r) => View.rarity === "All" || r.Rarity === View.rarity)
		.filter((r) => !View.q || (r.Title + r.Text).toLowerCase().includes(View.q.toLowerCase()));
	const tiers = relicOrder().filter((t) => all.some((r) => r.Rarity === t));
	const colors = Object.fromEntries(tiers.map((r) => [r, rarColor(r)]));
	const cards = list.map((r) => `<article class="card" style="--c:${rarColor(r.Rarity)}">
		<div class="top"><span class="ico" style="--c:${rarColor(r.Rarity)};-webkit-mask:none;mask:none;width:14px;height:14px;transform:rotate(45deg);border-radius:2px"></span>
		<div><h3>${esc(r.Title)}</h3><div class="sub">${esc(r.Rarity)}, ${(D.Build.RARITIES[r.Rarity] || {}).Price} in shops</div></div></div>
		<p>${rich(r.Text)}</p>${r.Needs ? `<p class="sub">Offered once you have ${needsText(r.Needs)}</p>` : ""}<div class="foot-row">${relicPairs(r).map(([k, v]) => stat(k, v)).join("")}</div></article>`).join("");
	return head("Relics", BLURBS.relics, `<span class="label">${list.length} of ${all.length}</span>`) +
		`<div class="filters">${chips("rarity", ["All", ...tiers], colors)}<input class="search" placeholder="Search relics" value="${esc(View.q)}"></div>
		<div class="grid">${cards}</div>`;
}

// enemies ----------------------------------------------------------------------------------------------------------
function attackLine(e) {
	const out = [];
	const many = (x, one, more) => (x && x.Aims && x.Aims.length > 1 ? `${x.Aims.length} ${more}` : one);
	if (e.Shot) out.push(`Shoots ${many(e.Shot, "a shot", "shots")} for ${e.Shot.Damage} at ${e.Shot.Speed} studs/s`);
	if (e.Bomb && e.Bomb.Range) out.push(`Blows up for ${e.Bomb.Damage} in ${e.Bomb.Radius} studs, ${e.Bomb.EnemyDamage} to enemies`);
	else if (e.Bomb) out.push(`Lobs ${many(e.Bomb, "a bomb", "bombs")}, ${e.Bomb.Damage} in ${+(e.Bomb.Radius * (e.Size || 1)).toFixed(1)} studs`);
	if (!e.Shot && !e.Bomb) out.push(`Slams for ${e.Attack.Damage}, ${e.Attack.Windup}s wind up`);
	if (e.Laser) out.push(`Charges a laser for ${e.Laser.Shot.Damage} over ${e.Laser.Windup}s, aim locked ${e.Laser.Lock}s before it fires`);
	if (e.Fly) out.push(`Flies, circling ${e.Fly.Orbit} studs out`);
	if (e.Aim && e.Aim.Lock) out.push(`Locks aim ${e.Aim.Lock}s before firing`);
	return out;
}
function actChange(part, key, v) {
	if (key === "Repeat") return `${v} slams in a row`;
	if (key === "Aims") return `${v.length} ${part === "Bomb" ? "bombs" : "shots"} at once`;
	if (key === "Cooldown") return `${part === "Laser" ? "laser " : ""}every ${v}s`;
	if (key === "Time" && part === "Bomb") return `bombs land in ${v}s`;
	if (key === "Speed") return `shots at ${v} studs/s`;
	if (key === "Damage") return `${part === "Attack" ? "hits" : part.toLowerCase()} for ${v}`;
	if (key === "Range") return `slams from ${v} studs off`;
	if (key === "Lunge") return `lunges at ${v} studs/s`;
	return `${part} ${key} ${v}`;
}
function actsLines(e) {
	if (!e.Acts) return [];
	return Object.keys(e.Acts).sort().map((act) => `Act ${act} on: ` + Object.entries(e.Acts[act]).flatMap(([part, ch]) => Object.entries(ch).map(([k, v]) => actChange(part, k, v))).join(", "));
}
function enemyCard(e) {
	const r = rosterOf(e.Name);
	const k = killTime(e.Health, gun().Stats);
	return `<article class="card enemy" data-open="enemy:${e.Name}">
		<div class="portrait"><img src="img/enemies/${e.Name}.png" alt="${esc(nameOf(e))}" loading="lazy"></div>
		<div class="top"><div><h3>${esc(nameOf(e))}</h3><div class="sub">${r ? `From floor ${r.FromFloor}, weight ${r.Weight}` : "Boss only"}</div></div></div>
		<p>${attackLine(e).map(esc).join(", ")}</p>
		<div class="foot-row">${stat("Health", e.Health)}${stat("Speed", e.WalkSpeed)}${stat("Money", e.Money)}${stat("AK", `${k.shots} hits, ${round(k.time)}s`)}</div></article>`;
}
function pageEnemies() {
	const list = sortBy(Object.values(D.Enemies).filter((e) => !e.Boss), (e) => (rosterOf(e.Name) || { FromFloor: 99 }).FromFloor);
	const t = scaling().Tough;
	const variants = Object.values(D.Variants).map((v) => `<article class="card enemy">
		<div class="portrait"><img src="img/enemies/Variant_${v.Name}.png" alt="${esc(v.Name)}"></div>
		<div class="top"><div><h3>${esc(nameOf(v))}</h3><div class="sub">Tough variant from floor ${t.FromFloor}</div></div></div>
		<p>${esc(`Any enemy can roll it, ${pct(t.Chance)} chance plus ${pct(t.ChancePerFloor)} a floor, up to ${pct(t.MaxChance)}`)}</p>
		<div class="foot-row">${stat("Health", "x" + v.Health)}${stat("Damage", "x" + v.Damage)}${stat("Speed", "x" + v.Speed)}${stat("Size", "x" + v.Size)}${stat("Money", "+" + v.Money)}</div></article>`).join("");
	const a = scaling().Affix;
	const affixes = Object.values(D.Affixes).map((x) => {
		const what = x.Split ? `Splits into ${x.Split.Count} at ${pct(x.Split.Health)} health each` : x.Shield ? `A shield worth ${pct(x.Shield.Share)} of its health, back at ${x.Shield.Regen} a second` : x.Burn ? `Hits set you burning, ${x.Burn.Dps} a second for ${x.Burn.Time}s` : "";
		return `<article class="card" style="--c:${x.Look.Tint}"><div class="top"><span class="ico" style="--c:${x.Look.Tint};-webkit-mask:none;mask:none;width:14px;height:14px;border-radius:50%"></span>
			<div><h3>${esc(x.Name)}</h3><div class="sub">Elite affix</div></div></div><p>${esc(what)}</p>
			<div class="foot-row">${x.Health ? stat("Health", "x" + x.Health) : ""}${stat("Money", "+" + x.Money)}${x.RelicDrop ? stat("Relic drop", pct(x.RelicDrop)) : ""}</div></article>`;
	}).join("");
	return head("Enemies", BLURBS.enemies) + `<div class="grid">${list.map(enemyCard).join("")}</div>
		<h2>Variants <small>tough versions of any enemy</small></h2><div class="grid">${variants}</div>
		<h2>Affixes <small>${esc(`from floor ${a.FromFloor}, ${pct(a.Chance)} plus ${pct(a.PerFloor)} a floor, up to ${pct(a.Max)}`)}</small></h2><div class="grid">${affixes}</div>`;
}
function drawerEnemy(e) {
	const body = FLOORS.map((f) => {
		const solo = e.Health * healthScale(f, 1), duo = e.Health * healthScale(f, 2);
		const k = killTime(solo, gun().Stats);
		return [f, round(solo, 0), round(duo, 0), k.shots, round(k.time) + "s", "x" + round(damageScale(f), 2)];
	});
	const r = rosterOf(e.Name);
	const facts = [["Health", e.Health], ["Speed", e.WalkSpeed + " studs/s"], ["Money", e.Money], ["Weak spot", Object.keys(e.WeakParts || {}).join(", ")],
		["Keeps", e.Keep ? `${e.Keep.Min} to ${e.Keep.Max} studs away` : null], ["Spawns", r ? `From floor ${r.FromFloor}, weight ${r.Weight}` : "Boss only"],
		["Arrives", `${e.Rise.Mark.Time}s after its mark shows`]];
	return `<div class="lead"><img src="img/enemies/${e.Name}.png" alt="" style="height:90px"><div><h1>${esc(nameOf(e))}</h1></div></div>
		<p class="text">${attackLine(e).map(esc).join(", ")}</p>${rows(facts.map(([k, v]) => [k, v == null ? null : esc(v)]))}
		<h2>By floor <small>AK body shots, solo</small></h2>${table(["Floor", "Solo HP", "Duo HP", "Hits", "Time", "Hits you"], body, [0, 1, 2, 3, 4, 5])}
		${e.Acts ? `<h2>Later acts</h2>${actsLines(e).map((l) => `<p class="text">${esc(l)}</p>`).join("")}` : ""}
		${e.Shot ? `<h2>Shot</h2>${rows(detailPairs(e.Shot))}` : ""}${e.Bomb ? `<h2>Bomb</h2>${rows(detailPairs(e.Bomb))}` : ""}
		${e.Laser ? `<h2>Laser</h2>${rows(detailPairs(Object.fromEntries(Object.entries(e.Laser).filter(([k]) => k !== "Shot"))))}` : ""}
		<h2>Melee</h2>${rows(detailPairs(e.Attack))}`;
}

// boss -------------------------------------------------------------------------------------------------------------
const MOVES = {
	Shackles: (m) => `${m.Count} heavy chain balls home in on every player for ${m.Steer}s, ${m.Shot.Damage} each`,
	Rush: (m) => `${m.Repeat} charges at ${m.Speed} studs/s with no pause, ${m.Damage} each; ${m.Chain ? `each leaves a chain fence that burns ${m.Chain.Burn} for ${m.Chain.Linger}s, and ` : ""}the last ends in a ${m.Slam.Damage} slam`,
	Toll: (m) => `${m.Count} chain rings close in from past the farthest player, each with one gap, ${m.Damage} each`,
	Hook: (m) => `Over ${m.Beyond} studs away or hiding, it yanks itself onto you, ${m.Damage} where it lands`,
	Lockdown: (m) => `A cell of chains round every player that closes as the windup ends and burns ${m.Burn} for ${m.Linger}s${m.Next ? `, then ${m.Next.join(" or ")}` : ""}`,
	Call: (m) => `Calls ${m.Count} ${titleOf(m.Enemy)}s, never more than ${m.Most} up`,
	Faultline: (m) => `${m.Lines} cracks star out to the walls and burn ${m.Burn} for ${m.Linger}s, ${m.Repeat} in a row, each star turned`,
	Boulder: (m) => `A rock lands on you for ${m.Damage}, then rolls on and bounces off ${m.Bounces} wall, ${m.Roll.Damage} if it hits`,
	Upheaval: (m) => `${m.Count} eruptions in a row under every player, ${m.Damage} each`,
	Haul: (m, w) => `Drags everyone within ${m.Range} studs toward it at ${m.Speed} studs/s for ${m.Pull}s, then smashes everything within ${round(m.Radius * w.Size, 1)} studs of it for ${m.Damage}`,
	Sweep: (m, w) => `With you within ${m.Within} studs: a low swing through the half circle in front of it, ${round(m.Radius * w.Size, 1)} studs out, ${m.Damage} damage`,
	Burst: (m, w) => `${m.Shots} quick shots, ${w.Shot.Damage} each`,
	Snipe: (m) => `${m.Repeat} near instant shots in a row at where you are heading, ${m.Shot.Damage} each`,
	Ricochet: (m) => `A shot that glances off up to ${m.Bounces} walls onto you, its whole path shown ${m.Lock}s first, ${m.Shot.Damage} damage`,
	Blink: (m) => `Vanishes and comes out ${m.Behind} studs behind you, slashing the half circle in front of it ${m.Time}s later, ${m.Damage} damage`,
	Afterimage: (m) => `Leaves ${m.Copies} still copies beside it; it and every copy snipe at once, ${m.Shot.Damage} each`,
};
const actBosses = () => scaling().Acts.Bosses || [];
function bossList() {
	const order = (e) => { const i = actBosses().findIndex((l) => l.includes(e.Name)); return i < 0 ? 99 : i; };
	return sortBy(Object.values(D.Enemies).filter((e) => e.Boss), order);
}
const actOf = (name) => actBosses().findIndex((l) => l.includes(name)) + 1;
const arenaOf = (name) => Object.entries(D.Rooms).filter(([, r]) => (r.Bosses || []).includes(name)).map(([n]) => n).join(", ");
function bossFacts(w) {
	const b = w.Boss;
	const enraged = b.Enraged && `${b.Enraged.Below ? `Below ${pct(b.Enraged.Below)} health` : "Once every plate is gone"}, moves come ${pct(1 - b.Enraged.Pace)} faster`;
	const stun = b.Stun && `A charge into a wall stuns it ${b.Stun.Time}s, taking x${b.Stun.Scale} damage${b.VaultFrom ? `; from phase ${b.VaultFrom} it kicks off the wall into a leap instead` : ""}`;
	const dodge = b.Dodge && `Losing ${pct(b.Dodge.Share)} of its health within ${b.Dodge.Window}s makes it sidestep, once every ${b.Dodge.Cooldown}s`;
	const armor = w.Armor && `While any plate is on, its body takes x${w.Armor.Body}; a gun hit on a plate deals x${w.Armor.Plate} and wears that plate down`;
	return [["Enraged", enraged], ["Wall stun", stun], ["Dodge", dodge], ["Armor", armor], ["Between moves", b.Gap + "s"]].map(([k, v]) => [k, v ? esc(v) : null]);
}
function plateTable(w) {
	if (!w.Plates) return "";
	const p = w.Boss.Plate;
	const body = w.Plates.map((x) => [`<b>${esc(x.Name)}</b>`, esc(x.On), round(w.Health * p.Share, 0), esc(x.Unlocks)]);
	return `<h2>Plates <small>${esc(`breaking one staggers it ${p.Stagger}s taking x${p.Scale}, and adds an attack`)}</small></h2>${table(["Plate", "On", "Health", "Adds"], body, [2])}`;
}
function bossSection(w) {
	const b = w.Boss, act = actOf(w.Name), k = killTime(w.Health, gun().Stats);
	const phases = b.Phases.map((p, i) => `<div class="phase"><b>Phase ${i + 1}</b> <span class="label">${p.Below >= 1 ? "from the start" : `below ${pct(p.Below)} health`}${p.Chain ? ", chained" : ""}${p.Repeat ? ", " + Object.entries(p.Repeat).map(([k, v]) => `${k} x${v}`).join(", ") : ""}</span>
		<div class="pattern">${p.Pattern.map((m) => `<span>${esc(m)}</span>`).join("")}</div></div>`).join("");
	const moves = Object.entries(MOVES).filter(([n]) => b[n]).map(([n, f]) => [`<b>${n}</b>`, esc(f(b[n], w)), round(b[n].Windup, 2) + "s", round(b[n].Recover, 2) + "s"]);
	const facts = [["Health", w.Health], ["Size", "x" + w.Size], ["Speed", w.WalkSpeed + " studs/s"], ["Money", w.Money], ["Arena", arenaOf(w.Name)], ["AK alone", `${k.shots} hits, ${round(k.time, 0)}s`]];
	return `<h2 class="boss-name">${esc(b.Title || nameOf(w))} <small>${act ? `act ${act}` : "not in an act"}</small></h2>
		<div class="grid" style="grid-template-columns:minmax(240px,320px) 1fr;align-items:start">
		<article class="card enemy" style="cursor:default"><div class="portrait" style="height:220px"><img src="img/enemies/${w.Name}.png" alt="" style="height:210px"></div>
		${rows(facts.map(([a, v]) => [a, v ? esc(v) : null]))}</article>
		<div><div class="phases">${phases}</div>${rows(bossFacts(w))}</div></div>
		${plateTable(w)}<h2>Moves <small>${esc(b.Title || nameOf(w))}</small></h2>${table(["Move", "What it does", "Wind up", "Recover"], moves, [2, 3])}`;
}
function pageBoss() {
	const list = bossList();
	if (!list.length) return head("Bosses", "No boss in the export");
	return head("Bosses", BLURBS.boss) + list.map(bossSection).join("");
}

// rooms ------------------------------------------------------------------------------------------------------------
function pageRooms() {
	const kinds = sortBy(Object.values(D.Kinds), (k) => -k.Weight);
	const total = sum(kinds.map((k) => k.Weight));
	const kindRows = kinds.map((k) => {
		const extra = [k.AffixChance && `${pct(k.AffixChance)} affixes`, k.Count && `x${k.Count} enemies`, k.RewardRarity && `${k.RewardRarity} reward`, k.Heal && `heals ${pct(k.Heal)}`, k.Restore && `heals everyone ${pct(k.Restore)} on arrival`, k.Bargain && `the ${k.Bargain.toLowerCase()} again`, k.Repeat === false && "never twice in a row", k.Chests && `chests ${pct(k.Chests.Chance)}, up to ${k.Chests.Most}`, k.RewardMix && `relic pick of ${k.RewardMix.join(", ")}`, k.AlsoReward && `then a ${(deep(D.Rewards, `${k.AlsoReward}.Title`) || k.AlsoReward).toLowerCase()} pick`].filter(Boolean).join(", ");
		return [`<b style="color:${k.Color || "inherit"}">${esc(k.Title)}</b>`, k.Weight ? meter(k.Weight / total, k.Color) : '<span class="label">fixed</span>', k.Weight ? pct(k.Weight / total) : "", k.FromFloor, esc(deep(D.Rewards, `${k.Reward}.Title`) || k.Reward || ""), esc(extra)];
	});
	const myst = D.Kinds.Mystery && D.Kinds.Mystery.Becomes;
	const mystTotal = myst ? sum(Object.values(myst)) : 1;
	const events = Object.values(D.Events).map((ev) => `<article class="card" style="cursor:default"><h3>${esc(ev.Name)}</h3>
		${ev.Deals.map((d) => `<p>${d.Tier ? `<span class="label">tier ${d.Tier}</span> ` : ""}<b style="color:var(--text)">${esc(d.Title)}</b>, ${esc(d.Text)}</p>`).join("")}</article>`).join("");
	const shop = Object.values(D.Shops)[0];
	const slots = shop ? shop.Slots.map((s) => Object.keys(s)[0]) : [];
	const items = Object.values(D.Items).filter((i) => !i.Free).map((i) => [`<b style="color:${i.Color}">${esc(i.Title)}</b>`, esc(i.Text || "A random relic"), i.Kind === "Relic" ? D.Build.RARITY_ORDER.map((r) => `${r} ${D.Build.RARITIES[r].Price}`).join(", ") : i.PerFloor ? `${i.Price}, plus ${i.PerFloor} a floor` : i.Rise ? `${i.Price}, plus ${i.Rise} each use` : i.Price]);
	const acts = scaling().Acts;
	const encs = sortBy(Object.values(D.Encounters || {}), (e) => e.FromFloor);
	const encTotal = sum(encs.map((e) => e.Weight)) || 1;
	const encRows = encs.map((e) => {
		const t = e.Tough;
		const what = [e.Count && `x${e.Count} enemies`, e.Health && `x${e.Health} health`, e.Least && `at least ${e.Least}`, e.Waves && `${e.Waves} waves at most`, e.MaxAlive && `${e.MaxAlive} more alive at once`, t && (t.Chance >= 1 ? "every enemy Greater" : t.Limit === 0 ? "no Greater enemies" : ""), e.Money && `x${e.Money} money each`].filter(Boolean).join(", ") || "the floor as it comes";
		return [`<b>${esc(e.Name)}</b>`, meter(e.Weight / encTotal), pct(e.Weight / encTotal), e.FromFloor, esc((e.Kinds || []).join(", ")), esc(what)];
	});
	const layouts = Object.entries(D.Rooms).map(([n, r]) => `<article class="card" style="cursor:default"><h3>${esc(n)}</h3><div class="foot-row">${(r.Kinds || []).map((k) => stat("", k)).join("")}${(r.Bosses || []).map((b) => stat("Boss", titleOf(b))).join("")}</div></article>`).join("");
	return head("Rooms", BLURBS.rooms, `<span class="label">${acts.Count} acts of ${acts.Rooms} rooms, a boss at the end of each${acts.Crossing ? `, every act after the first opening on a ${(deep(D.Kinds, `${acts.Crossing}.Title`) || acts.Crossing)}` : ""}</span>`) +
		`<h2>Room kinds <small>chance among the rolled ones</small></h2>${table(["Kind", "", "Chance", "From floor", "Reward", "Also"], kindRows, [2, 3])}
		${encRows.length ? `<h2>Encounters <small>what kind of fight a room is, rolled as it begins</small></h2>${table(["Encounter", "", "Chance", "From floor", "Rooms", "What changes"], encRows, [2, 3])}` : ""}
		${myst ? `<h2>Mystery rooms <small>what they turn into</small></h2>${table(["Becomes", "", "Chance"], Object.entries(myst).map(([k, v]) => [esc(k), meter(v / mystTotal), pct(v / mystTotal)]), [2])}` : ""}
		<h2>Shop <small>${esc(slots.join(", "))}</small></h2>${table(["Item", "What", "Price"], items, [2])}
		<h2>Events</h2><div class="grid">${events}</div>
		<h2>Layouts <small>one is picked at random for each room of its kind</small></h2><div class="grid">${layouts}</div>
		<h2>Ascension <small>each level adds to the ones before</small></h2>${table(["Level", "Change"], D.Ascension.Default.map((a, i) => [i + 1, esc(a.Text)]), [0])}`;
}

// weapon -----------------------------------------------------------------------------------------------------------
function pageWeapon() {
	const w = gun(), s = w.Stats, g = gunNumbers(s), sp = w.Special, gr = D.Throws.Grenade;
	const gunKey = Object.keys(D.Weapons).find((k) => D.Weapons[k] === w);
	const hammer = Object.values(D.Hammer || {}).filter((m) => !m.Gun || m.Gun === gunKey);
	const fireModes = hammer.filter((m) => m.Group === "FireMode");
	const groups = {};
	for (const m of hammer) if (m.Group && m.Group !== "FireMode") (groups[m.Group] = groups[m.Group] || []).push(m.Title);
	const groupNotes = Object.values(groups).filter((t) => t.length > 1).map((t) => `<p class="blurb">You can only hold one of ${esc(t.join(", "))}.</p>`).join("");
	const hammerRows = sortBy(hammer.filter((m) => m.Group !== "FireMode"), (m) => `${m.Move || ""} ${m.Title}`).map((m) => [`<b>${esc(m.Title)}</b>${m.Group && groups[m.Group] && groups[m.Group].length > 1 ? ` <span class="label">one of</span>` : ""}`, esc(m.Move || "Gun"), rich(m.Text)]);
	const modes = [["Default", s], ...fireModes.map((m) => [m.Title, applyMods(s, m.Weapon)])].map(([n, st]) => {
		const x = gunNumbers(st);
		return [`<b>${esc(n)}</b>`, round(st.Damage), st.Pellets || 1, round(st.FireRate, 0), st.MagazineSize, round(x.burst, 0), round(x.sustained, 0)];
	});
	return head(w.Name, BLURBS.weapon) +
		`<div class="tiles">${[[s.Damage, "damage a shot"], [s.FireRate, "rounds a minute"], [s.MagazineSize, "magazine"], [s.ReloadTime + "s", "reload"], [round(g.burst, 0), "damage a second firing"], [round(g.sustained, 0), "with reloads"]]
			.map(([n, l]) => `<div class="tile"><b>${n}</b><span>${l}</span></div>`).join("")}</div>
		<div class="grid" style="margin-top:22px">
		<article class="card" style="cursor:default"><h3>${esc(sp.Title)} <span class="label">right click</span></h3><p>${esc(sp.Text)}</p>
			<div class="foot-row">${stat("Damage a round", round(s.Damage * sp.RoundScale))}${stat("Most rounds", sp.MostRounds)}${stat("Knock", sp.Knock)}${stat("Gun back", sp.Recovery + "s")}</div></article>
		<article class="card" style="cursor:default"><h3>${esc(gr.Title)} <span class="label">Q</span></h3><p>${rich(gr.Text)}</p>
			<div class="foot-row">${stat("Damage", hitDamage(gr.Damage))}${stat("Edge", pct(gr.Edge))}${stat("Radius", gr.Radius)}</div></article></div>
		<h2>Hammer <small>upgrades for the ${esc(w.Name)} from Hammer rooms, each one at most once</small></h2>${table(["Upgrade", "Changes", "What it does"], hammerRows)}${groupNotes}
		${fireModes.length ? `<h2>Fire modes <small>Hammer upgrades that change how the gun fires</small></h2>${table(["Mode", "Damage", "Pellets", "Rate", "Mag", "DPS", "With reloads"], modes, [1, 2, 3, 4, 5, 6])}` : ""}`;
}

// systems ----------------------------------------------------------------------------------------------------------
function pageSystems() {
	const kw = Object.values(D.Keywords).map((k) => [`<b style="color:${k.Color}">${esc(k.Name)}</b>`, esc(k.Text)]);
	const rar = relicOrder().map((r) => D.Build.RARITIES[r] || {});
	const rarTotal = sum(rar.map((r) => r.Weight || 0)) || 1, relicTotal = sum(rar.map((r) => r.RelicWeight || 0)) || 1;
	const rarRows = relicOrder().map((r) => { const x = D.Build.RARITIES[r] || {}; return [`<b style="color:${x.Color}">${r}</b>`, pct((x.Weight || 0) / rarTotal), pct((x.RelicWeight || 0) / relicTotal), "x" + x.Scale, x.Price]; });
	const sc = scaling();
	const floorRows = FLOORS.map((f) => [`${f} <small>act ${floorAct(f)}</small>`, "x" + round(healthScale(f, 1), 2), "x" + round(healthScale(f, 2), 2), "x" + round(healthScale(f, 4), 2), "x" + round(bossScale(f), 2), "x" + round(damageScale(f), 2), aliveAt(f),
		f >= sc.Tough.FromFloor ? pct(Math.min(sc.Tough.Chance + sc.Tough.ChancePerFloor * (f - sc.Tough.FromFloor), sc.Tough.MaxChance)) : "0%",
		f >= sc.Affix.FromFloor ? pct(Math.min(sc.Affix.Chance + sc.Affix.PerFloor * (f - sc.Affix.FromFloor), sc.Affix.Max)) : "0%"]);
	return head("Systems", BLURBS.systems) +
		`<h2>Keywords</h2>${table(["Keyword", "Means"], kw)}
		<h2>Rarities <small>powers roll one, relics have one</small></h2>${table(["Rarity", "Power chance", "Relic chance", "Power numbers", "Shop price"], rarRows, [1, 2, 3, 4])}
		<h2>Power levels</h2><p class="blurb">Each level adds ${pct(D.Build.LEVEL_STEP)} of the base number, so level 5 is x${round(1 + D.Build.LEVEL_STEP * 4, 1)}</p>
		<h2>Scaling by floor <small>enemy health and damage, solo unless it says</small></h2>${table(["Floor", "HP solo", "HP duo", "HP 4 players", "Boss HP", "Damage", "At once", "Brute chance", "Affix chance"], floorRows, [1, 2, 3, 4, 5, 6, 7, 8])}`;
}

// runs -------------------------------------------------------------------------------------------------------------
// data/runs.json is copied from the game's run logs by tools/runs.py; the site works without it.
let R = { Runs: [] };
const RESULT_COLORS = { Won: "#8fd16a", Lost: "#e8655a", Abandoned: "#9aa1aa" };
const SOURCE_COLORS = { Gun: "#66c0f4", Special: "#c79bff", Burning: "#ff8a3d", Other: "#6b7280" };
const PICK_KINDS = [["Engine", "Powers"], ["Relic", "Relics"], ["Hammer", "Hammer mods"], ["Event", "Deals"]];
const clock = (s) => (s == null ? "?" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);
const when = (t) => new Date(t * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const bump = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; return o; };
const pairs = (o) => (Array.isArray(o) ? [] : Object.entries(o || {}));
const resultTag = (r) => `<b style="color:${RESULT_COLORS[r] || "inherit"}">${esc(r || "?")}</b>`;
function titleOf(name) {
	const [ev, choice] = String(name).split(":");
	if (choice) return deep(D.Events, `${ev}.Deals.${choice - 1}.Title`) || name;
	for (const set of [D.Engines, D.Relics, D.Hammer, D.Enemies]) if (set && set[name] && set[name].Title) return set[name].Title;
	return name;
}
const sourceColor = (s) => SOURCE_COLORS[s] || (D.Engines[s] ? famColor(D.Engines[s].Element) : "#9aa1aa");

function runsShown() {
	return R.Runs.filter((r) => (View.source === "All" || (View.source === "Studio") === !!r.Studio) &&
		(View.version === "All" || String(r.Version) === View.version));
}
function tallyPicks(t, p, won) {
	for (const pick of p.Picks || []) {
		const kind = t.picks[pick.Kind] || (t.picks[pick.Kind] = {});
		for (const name of pick.Offered || []) (kind[name] || (kind[name] = { offered: 0, taken: 0, wins: 0 })).offered++;
		const took = kind[pick.Took] || (kind[pick.Took] = { offered: 0, taken: 0, wins: 0 });
		took.taken++;
		if (won) took.wins++;
	}
}
function tallyRuns(runs) {
	const t = { picks: {}, dealt: {}, taken: {}, downs: {}, rooms: {}, ends: {} };
	for (const run of runs) {
		if (run.Result === "Lost") bump(t.ends, run.Floor);
		for (const room of run.Rooms || []) {
			const k = t.rooms[room.Kind] || (t.rooms[room.Kind] = { n: 0, clear: 0, clearN: 0, taken: 0, downs: 0 });
			k.n++; k.taken += room.Taken; k.downs += room.Downs;
			if (room.Cleared != null) { k.clear += room.Cleared; k.clearN++; }
		}
		for (const p of run.Players || []) {
			pairs(p.Dealt).forEach(([s, n]) => bump(t.dealt, s, n));
			pairs(p.Taken).forEach(([s, n]) => bump(t.taken, s, n));
			if (p.DownedBy) bump(t.downs, p.DownedBy);
			tallyPicks(t, p, run.Result === "Won");
		}
	}
	return t;
}
function shareRows(map, label) {
	const total = sum(Object.values(map)) || 1;
	return sortBy(Object.entries(map), ([, n]) => -n).map(([s, n]) => [`<b>${esc(label ? label(s) : titleOf(s))}</b>`, round(n, 0), pct(n / total), meter(n / total, sourceColor(s))]);
}
function pickTable(kind, rows) {
	const list = sortBy(Object.entries(rows), ([, x]) => -x.taken).map(([name, x]) =>
		[`<b>${esc(titleOf(name))}</b>`, x.offered, x.taken, x.offered ? pct(x.taken / x.offered) : "-", x.taken ? pct(x.wins / x.taken) : "-"]);
	return list.length ? table([kind, "Offered", "Taken", "Taken when offered", "Won when taken"], list, [1, 2, 3, 4]) : "";
}
function runRow(r) {
	const names = (r.Players || []).map((p) => esc(p.Name)).join(", ");
	return `<tr data-open="run:${esc(r.Key)}" style="cursor:pointer"><td>${esc(when(r.Started))}</td><td>${resultTag(r.Result)}</td>` +
		`<td class="num">${r.Ascension}</td><td>Act ${r.Act}, floor ${r.Floor}</td><td class="num">${clock(r.Seconds)}</td><td>${names}</td>` +
		`<td class="num">${r.Version}${r.Studio ? " studio" : ""}</td></tr>`;
}
function pageRuns() {
	const versions = [...new Set(R.Runs.map((r) => String(r.Version)))].sort((a, b) => b - a).slice(0, 6);
	const filters = `<div class="filters">${chips("source", ["Live", "Studio", "All"])}<span class="gap"></span>${chips("version", ["All", ...versions])}</div>`;
	if (!R.Runs.length) return head("Runs", BLURBS.runs) + `<p class="blurb">No runs copied yet</p>`;
	const runs = runsShown(), t = tallyRuns(runs);
	const won = runs.filter((r) => r.Result === "Won").length;
	const avg = (f) => (runs.length ? sum(runs.map(f)) / runs.length : 0);
	const tiles = [[runs.length, "runs"], [runs.length ? pct(won / runs.length) : "-", "won"], [round(avg((r) => r.Floor), 1), "floors reached"],
		[clock(Math.round(avg((r) => r.Seconds || 0))), "a run"]];
	const rooms = sortBy(Object.entries(t.rooms), ([, k]) => -k.n).map(([kind, k]) =>
		[`<b>${esc(kind)}</b>`, k.n, k.clearN ? clock(Math.round(k.clear / k.clearN)) : "-", round(k.taken / k.n, 0), round(k.downs / k.n, 2)]);
	const ends = sortBy(Object.entries(t.ends), ([f]) => +f).map(([f, n]) => [f, n]);
	const body = runs.slice(0, 200).map(runRow).join("");
	return head("Runs", BLURBS.runs) + filters +
		`<div class="tiles">${tiles.map(([n, l]) => `<div class="tile"><b>${n}</b><span>${l}</span></div>`).join("")}</div>
		<h2>Every run <small>newest first, from ${esc(R.Fetched || "?")}</small></h2>
		<div class="table-wrap"><table><thead><tr><th>Started</th><th>Result</th><th class="num">Ascension</th><th>Reached</th><th class="num">Time</th><th>Players</th><th class="num">Version</th></tr></thead><tbody>${body}</tbody></table></div>
		<h2>Damage dealt <small>by where it came from</small></h2>${table(["Source", "Damage", "Share", ""], shareRows(t.dealt), [1, 2])}
		<h2>Damage taken <small>by what hit</small></h2>${table(["From", "Damage", "Share", ""], shareRows(t.taken), [1, 2])}
		<h2>Last downed by</h2>${table(["Enemy", "Times", "Share", ""], shareRows(t.downs), [1, 2])}
		${PICK_KINDS.map(([k, label]) => (t.picks[k] ? `<h2>${label} <small>picks</small></h2>${pickTable(label.replace(/s$/, ""), t.picks[k])}` : "")).join("")}
		<h2>Rooms <small>averages per room</small></h2>${table(["Kind", "Played", "Clear time", "Damage taken", "Downs"], rooms, [1, 2, 3, 4])}
		${ends.length ? `<h2>Where lost runs end</h2>${table(["Floor", "Runs"], ends, [0, 1])}` : ""}`;
}
function buildLines(b) {
	if (!b) return "<p class=\"blurb\">No build noted</p>";
	const engines = pairs(b.Engines).map(([slot, e]) => [esc(slot), `${esc(titleOf(e.Name))} <span class="label">level ${e.Level}</span>`]);
	const passives = pairs(b.Passives).map(([n, lv]) => [`Passive`, `${esc(titleOf(n))} <span class="label">level ${lv}</span>`]);
	const relics = pairs(b.Relics).map(([n, c]) => esc(titleOf(n)) + (c > 1 ? ` x${c}` : "")).join(", ");
	const mods = (Array.isArray(b.Mods) ? b.Mods : []).map((m) => esc(titleOf(m))).join(", ");
	return rows([...engines, ...passives, ["Relics", relics || "-"], ["Hammer", mods || "-"]]);
}
function drawerPlayer(p) {
	const dealt = shareRows(Object.fromEntries(pairs(p.Dealt)));
	const picks = (p.Picks || []).map((k) => [k.Floor, esc(k.Kind), `<b>${esc(titleOf(k.Took))}</b>`, (k.Offered || []).filter((o) => o !== k.Took).map((o) => esc(titleOf(o))).join(", ")]);
	const facts = [["Kills", p.Kills], ["Downs", p.Downs], ["Last downed by", p.DownedBy ? esc(titleOf(p.DownedBy)) : null], ["Money earned", p.Money], ["Left on floor", p.Left]];
	return `<h2>${esc(p.Name)}</h2>${rows(facts.map(([k, v]) => [k, v == null ? null : String(v)]))}
		<h2>Build</h2>${buildLines(p.Build)}
		${dealt.length ? `<h2>Damage dealt</h2>${table(["Source", "Damage", "Share", ""], dealt, [1, 2])}` : ""}
		${picks.length ? `<h2>Picks</h2>${table(["Floor", "Kind", "Took", "Passed on"], picks, [0])}` : ""}`;
}
function drawerRun(key) {
	const r = R.Runs.find((x) => x.Key === key);
	if (!r) return null;
	const doorText = (d) => d.startsWith("Engine:") ? d.slice(7) + " power" : d;
	const downText = (m) => m.Downs ? `${m.Downs}${m.DownedBy ? ` <span class="label">${m.DownedBy.map((n) => esc(titleOf(n))).join(", ")}</span>` : ""}` : m.Downs;
	const rooms = (r.Rooms || []).map((m) => [m.Floor, esc(m.Kind), esc(m.Room), clock(m.Seconds), m.Cleared != null ? clock(m.Cleared) : "-", m.Kills, m.Taken, downText(m), esc((m.Doors || []).map(doorText).join(", ") || "-")]);
	const facts = [["Result", resultTag(r.Result)], ["Ascension", r.Ascension], ["Reached", `Act ${r.Act}, floor ${r.Floor}`], ["Time", clock(r.Seconds)],
		["Started", esc(when(r.Started))], ["Version", `${r.Version}${r.Studio ? ", played in Studio" : ""}`]];
	const killed = sortBy(pairs(r.Killed), ([, n]) => -n).map(([n, c]) => `${esc(titleOf(n))} ${c}`).join(", ");
	return `<div class="lead"><div><h1>Run ${esc(when(r.Started))}</h1></div></div>${rows(facts.map(([k, v]) => [k, String(v)]))}
		<p class="text">${killed ? `Killed ${killed}` : ""}</p>
		${(r.Players || []).map(drawerPlayer).join("")}
		${rooms.length ? `<h2>Rooms</h2>${table(["Floor", "Kind", "Room", "Time", "Cleared in", "Kills", "Taken", "Downs", "Doors after"], rooms, [0, 3, 4, 5, 6, 7])}` : ""}`;
}

// shell ------------------------------------------------------------------------------------------------------------
const RENDER = { "": pageHome, engines: pageEngines, relics: pageRelics, enemies: pageEnemies, boss: pageBoss, rooms: pageRooms, weapon: pageWeapon, systems: pageSystems, runs: pageRuns };
const DRAWERS = { engine: (n) => D.Engines[n] && drawerEngine(D.Engines[n]), enemy: (n) => D.Enemies[n] && drawerEnemy(D.Enemies[n]), run: drawerRun };
const State = { page: null, open: null, typing: false };

function route() {
	const [, page = "", open = ""] = location.hash.replace(/^#/, "").split("/");
	if (page !== State.page) { View.q = ""; View.family = "All"; View.slot = "All"; View.rarity = "All"; }
	State.page = RENDER[page] ? page : "";
	State.open = open ? decodeURIComponent(open) : null;
	draw();
}
function draw() {
	$("#page").innerHTML = RENDER[State.page]();
	document.querySelectorAll("#nav a").forEach((a) => a.classList.toggle("on", a.dataset.page === State.page));
	const [kind, name] = (State.open || "").split(":");
	const html = State.open && DRAWERS[kind] ? DRAWERS[kind](name) : null;
	$("#drawer").hidden = $("#shade").hidden = !html;
	if (html) $("#drawer-body").innerHTML = html;
	const box = $("#page input.search");
	if (box && State.typing) { box.focus(); box.setSelectionRange(View.q.length, View.q.length); }
	State.typing = false;
}
function onClick(ev) {
	const chip = ev.target.closest(".chip");
	if (chip) { View[chip.dataset.key] = chip.dataset.value; draw(); return; }
	const card = ev.target.closest("[data-open]");
	if (card) { location.hash = `#/${State.page}/${encodeURIComponent(card.dataset.open)}`; return; }
}
function closeDrawer() { location.hash = `#/${State.page}`; }

async function start() {
	$("#nav").innerHTML = PAGES.map(([id, name]) => `<a href="#/${id}" data-page="${id}">${name}</a>`).join("");
	D = await (await fetch("data/game.json", { cache: "no-cache" })).json();
	try { R = await (await fetch("data/runs.json", { cache: "no-cache" })).json(); } catch { R = { Runs: [] }; }
	$("#stamp").textContent = `Exported from the game ${D.Exported}`;
	document.addEventListener("click", onClick);
	$("#page").addEventListener("input", (ev) => { if (ev.target.matches("input.search")) { View.q = ev.target.value; State.typing = true; draw(); } });
	$("#close").addEventListener("click", closeDrawer);
	$("#shade").addEventListener("click", closeDrawer);
	document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && State.open) closeDrawer(); });
	$("#menu").addEventListener("click", () => $("#nav").classList.toggle("open"));
	$("#nav").addEventListener("click", () => $("#nav").classList.remove("open"));
	window.addEventListener("hashchange", route);
	route();
}
start();
