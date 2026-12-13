import {
	AC_FORMULA__STANDARD,
	AC_FORMULAS,
	MAX_ATTUNED,
	MODIFIER_MODE__BONUS,
	MODIFIER_MODE__SET,
	ORIGIN__BACKGROUND,
	ORIGIN__CLASS,
	ORIGIN__SPECIES,
	PROF_LEVEL__NONE,
	PROF_LEVEL__PROFICIENT,
} from "./charactersheet-consts.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

class _CharacterSheetCalculatorRun {
	static _DEFAULT_SPEED = 30;
	static _CARRY_MULTIPLIER = 15;

	static _ITM_TYP_ABVS__ARMOR = new Set([
		Parser.ITM_TYP_ABV__LIGHT_ARMOR,
		Parser.ITM_TYP_ABV__MEDIUM_ARMOR,
		Parser.ITM_TYP_ABV__HEAVY_ARMOR,
	]);

	static _PROPERTY_TO_FILTER_VALUE = {
		[Parser.ITM_PROP_ABV__AMMUNITION]: "ammunition",
		[Parser.ITM_PROP_ABV__FINESSE]: "finesse",
		[Parser.ITM_PROP_ABV__HEAVY]: "heavy",
		[Parser.ITM_PROP_ABV__LIGHT]: "light",
		[Parser.ITM_PROP_ABV__LOADING]: "loading",
		[Parser.ITM_PROP_ABV__REACH]: "reach",
		[Parser.ITM_PROP_ABV__THROWN]: "thrown",
		[Parser.ITM_PROP_ABV__TWO_HANDED]: "two-handed",
		[Parser.ITM_PROP_ABV__VERSATILE]: "versatile",
	};

	static _SENSES = ["darkvision", "blindsight", "tremorsense", "truesight"];

	constructor ({state, resolved, grants}) {
		this._state = state;
		this._resolved = resolved;
		this._grants = grants;

		this._level = state.levels.length;
		this._proficiencyBonus = CharacterSheetUtil.getProficiencyBonus(this._level);

		this._modifiers = state.modifiers
			.map(it => it.entity)
			.filter(it => it.isActive);

		this._items = state.inventory
			.map(({id, entity}) => ({id, entity, ent: resolved.items[id] || null}));
		this._itemsEquipped = this._items.filter(it => it.ent && it.entity.isEquipped);
		this._itemsActive = this._itemsEquipped.filter(it => !it.ent.reqAttune || it.entity.isAttuned);

		this._abilities = Parser.ABIL_ABVS
			.mergeMap(ab => {
				const score = this._getValue({
					parts: [{label: "Score", value: Number(state.abilityScores[ab]) || 0}],
					group: "ability",
					key: ab,
				});
				return {[ab]: {score, mod: Parser.getAbilityModNumber(score.total)}};
			});
	}

	/* -------------------------------------------- */

	_getValue ({parts, group, key = null, isGrouped = false}) {
		const targets = [
			CharacterSheetUtil.getTarget({group, key}),
			...isGrouped ? [group] : [],
		];
		const modifiers = this._modifiers.filter(it => targets.includes(it.target));

		const partsApplied = parts.filter(Boolean);
		const base = partsApplied.map(it => it.value).sum();
		const valuesSet = modifiers.filter(it => it.mode === MODIFIER_MODE__SET).map(it => Number(it.value) || 0);
		const bonus = modifiers.filter(it => it.mode === MODIFIER_MODE__BONUS).map(it => Number(it.value) || 0).sum();

		return {
			base,
			total: (valuesSet.length ? Math.max(...valuesSet) : base) + bonus,
			parts: partsApplied,
			modifiers,
			isModified: !!modifiers.length,
			target: targets[0],
		};
	}

	_getPartAbility (ab) { return {label: Parser.attAbvToFull(ab), value: this._abilities[ab].mod}; }

	_getPartProficiency (profLevel) {
		if (!profLevel) return null;
		return {label: profLevel > PROF_LEVEL__PROFICIENT ? "Expertise" : "Proficiency", value: this._proficiencyBonus * profLevel};
	}

	_getPartsItemBonus (prop) {
		return this._itemsActive
			.map(({ent}) => ({label: ent.name, value: Number(ent[prop])}))
			.filter(it => it.value);
	}

	_getProfMeta ({group, key, profLevelBase}) {
		const override = this._state.proficiencyOverrides[CharacterSheetUtil.getTarget({group, key})];
		return {
			profLevel: override ?? profLevelBase,
			profLevelBase,
			isProfOverridden: override != null && override !== profLevelBase,
		};
	}

	_getProfLevelBase ({type, value}) {
		return Math.max(
			PROF_LEVEL__NONE,
			...this._grants.proficiencies
				.filter(it => it.type === type && it.value === value)
				.map(it => it.level),
		);
	}

	/* -------------------------------------------- */

	getDerived () {
		const saves = Parser.ABIL_ABVS.mergeMap(ab => ({[ab]: this._getSave(ab)}));
		const skills = Object.entries(Parser.SKILL_TO_ATB_ABV).mergeMap(([skill, ab]) => ({[skill]: this._getSkill({skill, ab})}));
		const hpMax = this._getHpMax();

		return {
			level: this._level,
			proficiencyBonus: this._proficiencyBonus,
			abilities: this._abilities,
			saves,
			skills,
			initiative: this._getValue({parts: [this._getPartAbility("dex")], group: "initiative"}),
			passivePerception: this._getValue({
				parts: [{label: "Base", value: 10}, {label: "Perception", value: skills.perception.total}],
				group: "passivePerception",
			}),
			...this._getSpeedMeta(),
			hpMax,
			hpCurrent: this._state.hpCurrent == null
				? Math.max(0, hpMax.total)
				: Math.max(0, Math.min(this._state.hpCurrent, hpMax.total)),
			hitDiceFaces: this._resolved.cls?.hd?.faces ?? null,
			ac: this._getAc(),
			defenses: this._getDefenses(),
			senses: this._getSenses(),
			weapons: this._getWeapons(),
			...this._getSpellcastingMeta(),
			weight: this._getWeight(),
			attunement: {
				current: this._items.filter(it => it.entity.isAttuned).length,
				max: MAX_ATTUNED,
			},
		};
	}

	/* -------------------------------------------- */

	_getSave (ab) {
		const profMeta = this._getProfMeta({group: "save", key: ab, profLevelBase: this._getProfLevelBase({type: "save", value: ab})});
		return {
			...this._getValue({
				parts: [this._getPartAbility(ab), this._getPartProficiency(profMeta.profLevel), ...this._getPartsItemBonus("bonusSavingThrow")],
				group: "save",
				key: ab,
				isGrouped: true,
			}),
			...profMeta,
		};
	}

	_getSkill ({skill, ab}) {
		const profMeta = this._getProfMeta({group: "skill", key: skill, profLevelBase: this._getProfLevelBase({type: "skill", value: skill})});
		return {
			...this._getValue({
				parts: [this._getPartAbility(ab), this._getPartProficiency(profMeta.profLevel)],
				group: "skill",
				key: skill,
				isGrouped: true,
			}),
			...profMeta,
		};
	}

	_getSpeedMeta () {
		const {species} = this._resolved;
		const walk = typeof species?.speed === "number" ? species.speed : species?.speed?.walk;
		const others = typeof species?.speed === "object"
			? Object.entries(species.speed)
				.filter(([mode, value]) => mode !== "walk" && value)
				.map(([mode, value]) => `${mode.toTitleCase()} ${typeof value === "number" ? `${value} ft.` : "equal to Speed"}`)
			: [];

		return {
			speed: this._getValue({
				parts: [{label: species && walk != null ? species.name : "Default", value: walk ?? this.constructor._DEFAULT_SPEED}],
				group: "speed",
			}),
			speedsOther: others,
		};
	}

	_getHpMax () {
		const faces = this._resolved.cls?.hd?.faces;
		const modCon = this._abilities.con.mod;
		const parts = faces
			? this._state.levels.map((_, ix) => ({
				label: `Level ${ix + 1}`,
				value: Math.max(1, (ix ? (faces / 2) + 1 : faces) + modCon),
			}))
			: [];
		return this._getValue({parts, group: "hpMax"});
	}

	_getDefenses () {
		return Object.entries(this._grants.defenses)
			.mergeMap(([prop, values]) => ({[prop]: values.unique().sort(SortUtil.ascSortLower)}));
	}

	_getSenses () {
		const {species} = this._resolved;
		return this.constructor._SENSES
			.filter(sense => species?.[sense])
			.map(sense => `${sense.toTitleCase()} ${species[sense]} ft.`);
	}

	/* -------------------------------------------- */

	static _getItemTypeAbv (ent) {
		if (!ent?.type) return null;
		return DataUtil.itemType.unpackUid(ent.type).abbreviation;
	}

	static _getItemPropertyAbvs (ent) {
		return (ent.property || []).map(it => DataUtil.itemProperty.unpackUid(it.uid || it).abbreviation);
	}

	_getAc () {
		const armor = this._itemsEquipped.find(({ent}) => this.constructor._ITM_TYP_ABVS__ARMOR.has(this.constructor._getItemTypeAbv(ent)));
		const shield = this._itemsEquipped.find(({ent}) => this.constructor._getItemTypeAbv(ent) === Parser.ITM_TYP_ABV__SHIELD);

		return this._getValue({
			parts: [
				...armor ? this._getAc_partsArmor(armor.ent) : this._getAc_partsUnarmored(),
				shield ? {label: shield.ent.name, value: Number(shield.ent.ac) || 0} : null,
				...this._getPartsItemBonus("bonusAc"),
			],
			group: "ac",
		});
	}

	_getAc_partsArmor (ent) {
		const typeAbv = this.constructor._getItemTypeAbv(ent);
		const modDex = this._abilities.dex.mod;

		const dexterityMax = ent.dexterityMax === undefined && typeAbv === Parser.ITM_TYP_ABV__MEDIUM_ARMOR
			? 2
			: ent.dexterityMax;
		const isAddDex = ent.dexterityMax !== undefined || typeAbv !== Parser.ITM_TYP_ABV__HEAVY_ARMOR;

		return [
			{label: ent.name, value: Number(ent.ac) || 0},
			isAddDex ? {label: Parser.attAbvToFull("dex"), value: dexterityMax == null ? modDex : Math.min(modDex, dexterityMax)} : null,
		];
	}

	_getAc_partsUnarmored () {
		const {base, abilities} = AC_FORMULAS[this._state.acFormula] || AC_FORMULAS[AC_FORMULA__STANDARD];
		return [
			{label: "Unarmored", value: base},
			...abilities.map(ab => this._getPartAbility(ab)),
		];
	}

	/* -------------------------------------------- */

	static _getBaseItemName (ent) {
		const uid = typeof ent.baseItem === "string" ? ent.baseItem : ent.name;
		return uid.split("|")[0].toLowerCase();
	}

	_isWeaponProficient ({ent}) {
		const name = this.constructor._getBaseItemName(ent);
		return this._grants.proficiencies
			.filter(it => it.type === "weapon")
			.some(({value}) => {
				if (value === ent.weaponCategory) return true;
				if (value.startsWith("filter:")) return this._isWeaponProficient_filter({ent, filter: value.slice("filter:".length)});
				return value.split("|")[0] === name;
			});
	}

	_isWeaponProficient_filter ({ent, filter}) {
		const properties = this.constructor._getItemPropertyAbvs(ent).map(it => this.constructor._PROPERTY_TO_FILTER_VALUE[it]);
		return filter
			.split("|")
			.map(it => it.split("="))
			.every(([prop, values]) => {
				const options = (values || "").split(";").map(it => it.trim().toLowerCase());
				switch (prop.trim().toLowerCase()) {
					case "type": return options.includes(`${ent.weaponCategory} weapon`);
					case "property": return options.some(it => properties.includes(it));
					default: return false;
				}
			});
	}

	_getWeapons () {
		const masteryNames = this._grants.masteries.map(it => it.split("|")[0].toLowerCase());

		return this._itemsEquipped
			.filter(({ent}) => ent.weaponCategory && ent.dmg1)
			.map(({id, entity, ent}) => {
				const propertyAbvs = this.constructor._getItemPropertyAbvs(ent);
				const isRanged = this.constructor._getItemTypeAbv(ent) === Parser.ITM_TYP_ABV__RANGED_WEAPON;
				const isFinesse = propertyAbvs.includes(Parser.ITM_PROP_ABV__FINESSE);

				const isDex = isFinesse
					? this._abilities.dex.mod > this._abilities.str.mod
					: isRanged;
				const ability = isDex ? "dex" : "str";
				const profMeta = this._getProfMeta({
					group: "weapon",
					key: id,
					profLevelBase: this._isWeaponProficient({ent}) ? PROF_LEVEL__PROFICIENT : PROF_LEVEL__NONE,
				});

				const isActive = !ent.reqAttune || entity.isAttuned;
				const getPartsBonus = props => isActive
					? props.map(prop => ({label: ent.name, value: Number(ent[prop])})).filter(it => it.value)
					: [];

				return {
					id,
					name: ent.name,
					...profMeta,
					attack: this._getValue({
						parts: [this._getPartAbility(ability), this._getPartProficiency(profMeta.profLevel), ...getPartsBonus(["bonusWeapon", "bonusWeaponAttack"])],
						group: "weaponAttack",
						key: id,
						isGrouped: true,
					}),
					damage: this._getValue({
						parts: [this._getPartAbility(ability), ...getPartsBonus(["bonusWeapon", "bonusWeaponDamage"])],
						group: "weaponDamage",
						key: id,
						isGrouped: true,
					}),
					damageDice: ent.dmg1,
					damageDiceVersatile: ent.dmg2 ?? null,
					damageType: ent.dmgType ?? null,
					range: ent.range ? `${ent.range} ft.` : propertyAbvs.includes(Parser.ITM_PROP_ABV__REACH) ? "10 ft." : "5 ft.",
					mastery: ent.mastery?.length ? (ent.mastery[0].uid || ent.mastery[0]).split("|")[0] : null,
					isMasteryActive: masteryNames.includes(this.constructor._getBaseItemName(ent)),
				};
			});
	}

	/* -------------------------------------------- */

	_getSpellcastingMeta () {
		const {cls} = this._resolved;
		const isClassActive = !!cls && !!this._level;

		return {
			spellcasting: this._getSpellSources()
				.map(({sourceKey, name, ability}) => {
					const getParts = prop => [
						this._getPartAbility(ability),
						this._getPartProficiency(PROF_LEVEL__PROFICIENT),
						...this._getPartsItemBonus(prop),
					];
					return {
						sourceKey,
						name,
						ability,
						dc: this._getValue({parts: [{label: "Base", value: 8}, ...getParts("bonusSpellSaveDc")], group: "spellDc", key: sourceKey, isGrouped: true}),
						attack: this._getValue({parts: getParts("bonusSpellAttack"), group: "spellAttack", key: sourceKey, isGrouped: true}),
					};
				}),
			slots: this._getSlots(),
			pactSlots: this._getPactSlots(),
			cntCantrips: isClassActive ? cls.cantripProgression?.[this._level - 1] ?? null : null,
			cntPrepared: isClassActive ? (cls.preparedSpellsProgression || cls.spellsKnownProgression)?.[this._level - 1] ?? null : null,
		};
	}

	_getSpellSources () {
		const {cls, background, species} = this._resolved;

		const out = [];
		if (cls?.spellcastingAbility && this._level) out.push({sourceKey: ORIGIN__CLASS, name: cls.name, ability: cls.spellcastingAbility});

		this._grants.spells
			.filter(({sourceKey, ability}) => ability && !out.some(it => it.sourceKey === sourceKey))
			.forEach(({sourceKey, ability}) => {
				if (out.some(it => it.sourceKey === sourceKey)) return;
				out.push({sourceKey, name: this._getSpellSourceName({sourceKey, background, species}), ability});
			});

		return out;
	}

	_getSpellSourceName ({sourceKey, background, species}) {
		if (sourceKey === ORIGIN__BACKGROUND) return background.name;
		if (sourceKey === ORIGIN__SPECIES) return species.name;
		return this._grants.feats.find(it => it.key === sourceKey)?.ent?.name ?? "Other";
	}

	_getSlots () {
		const out = [...new Array(9)].map(() => 0);
		(this._resolved.cls?.classTableGroups || [])
			.forEach(group => (group.rowsSpellProgression?.[this._level - 1] || [])
				.forEach((cnt, ix) => out[ix] = cnt));
		return out;
	}

	_getPactSlots () {
		for (const group of this._resolved.cls?.classTableGroups || []) {
			const ixCount = (group.colLabels || []).indexOf("Spell Slots");
			const ixLevel = (group.colLabels || []).indexOf("Slot Level");
			const row = group.rows?.[this._level - 1];
			if (!~ixCount || !~ixLevel || !row) continue;
			return {count: Number(row[ixCount]), level: parseInt(`${row[ixLevel]}`.replace(/^{@filter /, ""))};
		}
		return null;
	}

	/* -------------------------------------------- */

	_getWeight () {
		return {
			carried: Number(
				this._items
					.map(({entity, ent}) => (ent?.weight || 0) * (entity.quantity || 0))
					.sum()
					.toFixed(2),
			),
			max: this._abilities.str.score.total * this.constructor._CARRY_MULTIPLIER,
		};
	}
}

export class CharacterSheetCalculator {
	static getDerived ({state, resolved, grants}) {
		return new _CharacterSheetCalculatorRun({state, resolved, grants}).getDerived();
	}
}
