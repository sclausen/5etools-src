import {
	KEY__UNARMED_STRIKE,
	MAX_DEATH_SAVES,
	MAX_EXHAUSTION,
	PROF_LEVEL__EXPERTISE,
	RECHARGE__REST_SHORT,
} from "./charactersheet-consts.js";
import {CharacterSheetPlay} from "./charactersheet-play.js";
import {CharacterSheetUiTabActions} from "./charactersheet-ui-tab-actions.js";
import {CharacterSheetUiTabCharacter} from "./charactersheet-ui-tab-character.js";
import {CharacterSheetUiTabFeatures} from "./charactersheet-ui-tab-features.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

/** Static, pen-friendly copy of the sheet. Anything spent during play is left blank. */
export class CharacterSheetUiPrint {
	static _CNT_NOTE_LINES = 8;

	static _fnCleanup = null;

	static print (ctx) {
		// `afterprint` may never have fired for a previous print
		this._fnCleanup?.();

		const titlePrev = document.title;
		const ele = veT`<div class="ve-charsheet-print">${this._getHtml(ctx)}</div>`;

		const fnCleanup = this._fnCleanup = () => {
			window.removeEventListener("afterprint", fnCleanup);
			this._fnCleanup = null;
			ele.remove();
			document.title = titlePrev;
		};
		window.addEventListener("afterprint", fnCleanup);

		document.body.append(ele);
		// Browsers suggest the title as the PDF's filename
		document.title = CharacterSheetUtil.getCharacterName(ctx.state);
		window.print();
	}

	static _getHtml (ctx) {
		return [
			this._getHtml_header(ctx),
			`<div class="ve-charsheet-print__main">
				<div>${Parser.ABIL_ABVS.map(ab => this._getHtml_ability({ctx, ab})).join("")}</div>
				<div>
					${this._getHtml_combat(ctx)}
					${this._getHtml_attacks(ctx)}
					${this._getHtml_resources(ctx)}
					${this._getHtml_defenses(ctx)}
				</div>
			</div>`,
			this._getHtml_activities(ctx),
			this._getHtml_features(ctx),
			this._getHtml_proficiencies(ctx),
			this._getHtml_inventory(ctx),
			this._getHtml_details(ctx),
			this._getHtml_notes(ctx),
			this._getHtml_spells(ctx),
		]
			.join("");
	}

	/* -------------------------------------------- */

	static _getSection ({title, body, clazz = ""}) {
		if (!body) return "";
		return `<section class="ve-charsheet-print__section ${clazz}"><h2>${title}</h2>${body}</section>`;
	}

	static _getBox ({title, body = "", clazz = ""}) {
		return `<div class="ve-charsheet-print__box ${clazz}"><div class="ve-charsheet-print__label">${title}</div><div class="ve-charsheet-print__value">${body}</div></div>`;
	}

	static _getLine ({title, body}) {
		return body ? `<div><b>${title}:</b> ${body}</div>` : "";
	}

	static _getTable ({headers, rows}) {
		if (!rows.length) return "";
		return `<table>
			<thead><tr>${headers.map(it => `<th>${it}</th>`).join("")}</tr></thead>
			<tbody>${rows.map(cells => this._getRow(cells)).join("")}</tbody>
		</table>`;
	}

	static _getRow (cells) { return `<tr>${cells.map(it => `<td>${it}</td>`).join("")}</tr>`; }

	static _getCircle (isFilled) { return `<span class="ve-charsheet-print__circle ${isFilled ? "ve-charsheet-print__circle--filled" : ""}"></span>`; }

	static _getCircles (count) {
		return `<span class="ve-charsheet-print__circles">${this._getCircle(false).repeat(Math.max(0, count))}</span>`;
	}

	static _getUses (max) {
		return max <= CharacterSheetUiTabActions.MAX_RESOURCE_PIPS
			? this._getCircles(max)
			: `<span class="ve-charsheet-print__blank"></span> / ${max}`;
	}

	static _getRollMode ({rollMode}) { return rollMode ? ` <small>${rollMode > 0 ? "Adv" : "Dis"}</small>` : ""; }

	static _getBonus (value) { return `${UiUtil.intToBonus(value.total)}${this._getRollMode(value)}`; }

	static _getRefName ({ref, ent}) { return CharacterSheetUtil.getRefDisplayName({ref, ent}).qq(); }

	/* -------------------------------------------- */

	static _getHtml_header ({state, resolved, grants}) {
		const origins = [
			...grants.classes.map(({ref, ent, level, subclassName}) => `${this._getRefName({ref, ent})} ${level}${subclassName ? ` (${subclassName.qq()})` : ""}`),
			...[{ref: state.refSpecies, ent: resolved.species}, {ref: state.refBackground, ent: resolved.background}]
				.filter(({ref}) => ref)
				.map(it => this._getRefName(it)),
		];
		return `<header class="ve-charsheet-print__header">
			<h1>${CharacterSheetUtil.getCharacterName(state).qq()}</h1>
			<div>${origins.join(", ")}</div>
		</header>`;
	}

	static _getHtml_ability ({ctx: {derived}, ab}) {
		const {score, mod} = derived.abilities[ab];
		const rows = [
			{name: "<i>Saving Throw</i>", value: derived.saves[ab]},
			...Object.entries(Parser.SKILL_TO_ATB_ABV)
				.filter(([, abSkill]) => abSkill === ab)
				.map(([skill]) => ({name: skill.toTitleCase(), value: derived.skills[skill]})),
		];
		return `<div class="ve-charsheet-print__ability">
			<div>
				<div class="ve-charsheet-print__label">${ab.toUpperCase()}</div>
				<div class="ve-charsheet-print__value">${UiUtil.intToBonus(mod)}</div>
				<div>${score.total}</div>
			</div>
			<div>${rows.map(({name, value}) => `<div class="ve-charsheet-print__skill">
				${value.profLevel === PROF_LEVEL__EXPERTISE ? `<span class="ve-charsheet-print__expertise">★</span>` : this._getCircle(!!value.profLevel)}
				<span>${name}</span>
				<b>${this._getBonus(value)}</b>
			</div>`).join("")}</div>
		</div>`;
	}

	static _getHtml_combat ({grants, derived}) {
		return `<div class="ve-charsheet-print__boxes">
			${this._getBox({title: "Armor Class", body: derived.ac.total})}
			${this._getBox({title: "Initiative", body: this._getBonus(derived.initiative)})}
			${this._getBox({title: "Speed", body: `${derived.speed.total} ft.<small>${derived.speedsOther.map(it => it.text).join(", ").qq()}</small>`})}
			${this._getBox({title: "Proficiency", body: UiUtil.intToBonus(derived.proficiencyBonus)})}
			${this._getBox({title: "Pass. Perception", body: derived.passivePerception.total})}
			${this._getBox({title: "Size", body: grants.size ? Parser.sizeAbvToFull(grants.size) : "-"})}
		</div>
		<div class="ve-charsheet-print__boxes ve-charsheet-print__boxes--tall">
			${this._getBox({title: "Max. Hit Points", body: derived.hpMax.total})}
			${this._getBox({title: "Current Hit Points", clazz: "ve-charsheet-print__box--wide"})}
			${this._getBox({title: "Temporary"})}
			${this._getBox({title: "Hit Dice Left", body: derived.hitDice.map(({total, faces}) => `<div class="ve-charsheet-print__hit-dice"><span class="ve-charsheet-print__blank"></span> / ${total}d${faces}</div>`).join("")})}
		</div>
		<div class="ve-charsheet-print__trackers">
			<div>Death Saves${this._getRollMode(derived.deathSave)}: Success ${this._getCircles(MAX_DEATH_SAVES)} Failure ${this._getCircles(MAX_DEATH_SAVES)}</div>
			<div>Heroic Inspiration ${this._getCircles(1)}</div>
			${derived.concentration.rollMode ? `<div>Concentration Saves${this._getRollMode(derived.concentration)}</div>` : ""}
			<div>Exhaustion ${this._getCircles(MAX_EXHAUSTION)}</div>
			<div class="ve-charsheet-print__write-in">Conditions</div>
		</div>`;
	}

	static _getHtml_attacks (ctx) {
		const {derived} = ctx;

		const rowsWeapon = CharacterSheetUiTabActions.getAttacks(ctx)
			.map(weapon => {
				const {total} = weapon.damage;
				const ptBonus = total ? ` ${total < 0 ? "-" : "+"} ${Math.abs(total)}` : "";
				const ptDamage = [weapon.damageDice, weapon.damageDiceVersatile].filter(Boolean).map(dice => `${dice}${ptBonus}`).join(" / ") || Math.max(0, total);
				return [
					weapon.id === KEY__UNARMED_STRIKE ? "Unarmed Strike" : weapon.name.qq(),
					this._getBonus(weapon.attack),
					[
						`${`${ptDamage}`.qq()}${this._getRollMode(weapon.damage)} ${weapon.damageType ? Parser.dmgTypeToFull(weapon.damageType).toTitleCase() : ""}`,
						...weapon.damageDiceBonus.map(({dice, type}) => `${dice} ${(type || "").toTitleCase().qq()}`),
					].join(" + "),
					weapon.range.qq(),
					[weapon.profLevel ? null : "Not proficient", weapon.isMasteryActive ? weapon.mastery : null].filter(Boolean).join(", ").qq(),
				];
			});

		const rowsSpell = CharacterSheetUiTabActions.getSpellsAttack(ctx)
			.map(({ent, sourceKey}) => {
				const source = derived.spellcasting.find(it => it.sourceKey === sourceKey) || derived.spellcasting[0];
				return [
					ent.name.qq(),
					source
						? [
							ent.spellAttack?.length ? this._getBonus(source.attack) : null,
							ent.savingThrow?.length ? `DC ${source.dc.total} ${ent.savingThrow.map(it => it.slice(0, 3).toTitleCase()).join("/")}` : null,
						].filter(Boolean).join(", ") || "-"
						: "-",
					`${CharacterSheetUtil.getSpellDamageDice({ent, level: derived.level}).join(" or ")} ${ent.damageInflict.map(it => it.toTitleCase()).join("/")}`.qq(),
					Parser.spRangeToFull(ent.range),
					ent.level ? `${Parser.spLevelToFull(ent.level)} Level` : "Cantrip",
				];
			});

		return this._getSection({
			title: "Attacks",
			body: this._getTable({headers: ["Name", "Attack/DC", "Damage", "Range", "Notes"], rows: [...rowsWeapon, ...rowsSpell]}),
		});
	}

	static _getHtml_resources ({state, derived}) {
		const isMultiple = derived.resources.map(it => it.className).filter(Boolean).unique().length > 1;
		const rows = [
			...derived.resources.map(({name, className, max, rechargeShort, isRechargeLong}) => ({
				name: isMultiple && className ? `${name} (${className})` : name,
				max,
				recharge: CharacterSheetPlay.getRechargeDisplay({rechargeShort, isRechargeLong}),
			})),
			...state.resources.map(({entity: {name, max, recharge}}) => ({name, max, recharge: CharacterSheetUiTabActions.RECHARGE_TO_DISPLAY[recharge]})),
		]
			.map(({name, max, recharge}) => [name.qq(), this._getUses(max), recharge || ""]);
		return this._getSection({title: "Resources", body: this._getTable({headers: ["Name", "Uses", "Recharge"], rows})});
	}

	static _getHtml_defenses ({derived: {defenses, damageReductions, senses}}) {
		const getValues = (...types) => types.flatMap(type => defenses[type]).map(it => it.uppercaseFirst().qq()).join(", ");
		return this._getSection({
			title: "Defenses & Senses",
			body: [
				{title: "Resistances", body: getValues("resist")},
				{title: "Immunities", body: getValues("immune", "conditionImmune")},
				{title: "Vulnerabilities", body: getValues("vulnerable")},
				{title: "Damage Reduction", body: damageReductions.filter(it => !it.source.isDisabled).map(it => it.text).join(", ")},
				{title: "Senses", body: senses.map(it => it.text).join(", ")},
			]
				.map(it => this._getLine(it))
				.join(""),
		});
	}

	static _getHtml_activities ({derived}) {
		const getRolls = rolls => rolls
			.map(({formula, formulaRaw, types}) => [(formula || formulaRaw).qq(), types.filter(it => it !== "healing").map(it => it.toTitleCase()).join("/").qq()].filter(Boolean).join(" "))
			.join(" + ");

		const rows = derived.activities
			.map(({name, activationText, condition, rangeText, attack, save, damage, healing}) => [
				name.qq(),
				`${activationText.qq()}${condition ? `<br><small>${condition.qq()}</small>` : ""}`,
				[
					attack != null ? UiUtil.intToBonus(attack) : null,
					save ? `DC ${save.dc ?? "-"} ${save.abilities.map(it => it.toTitleCase()).join("/").qq()}` : null,
				].filter(Boolean).join(", ") || "-",
				[getRolls(damage), healing.length ? `${getRolls(healing)} healing` : null].filter(Boolean).join(", ") || "-",
				(rangeText || "-").qq(),
			]);
		return this._getSection({title: "Features to Use", body: this._getTable({headers: ["Name", "Time", "Attack/DC", "Effect", "Range"], rows})});
	}

	/* -------------------------------------------- */

	/** Subclass features often sit in a wrapper that is unnamed, or named after the subclass. */
	static _getFeatureNames ({feature, subclass, featureOptions}) {
		const nested = (feature.entries || []).filter(it => it?.name);
		const isWrapper = !feature.name || [subclass?.name, subclass?.shortName].includes(feature.name);
		return (isWrapper && nested.length ? nested : [feature])
			.filter(({name}) => name)
			.map(entry => {
				const json = JSON.stringify(entry.entries || []);
				const options = featureOptions
					.filter(it => it.level === feature.level && it.featureName === feature.name && json.includes(`"name":${JSON.stringify(it.name)}`))
					.map(it => it.name);
				return `${entry.name}${options.length ? ` (${options.join(", ")})` : ""}`;
			});
	}

	static _getHtml_features ({state, resolved, grants, optionalfeatures}) {
		const getFeatureNames = meta => CharacterSheetUiTabFeatures.getFeatures({meta, featureOptions: grants.featureOptions})
			.flatMap(feature => this._getFeatureNames({
				feature,
				subclass: meta.subclass,
				featureOptions: grants.featureOptions.filter(({ent}) => [meta.ent, meta.subclass].filter(Boolean).includes(ent)),
			}));

		const groups = [
			...grants.classes.flatMap(meta => [
				{title: `${meta.ent?.name} ${meta.level}`, names: getFeatureNames({...meta, subclass: null})},
				{title: meta.subclassName, names: getFeatureNames({...meta, ent: null})},
			]),
			{title: "Options", names: grants.optionalfeatures.map(({uid}) => optionalfeatures[uid]?.name ?? `${uid.split("|")[0].toTitleCase()} (not found)`)},
			{title: resolved.species?.name, names: (resolved.species?.entries || []).map(it => it.name).filter(Boolean)},
			{title: "Feats", names: grants.feats.map(({uid, ent}) => ent?.name ?? `${uid.split("|")[0].toTitleCase()} (not found)`)},
			{title: "Custom", names: state.customFeatures.map(({entity}) => entity.name)},
		];
		return this._getSection({
			title: "Features & Traits",
			body: groups
				.filter(({names}) => names.length)
				.map(({title, names}) => this._getLine({title: title.qq(), body: names.unique().map(it => it.qq()).join(", ")}))
				.join(""),
		});
	}

	static _getHtml_proficiencies ({grants}) {
		return this._getSection({
			title: "Proficiencies & Languages",
			body: Object.entries(CharacterSheetUiTabActions.PROF_TYPE_TO_DISPLAY)
				.map(([type, title]) => this._getLine({
					title,
					body: grants.proficiencies
						.filter(it => it.type === type)
						.map(it => it.value)
						.unique()
						.map(it => CharacterSheetUiTabActions.getProficiencyDisplay(it).qq())
						.join(", "),
				}))
				.join(""),
		});
	}

	static _getHtml_inventory ({state, resolved, derived: {attunement, weight}}) {
		const rows = state.inventory
			.toSorted((a, b) => Number(!!b.entity.isEquipped) - Number(!!a.entity.isEquipped) || SortUtil.ascSortLower(a.entity.name, b.entity.name))
			.map(({id, entity}) => {
				const ent = resolved.items[id];
				return [
					this._getCircle(entity.isEquipped),
					ent?.reqAttune || entity.isAttuned ? this._getCircle(entity.isAttuned) : "",
					entity.ref ? this._getRefName({ref: entity.ref, ent}) : entity.name.qq(),
					entity.quantity,
					ent?.weight ? `${Number((ent.weight * entity.quantity).toFixed(2))} lb.` : "-",
				];
			});
		return this._getSection({
			title: "Equipment",
			body: `${this._getTable({headers: ["Eq.", "Att.", "Name", "Qty.", "Weight"], rows})}
				<div class="ve-charsheet-print__trackers">
					<div><b>Attuned:</b> ${attunement.current} / ${attunement.max}</div>
					<div><b>Carried:</b> ${weight.carried} / ${weight.max} lb.</div>
				</div>
				<div class="ve-charsheet-print__boxes">${Parser.COIN_ABVS.map(coin => this._getBox({title: coin.toUpperCase(), body: state[coin] || ""})).join("")}</div>`,
		});
	}

	static _getHtml_details ({state: {details}}) {
		const getText = key => (details[key] || "").trim().qq();
		return this._getSection({
			title: "Character",
			body: [
				...CharacterSheetUiTabCharacter.DETAILS.filter(({key}) => key !== "portraitUrl"),
				...CharacterSheetUiTabCharacter.TEXTS,
			]
				.map(({key, name}) => this._getLine({title: name, body: getText(key)}))
				.join(""),
			clazz: "ve-charsheet-print__section--text",
		});
	}

	static _getHtml_notes ({state}) {
		const notes = state.notes.trim().qq();
		return this._getSection({
			title: "Notes",
			body: `${notes ? `<div>${notes}</div>` : ""}${`<div class="ve-charsheet-print__line"></div>`.repeat(this._CNT_NOTE_LINES)}`,
			clazz: "ve-charsheet-print__section--text",
		});
	}

	/* -------------------------------------------- */

	static _getHtml_spells ({spells, derived: {spellcasting, slots, pactSlots}}) {
		const levels = [
			...spells.map(it => it.ent?.level ?? -1),
			...slots.map((count, ix) => count ? ix + 1 : null).filter(Boolean),
			...pactSlots ? [pactSlots.level] : [],
		]
			.unique()
			.sort(SortUtil.ascSort);
		if (!levels.length) return "";

		const headers = ["Prep.", "Name", "Time", "Range", "Notes", "Free Casts", "Source"];

		const bodies = levels
			.map(level => {
				const ptsSlots = [
					slots[level - 1] ? `Slots ${this._getCircles(slots[level - 1])}` : null,
					pactSlots?.level === level ? `Pact Magic Slots ${this._getCircles(pactSlots.count)}` : null,
				]
					.filter(Boolean);
				const rows = spells
					.filter(it => (it.ent?.level ?? -1) === level)
					.sort((a, b) => SortUtil.ascSortLower(a.ent?.name ?? a.ref.name, b.ent?.name ?? b.ref.name))
					.map(it => this._getRow(this._getCells_spell(it)));
				return `<tbody>
					<tr class="ve-charsheet-print__group"><td colspan="${headers.length}"><b>${level < 0 ? "Not Found" : level ? `${Parser.spLevelToFull(level)} Level` : "Cantrips"}</b> ${ptsSlots.join(" ")}</td></tr>
					${rows.join("")}
				</tbody>`;
			});

		return this._getSection({
			title: "Spells",
			body: `${spellcasting
				.map(({name, ability, dc, attack}) => `<div><b>${name.qq()}</b> (${Parser.attAbvToFull(ability)}): Save DC <b>${dc.total}</b>, Attack <b>${this._getBonus(attack)}</b></div>`)
				.join("")}
				<table><thead><tr>${headers.map(it => `<th>${it}</th>`).join("")}</tr></thead>${bodies.join("")}</table>`,
			clazz: "ve-charsheet-print__section--spells",
		});
	}

	static _getCells_spell ({ref, ent, sourceName, isGranted, isPreparable, isPrepared, freeCasts}) {
		return [
			ent?.level ? (isGranted && !isPreparable ? "Always" : this._getCircle(isPrepared)) : "",
			this._getRefName({ref, ent}),
			ent ? PageFilterSpells.getTblTimeStr(ent.time[0]) : "",
			ent ? Parser.spRangeToFull(ent.range) : "",
			[
				ent?.duration?.some(it => it.concentration) ? "Concentration" : null,
				ent?.meta?.ritual ? "Ritual" : null,
				ent?.components?.m ? "Material" : null,
			].filter(Boolean).join(", "),
			freeCasts ? `${this._getCircles(freeCasts.count)} ${freeCasts.recharge === RECHARGE__REST_SHORT ? "Short Rest" : "Long Rest"}` : "",
			sourceName.qq(),
		];
	}
}
