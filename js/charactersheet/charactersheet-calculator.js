import {
	AC_FORMULA__STANDARD,
	AC_FORMULAS,
	MAX_ATTUNED,
	MAX_LEVEL,
	MODIFIER_MODE__BONUS,
	MODIFIER_MODE__SET,
	MULTICLASS_SPELL_SLOTS,
	ORIGIN__BACKGROUND,
	ORIGIN__SPECIES,
	PROF_LEVEL__NONE,
	PROF_LEVEL__PROFICIENT,
} from "./charactersheet-consts.js";
import {CharacterSheetLevels} from "./charactersheet-levels.js";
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

		this._casters = this._getCasters();

		this._modifiers = state.modifiers
			.map(it => it.entity)
			.filter(it => it.isActive);

		this._items = state.inventory
			.map(({id, entity}) => ({id, entity, ent: resolved.items[id] || null}));
		this._itemsEquipped = this._items.filter(it => it.ent && it.entity.isEquipped);
		this._itemsActive = this._itemsEquipped.filter(it => !it.ent.reqAttune || it.entity.isAttuned);

		this._abilities = Parser.ABIL_ABVS
			.mergeMap(ab => {
				const score = this._getValue({parts: this._getPartsAbilityScore(ab), group: "ability", key: ab});
				return {[ab]: {score, mod: Parser.getAbilityModNumber(score.total)}};
			});
	}

	_getPartsAbilityScore (ab) {
		let total = Number(this._state.abilityScores[ab]) || 0;
		return [
			{label: "Score", value: total},
			...this._grants.abilityIncreases
				.filter(it => it.ability === ab)
				.sort((a, b) => SortUtil.ascSort(a.max, b.max))
				.map(({amount, max, label}) => {
					const value = Math.min(amount, Math.max(0, max - total));
					total += value;
					return {label, value};
				})
				.filter(it => it.value),
		];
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
			hpCurrent: CharacterSheetUtil.getHpCurrent({state: this._state, hpMax: hpMax.total}),
			hitDice: this._getHitDice(),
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
		const modCon = this._abilities.con.mod;
		const parts = CharacterSheetLevels.getLevelMetas(this._state)
			.map(({hash, hp, characterLevel}) => {
				const cls = this._resolved.classes[hash];
				const faces = cls?.hd?.faces;
				if (!faces) return null;

				const value = characterLevel === 1 ? faces : Math.min(hp ?? CharacterSheetLevels.getHpAverage(faces), faces);
				return {label: `Level ${characterLevel}${this._grants.classes.length > 1 ? ` (${cls.name})` : ""}`, value: Math.max(1, value + modCon)};
			});
		return this._getValue({parts, group: "hpMax"});
	}

	_getHitDice () {
		return this._grants.classes
			.filter(({ent}) => ent?.hd?.faces)
			.map(({hash, level, ent}) => {
				const spent = Math.min(level, this._state.hitDiceSpent[hash] || 0);
				return {classHash: hash, name: ent.name, faces: ent.hd.faces, total: level, spent, remaining: level - spent};
			});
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
			casters: this._casters.map(({slots, pactSlots, progression, level, ...rest}) => rest),
		};
	}

	_getCasters () {
		return this._grants.classes
			.map(({ent: cls, subclass, hash, origin, level}) => {
				const ent = [cls, subclass].find(it => it?.spellcastingAbility);
				if (!ent) return null;

				const isSubclass = ent === subclass;
				const slots = this._getSlotsOwn({groups: isSubclass ? ent.subclassTableGroups : ent.classTableGroups, level});
				const pactSlots = this._getPactSlotsOwn({groups: ent.classTableGroups, level});
				if (!ent.casterProgression && !pactSlots && !slots.some(Boolean)) return null;

				return {
					origin,
					classHash: hash,
					name: cls.name,
					ability: ent.spellcastingAbility,
					cantrips: ent.cantripProgression?.[level - 1] ?? null,
					prepared: (ent.preparedSpellsProgression || ent.spellsKnownProgression)?.[level - 1] ?? null,
					maxSpellLevel: pactSlots?.level ?? slots.findLastIndex(Boolean) + 1,
					spellListName: isSubclass ? this._getSpellListName(ent) ?? cls.name : cls.name,
					pactSlots,
					slots,
					progression: ent.casterProgression,
					level,
				};
			})
			.filter(Boolean);
	}

	_getSpellListName (subclass) {
		for (const set of subclass.additionalSpells || []) {
			for (const {all} of Object.values(set.expanded || {}).flat()) {
				const [, name] = /(?:^|\|)class=([^|;]+)/.exec(all || "") || [];
				if (name) return name;
			}
		}
		return null;
	}

	_getSpellSources () {
		const {background, species} = this._resolved;

		const out = this._casters.map(({origin, name, ability}) => ({sourceKey: origin, name, ability}));

		this._grants.spells
			.forEach(({sourceKey, ability}) => {
				if (!ability || out.some(it => it.sourceKey === sourceKey)) return;
				out.push({sourceKey, name: this._getSpellSourceName({sourceKey, background, species}), ability});
			});

		return out;
	}

	_getSpellSourceName ({sourceKey, background, species}) {
		if (sourceKey === ORIGIN__BACKGROUND) return background.name;
		if (sourceKey === ORIGIN__SPECIES) return species.name;

		const cls = this._grants.classes.find(it => [it.origin, it.originSubclass].includes(sourceKey));
		if (cls) return cls.originSubclass === sourceKey ? cls.subclassName : cls.ent.name;

		return this._grants.feats.find(it => it.key === sourceKey)?.ent?.name ?? "Other";
	}

	/* -------------------------------------------- */

	static _CASTER_PROGRESSION_TO_FN_LEVEL = {
		"full": level => level,
		"artificer": level => Math.ceil(level / 2),
		"1/2": level => Math.floor(level / 2),
		"1/3": level => Math.floor(level / 3),
	};

	_getSlotsOwn ({groups, level}) {
		const out = [...new Array(9)].map(() => 0);
		(groups || [])
			.forEach(group => (group.rowsSpellProgression?.[level - 1] || [])
				.forEach((cnt, ix) => out[ix] = cnt));
		return out;
	}

	_getSlots () {
		const casters = this._casters.filter(it => it.slots.some(Boolean));
		if (casters.length <= 1) return casters[0]?.slots ?? this._getSlotsOwn({groups: null, level: 0});

		const level = casters
			.map(it => this.constructor._CASTER_PROGRESSION_TO_FN_LEVEL[it.progression]?.(it.level) ?? 0)
			.sum();
		return [...MULTICLASS_SPELL_SLOTS[Math.min(MAX_LEVEL, level) - 1] || casters[0].slots];
	}

	_getPactSlots () { return this._casters.find(it => it.pactSlots)?.pactSlots ?? null; }

	_getPactSlotsOwn ({groups, level}) {
		for (const group of groups || []) {
			const ixCount = (group.colLabels || []).indexOf("Spell Slots");
			const ixLevel = (group.colLabels || []).indexOf("Slot Level");
			const row = group.rows?.[level - 1];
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
