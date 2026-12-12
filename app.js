// Ascend wiki: every page is drawn from data/game.json (tools/export.luau). Copy lives in BLURBS; numbers never do.
"use strict";

const BLURBS = {
	home: "Every engine, relic, enemy and room in the game, straight from its configs",
	engines: "Hades style boons, one per slot plus as many passives as you find",
	relics: "Small stacking upgrades from elites, treasure and shops",
	enemies: "What spawns, when it starts showing up and how long it takes to drop",
	boss: "The act boss, its phases and every attack it throws",
	rooms: "Room kinds, how often they roll and what they hand out",
	weapon: "The AK, its heavy slug, the grenade and the boss fire modes",
	systems: "Ether, keywords, rarities and how enemies scale with floors",
};
const PAGES = [
	["", "Overview"], ["engines", "Engines"], ["relics", "Relics"], ["enemies", "Enemies"], ["boss", "Boss"],
	["rooms", "Rooms"], ["weapon", "Weapon"], ["systems", "Systems"],
];
const SLOT_ORDER = ["Shot", "Special", "Throw", "Dash", "Passive"];
const FLOORS = [1, 3, 5, 10, 15, 20, 27];
const LEVELS = [1, 2, 3, 4, 5];
const SNOW = '<svg viewBox="-50 -50 100 100"><g stroke="currentColor" stroke-width="13" stroke-linecap="square">' +
	'<line y1="-44" y2="44"/><line y1="-44" y2="44" transform="rotate(60)"/><line y1="-44" y2="44" transform="rotate(120)"/></g></svg>';

let D = null;
const View = { family: "All", slot: "All", rarity: "All", q: "", tier: "Common" };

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
const chips = (key, options, colors = {}) => options.map((o) =>
	`<button class="chip ${View[key] === o ? "on" : ""}" data-key="${key}" data-value="${esc(o)}">` +
	`${colors[o] ? `<span class="dot" style="--c:${colors[o]}"></span>` : ""}${esc(o)}</button>`).join("");
const head = (title, blurb, side = "") => `<div class="head"><div><h1>${esc(title)}</h1><p class="blurb">${esc(blurb)}</p></div>${side}</div>`;

// game maths -------------------------------------------------------------------------------------------------------
const gun = () => Object.values(D.Weapons)[0];
const scaling = () => Object.values(D.Scaling)[0];
function healthScale(floor, players = 1) {
	const H = scaling().Health;
	return Math.min((1 + H.PerFloor * (floor - 1)) * (1 + H.PerPlayer * (players - 1)), H.Max);
}
const damageScale = (floor) => Math.min(1 + scaling().Damage.PerFloor * (floor - 1), scaling().Damage.Max);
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
	return st.Share ? "+" + pct(v) : round(v) + (bare ? "" : st.Suffix || "");
}
const rosterOf = (name) => scaling().Roster.find((r) => r.Enemy === name);

// overview ---------------------------------------------------------------------------------------------------------
function pageHome() {
	const c = (o) => Object.keys(o).length;
	const tiles = [[c(D.Engines), "engines"], [c(D.Relics), "relics"], [c(D.Enemies), "enemies"], [c(D.Rooms), "room layouts"],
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
		<div class="top">${engineIcons(e)}<div><h3>${esc(e.Title)}</h3><div class="sub">${esc(e.Slot)}${when ? ", " + esc(when) : ""}</div></div>
		<span style="margin-left:auto">${tag}</span></div><p>${rich(e.Text)}</p><div class="foot-row">${st}</div></article>`;
}
function pageEngines() {
	const all = Object.values(D.Engines);
	const fams = ["All", ...D.Build.FAMILIES, "Duo"];
	const colors = Object.fromEntries(D.Build.FAMILIES.map((f) => [f, famColor(f)]));
	colors.Duo = rarColor("Duo");
	const list = sortBy(all.filter(engineMatches), (e) => [D.Build.FAMILIES.indexOf(e.Element), SLOT_ORDER.indexOf(e.Slot), e.Title].join("|"));
	return head("Engines", BLURBS.engines, `<span class="label">${list.length} of ${all.length}</span>`) +
		`<div class="filters">${chips("family", fams, colors)}<span class="gap"></span>${chips("slot", ["All", ...SLOT_ORDER])}
		<input class="search" placeholder="Search engines" value="${esc(View.q)}"></div>
		<div class="grid">${list.map(engineCard).join("") || '<p class="blurb">Nothing matches</p>'}</div>`;
}
const SKIP_KEYS = new Set(["Name", "Title", "Text", "Stats", "Slot", "Element", "Families", "Effect", "Quiet", "Versus", "Trigger", "Rider", "Requires", "Explosion", "At", "Split", "Fling"]);
function detailPairs(cfg) {
	return Object.entries(cfg).filter(([k, v]) => !SKIP_KEYS.has(k) && (typeof v === "number" || typeof v === "string"))
		.map(([k, v]) => [k, esc(typeof v === "number" ? round(v, 2) : v)]);
}
function drawerEngine(e) {
	const tiers = e.Families ? ["Duo"] : D.Build.RARITY_ORDER;
	if (!tiers.includes(View.tier)) View.tier = tiers[0];
	const body = (e.Stats || []).map((s) => [esc(s.Label + (s.Suffix && !s.Share ? ` (${s.Suffix.trim()})` : "")), ...LEVELS.map((l) => esc(statValue(e, s, l, View.tier, true)))]);
	const facts = [
		["Slot", esc(e.Slot)], ["Family", esc((e.Families || [e.Element]).join(" and "))],
		["Goes off", e.Trigger ? esc(`When you ${e.Trigger === "Kill" ? "kill an enemy" : "freeze an enemy"}`) : e.Rider ? esc(`With every ${e.Rider} you deal`) : e.At ? esc(e.At === "Start" ? "As the dash starts" : "Where the dash ends") : null],
		["Needs", e.Requires ? rich(`{${e.Requires}}`) + " target" : null],
		["Versus", e.Versus ? rich(`x${e.VersusScale} on {${e.Versus.Status}} with ${e.Versus.On}`) : null],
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
		} else if (typeof v === "number") out.push([k, round(v, 2)]);
	}
	return out;
}
function pageRelics() {
	const all = sortBy(Object.values(D.Relics), (r) => D.Build.RARITY_ORDER.indexOf(r.Rarity) + r.Title);
	const list = all.filter((r) => View.rarity === "All" || r.Rarity === View.rarity)
		.filter((r) => !View.q || (r.Title + r.Text).toLowerCase().includes(View.q.toLowerCase()));
	const colors = Object.fromEntries(D.Build.RARITY_ORDER.map((r) => [r, rarColor(r)]));
	const cards = list.map((r) => `<article class="card" style="--c:${rarColor(r.Rarity)}">
		<div class="top"><span class="ico" style="--c:${rarColor(r.Rarity)};-webkit-mask:none;mask:none;width:14px;height:14px;transform:rotate(45deg);border-radius:2px"></span>
		<div><h3>${esc(r.Title)}</h3><div class="sub">${esc(r.Rarity)}, ${(D.Build.RARITIES[r.Rarity] || {}).Price} in shops</div></div></div>
		<p>${rich(r.Text)}</p><div class="foot-row">${relicPairs(r).map(([k, v]) => stat(k, v)).join("")}</div></article>`).join("");
	return head("Relics", BLURBS.relics, `<span class="label">${list.length} of ${all.length}</span>`) +
		`<div class="filters">${chips("rarity", ["All", ...D.Build.RARITY_ORDER], colors)}<input class="search" placeholder="Search relics" value="${esc(View.q)}"></div>
		<div class="grid">${cards}</div>`;
}

// enemies ----------------------------------------------------------------------------------------------------------
function attackLine(e) {
	const out = [];
	if (e.Shot) out.push(`Shoots ${e.Shot.Damage} at ${e.Shot.Speed} studs/s`);
	if (e.Bomb && e.Bomb.Range) out.push(`Blows up for ${e.Bomb.Damage} in ${e.Bomb.Radius} studs, ${e.Bomb.EnemyDamage} to enemies`);
	else if (e.Bomb) out.push(`Lobs bombs, ${e.Bomb.Damage} in ${e.Bomb.Radius} studs`);
	if (!e.Shot && !e.Bomb) out.push(`Slams for ${e.Attack.Damage}, ${e.Attack.Windup}s wind up`);
	if (e.Fly) out.push(`Flies, circling ${e.Fly.Orbit} studs out`);
	if (e.Aim) out.push(`Locks aim ${e.Aim.Lock}s before firing`);
	return out;
}
function enemyCard(e) {
	const r = rosterOf(e.Name);
	const k = killTime(e.Health, gun().Stats);
	return `<article class="card enemy" data-open="enemy:${e.Name}">
		<div class="portrait"><img src="img/enemies/${e.Name}.png" alt="${esc(e.Name)}" loading="lazy"></div>
		<div class="top"><div><h3>${esc(e.Name)}</h3><div class="sub">${r ? `From floor ${r.FromFloor}, weight ${r.Weight}` : "Boss only"}</div></div></div>
		<p>${attackLine(e).map(esc).join(", ")}</p>
		<div class="foot-row">${stat("Health", e.Health)}${stat("Speed", e.WalkSpeed)}${stat("Money", e.Money)}${stat("AK", `${k.shots} hits, ${round(k.time)}s`)}</div></article>`;
}
function pageEnemies() {
	const list = sortBy(Object.values(D.Enemies).filter((e) => !e.Boss), (e) => (rosterOf(e.Name) || { FromFloor: 99 }).FromFloor);
	const t = scaling().Tough;
	const variants = Object.values(D.Variants).map((v) => `<article class="card enemy">
		<div class="portrait"><img src="img/enemies/Variant_${v.Name}.png" alt="${esc(v.Name)}"></div>
		<div class="top"><div><h3>${esc(v.Name)}</h3><div class="sub">Tough variant from floor ${t.FromFloor}</div></div></div>
		<p>${esc(`Any enemy can roll it, ${pct(t.Chance)} chance plus ${pct(t.ChancePerFloor)} a floor, up to ${pct(t.MaxChance)}`)}</p>
		<div class="foot-row">${stat("Health", "x" + v.Health)}${stat("Damage", "x" + v.Damage)}${stat("Speed", "x" + v.Speed)}${stat("Size", "x" + v.Size)}${stat("Money", "+" + v.Money)}</div></article>`).join("");
	const a = scaling().Affix;
	const affixes = Object.values(D.Affixes).map((x) => {
		const what = x.Split ? `Splits into ${x.Split.Count} at ${pct(x.Split.Health)} health each` : x.Shield ? `A shield worth ${pct(x.Shield.Share)} of its health, back at ${x.Shield.Regen} a second` : x.Burn ? `Hits set you burning, ${x.Burn.Dps} a second for ${x.Burn.Time}s` : "";
		return `<article class="card" style="--c:${x.Look.Tint}"><div class="top"><span class="ico" style="--c:${x.Look.Tint};-webkit-mask:none;mask:none;width:14px;height:14px;border-radius:50%"></span>
			<div><h3>${esc(x.Name)}</h3><div class="sub">Elite affix</div></div></div><p>${esc(what)}</p>
			<div class="foot-row">${x.Health ? stat("Health", "x" + x.Health) : ""}${stat("Money", "+" + x.Money)}</div></article>`;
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
	return `<div class="lead"><img src="img/enemies/${e.Name}.png" alt="" style="height:90px"><div><h1>${esc(e.Name)}</h1></div></div>
		<p class="text">${attackLine(e).map(esc).join(", ")}</p>${rows(facts.map(([k, v]) => [k, v == null ? null : esc(v)]))}
		<h2>By floor <small>AK body shots, solo</small></h2>${table(["Floor", "Solo HP", "Duo HP", "Hits", "Time", "Hits you"], body, [0, 1, 2, 3, 4, 5])}
		${e.Shot ? `<h2>Shot</h2>${rows(detailPairs(e.Shot))}` : ""}${e.Bomb ? `<h2>Bomb</h2>${rows(detailPairs(e.Bomb))}` : ""}
		<h2>Melee</h2>${rows(detailPairs(e.Attack))}`;
}

// boss -------------------------------------------------------------------------------------------------------------
const MOVES = {
	Volley: (m) => `${m.Shots} fans of ${m.Count} shots across ${m.Arc} degrees`,
	Rush: (m) => `${m.Count} charges at ${m.Speed} studs/s, ${m.Damage} each`,
	Wave: (m) => `${m.Count} ground waves ${m.Height} studs tall out to ${m.Distance}, ${m.Damage} each, jump them`,
	Quake: (m) => `Bombs in rings of ${m.Rings.map((r) => r.Count).join(", ")} out to ${m.Rings[m.Rings.length - 1].Distance} studs, then ${m.Follow} on you`,
	Call: (m) => `Calls ${m.Count} ${m.Enemy}s, never more than ${m.Most} up`,
	Stomp: (m) => `Stomps anyone within ${m.Trigger} studs, ${m.Damage} in ${m.Radius}`,
};
function pageBoss() {
	const w = Object.values(D.Enemies).find((e) => e.Boss);
	if (!w) return head("Boss", "No boss in the export");
	const b = w.Boss;
	const phases = b.Phases.map((p, i) => `<div class="phase"><b>Phase ${i + 1}</b> <span class="label">${p.Below >= 1 ? "from the start" : `below ${pct(p.Below)} health`}${p.Chain ? ", chained" : ""}</span>
		<div class="pattern">${p.Pattern.map((m) => `<span>${esc(m)}</span>`).join("")}</div></div>`).join("");
	const moves = Object.entries(MOVES).filter(([k]) => b[k]).map(([k, f]) => [`<b>${k}</b>`, esc(f(b[k])), round(b[k].Windup, 2) + "s", round(b[k].Recover, 2) + "s"]);
	const k = killTime(w.Health, gun().Stats);
	return head(b.Title || w.Name, BLURBS.boss) + `<div class="grid" style="grid-template-columns:minmax(240px,320px) 1fr;align-items:start">
		<article class="card enemy" style="cursor:default"><div class="portrait" style="height:220px"><img src="img/enemies/${w.Name}.png" alt="" style="height:210px"></div>
		${rows([["Health", w.Health], ["Size", "x" + w.Size], ["Money", w.Money], ["AK alone", `${k.shots} hits, ${round(k.time, 0)}s`]].map(([a, v]) => [a, esc(v)]))}</article>
		<div><div class="phases">${phases}</div>
		${rows([["Enraged", esc(`Below ${pct(b.Enraged.Below)}, moves come ${pct(1 - b.Enraged.Pace)} faster`)], ["Wall stun", esc(`Rushing into a wall stuns it ${b.Stun.Time}s, taking x${b.Stun.Scale} damage`)], ["Between moves", esc(b.Gap + "s")]])}</div></div>
		<h2>Moves</h2>${table(["Move", "What it does", "Wind up", "Recover"], moves, [2, 3])}`;
}

// rooms ------------------------------------------------------------------------------------------------------------
function pageRooms() {
	const kinds = sortBy(Object.values(D.Kinds), (k) => -k.Weight);
	const total = sum(kinds.map((k) => k.Weight));
	const kindRows = kinds.map((k) => {
		const extra = [k.AffixChance && `${pct(k.AffixChance)} affixes`, k.Count && `x${k.Count} enemies`, k.RewardRarity && `${k.RewardRarity} reward`, k.Heal && `heals ${pct(k.Heal)}`, k.Repeat === false && "never twice in a row"].filter(Boolean).join(", ");
		return [`<b style="color:${k.Color || "inherit"}">${esc(k.Title)}</b>`, k.Weight ? meter(k.Weight / total, k.Color) : '<span class="label">fixed</span>', k.Weight ? pct(k.Weight / total) : "", k.FromFloor, esc(k.Reward || ""), esc(extra)];
	});
	const myst = D.Kinds.Mystery && D.Kinds.Mystery.Becomes;
	const mystTotal = myst ? sum(Object.values(myst)) : 1;
	const events = Object.values(D.Events).map((ev) => `<article class="card" style="cursor:default"><h3>${esc(ev.Name)}</h3>
		${ev.Deals.map((d) => `<p><b style="color:var(--text)">${esc(d.Title)}</b>, ${esc(d.Text)}</p>`).join("")}</article>`).join("");
	const shop = Object.values(D.Shops)[0];
	const slots = shop ? shop.Slots.map((s) => Object.keys(s)[0]) : [];
	const items = Object.values(D.Items).map((i) => [`<b style="color:${i.Color}">${esc(i.Title)}</b>`, esc(i.Text || "A random relic"), i.Kind === "Relic" ? D.Build.RARITY_ORDER.map((r) => `${r} ${D.Build.RARITIES[r].Price}`).join(", ") : i.Price]);
	const acts = scaling().Acts;
	const layouts = Object.entries(D.Rooms).map(([n, r]) => `<article class="card" style="cursor:default"><h3>${esc(n)}</h3><div class="foot-row">${(r.Kinds || []).map((k) => stat("", k)).join("")}</div></article>`).join("");
	return head("Rooms", BLURBS.rooms, `<span class="label">${acts.Count} acts of ${acts.Rooms} rooms, a boss at the end of each</span>`) +
		`<h2>Room kinds <small>chance among the rolled ones</small></h2>${table(["Kind", "", "Chance", "From floor", "Reward", "Also"], kindRows, [2, 3])}
		${myst ? `<h2>Mystery rooms <small>what they turn into</small></h2>${table(["Becomes", "", "Chance"], Object.entries(myst).map(([k, v]) => [esc(k), meter(v / mystTotal), pct(v / mystTotal)]), [2])}` : ""}
		<h2>Shop <small>${esc(slots.join(", "))}</small></h2>${table(["Item", "What", "Price"], items, [2])}
		<h2>Events</h2><div class="grid">${events}</div>
		<h2>Layouts <small>one is picked at random for each room of its kind</small></h2><div class="grid">${layouts}</div>
		<h2>Ascension <small>each level adds to the ones before</small></h2>${table(["Level", "Change"], D.Ascension.Default.map((a, i) => [i + 1, esc(a.Text)]), [0])}`;
}

// weapon -----------------------------------------------------------------------------------------------------------
function pageWeapon() {
	const w = gun(), s = w.Stats, g = gunNumbers(s), sp = w.Special, gr = D.Throws.Grenade;
	const modes = [["Default", s], ...Object.values(D.FireModes).map((m) => [m.Title, applyMods(s, m.Weapon)])].map(([n, st]) => {
		const x = gunNumbers(st);
		return [`<b>${esc(n)}</b>`, round(st.Damage), st.Pellets || 1, round(st.FireRate, 0), st.MagazineSize, round(x.burst, 0), round(x.sustained, 0)];
	});
	return head(w.Name, BLURBS.weapon) +
		`<div class="tiles">${[[s.Damage, "damage a shot"], [s.FireRate, "rounds a minute"], [s.MagazineSize, "magazine"], [s.ReloadTime + "s", "reload"], [round(g.burst, 0), "damage a second firing"], [round(g.sustained, 0), "with reloads"]]
			.map(([n, l]) => `<div class="tile"><b>${n}</b><span>${l}</span></div>`).join("")}</div>
		<div class="grid" style="margin-top:22px">
		<article class="card" style="cursor:default"><h3>${esc(sp.Title)} <span class="label">right click</span></h3><p>${esc(sp.Text)}</p>
			<div class="foot-row">${stat("Damage", s.Damage * sp.DamageScale)}${stat("Through", sp.Pierce)}${stat("Knock", sp.Knock)}${stat("Ether", sp.Ether)}${stat("Gap", sp.Gap + "s")}${stat("Gun back", sp.Recovery + "s")}</div></article>
		<article class="card" style="cursor:default"><h3>${esc(gr.Title)} <span class="label">Q</span></h3><p>${rich(gr.Text)}</p>
			<div class="foot-row">${stat("Damage", gr.Damage)}${stat("Edge", pct(gr.Edge))}${stat("Radius", gr.Radius)}${stat("Ether", D.Build.THROW_ETHER)}${stat("Gap", D.Build.THROW_GAP + "s")}</div></article></div>
		<h2>Fire modes <small>one is picked after each boss</small></h2>${table(["Mode", "Damage", "Pellets", "Rate", "Mag", "DPS", "With reloads"], modes, [1, 2, 3, 4, 5, 6])}`;
}

// systems ----------------------------------------------------------------------------------------------------------
function pageSystems() {
	const e = D.Ether, g = gunNumbers(gun().Stats);
	const fill = g.sustained * e.PER_DAMAGE + e.REGEN;
	const kw = Object.values(D.Keywords).map((k) => [`<b style="color:${k.Color}">${esc(k.Name)}</b>`, esc(k.Text)]);
	const rar = D.Build.RARITY_ORDER.map((r) => D.Build.RARITIES[r]);
	const rarTotal = sum(rar.map((r) => r.Weight));
	const rarRows = D.Build.RARITY_ORDER.map((r) => { const x = D.Build.RARITIES[r]; return [`<b style="color:${x.Color}">${r}</b>`, pct(x.Weight / rarTotal), "x" + x.Scale, x.Price]; });
	const sc = scaling();
	const floorRows = FLOORS.map((f) => [f, "x" + round(healthScale(f, 1), 2), "x" + round(healthScale(f, 2), 2), "x" + round(healthScale(f, 4), 2), "x" + round(damageScale(f), 2),
		f >= sc.Tough.FromFloor ? pct(Math.min(sc.Tough.Chance + sc.Tough.ChancePerFloor * (f - sc.Tough.FromFloor), sc.Tough.MaxChance)) : "0%",
		f >= sc.Affix.FromFloor ? pct(Math.min(sc.Affix.Chance + sc.Affix.PerFloor * (f - sc.Affix.FromFloor), sc.Affix.Max)) : "0%"]);
	return head("Systems", BLURBS.systems) +
		`<h2>Ether <small>the bar above health</small></h2>
		<div class="tiles">${[[e.MAX, "max ether"], [e.REGEN + "/s", "fills on its own"], [pct(e.PER_DAMAGE), "of any damage you deal"], [D.Build.THROW_ETHER, "a grenade"], [gun().Special.Ether, "a slug"], [round(fill, 1) + "/s", "AK firing nonstop"]]
			.map(([n, l]) => `<div class="tile"><b>${n}</b><span>${l}</span></div>`).join("")}</div>
		<p class="blurb" style="margin-top:12px">Full at the start of every fight room, gun damage and engine damage both fill it</p>
		<h2>Keywords</h2>${table(["Keyword", "Means"], kw)}
		<h2>Rarities <small>engines roll one, relics have one</small></h2>${table(["Rarity", "Chance", "Engine numbers", "Shop price"], rarRows, [1, 2, 3])}
		<h2>Engine levels</h2><p class="blurb">Each level adds ${pct(D.Build.LEVEL_STEP)} of the base number, so level 5 is x${round(1 + D.Build.LEVEL_STEP * 4, 1)}</p>
		<h2>Scaling by floor <small>enemy health and damage</small></h2>${table(["Floor", "HP solo", "HP duo", "HP 4 players", "Damage", "Brute chance", "Affix chance"], floorRows, [0, 1, 2, 3, 4, 5, 6])}`;
}

// shell ------------------------------------------------------------------------------------------------------------
const RENDER = { "": pageHome, engines: pageEngines, relics: pageRelics, enemies: pageEnemies, boss: pageBoss, rooms: pageRooms, weapon: pageWeapon, systems: pageSystems };
const DRAWERS = { engine: (n) => D.Engines[n] && drawerEngine(D.Engines[n]), enemy: (n) => D.Enemies[n] && drawerEnemy(D.Enemies[n]) };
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
