import {
	AC_FORMULA__STANDARD,
	AC_FORMULAS,
	DEFENSE_PROPS,
	KEY__UNARMED_STRIKE,
	MAX_ABILITY_SCORE,
	MAX_ATTUNED,
	MAX_LEVEL,
	MODIFIER_MODE__BONUS,
	MODIFIER_MODE__SET,
	ORIGIN__BACKGROUND,
	ORIGIN__SPECIES,
	PROF_LEVEL__NONE,
	PROF_LEVEL__PROFICIENT,
	SKILL_TO_FOUNDRY,
} from "./charactersheet-consts.js";
import {CharacterSheetClassResources} from "./charactersheet-classresources.js";
import {CharacterSheetFoundry} from "./charactersheet-foundry.js";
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

	static _PROPERTY_TO_FOUNDRY = {
		[Parser.ITM_PROP_ABV__AMMUNITION]: "amm",
		[Parser.ITM_PROP_ABV__FINESSE]: "fin",
		[Parser.ITM_PROP_ABV__HEAVY]: "hvy",
		[Parser.ITM_PROP_ABV__LIGHT]: "lgt",
		[Parser.ITM_PROP_ABV__LOADING]: "lod",
		[Parser.ITM_PROP_ABV__REACH]: "rch",
		[Parser.ITM_PROP_ABV__THROWN]: "thr",
		[Parser.ITM_PROP_ABV__TWO_HANDED]: "two",
		[Parser.ITM_PROP_ABV__VERSATILE]: "ver",
	};

	static _SENSES = ["darkvision", "blindsight", "tremorsense", "truesight"];
	static _SPEED_MIN = 5;

	constructor ({state, resolved, grants}) {
		this._state = state;
		this._resolved = resolved;
		this._grants = grants;

		this._level = state.levels.length;

		this._casters = this._getCasters();

		this._modifiers = state.modifiers
			.map(it => it.entity)
			.filter(it => it.isActive);

		this._items = state.inventory
			.map(({id, entity}) => ({id, entity, ent: resolved.items[id] || null}));
		this._itemsEquipped = this._items.filter(it => it.ent && it.entity.isEquipped);
		this._itemsActive = this._itemsEquipped.filter(it => !it.ent.reqAttune || it.entity.isAttuned);

		this._proficiencyBonus = Parser.levelToPb(this._level) + this._getPartsItemBonus("bonusProficiencyBonus").map(it => it.value).sum();

		this._abilities = Parser.ABIL_ABVS
			.mergeMap(ab => {
				const score = this._getValue({parts: this._getPartsAbilityScore(ab), group: "ability", key: ab});
				return {[ab]: {score, mod: Parser.getAbilityModNumber(score.total)}};
			});

		this._varsEffects = {
			...grants.varsEffects,
			...Parser.ABIL_ABVS.mergeMap(ab => ({[`abilities.${ab}.mod`]: this._abilities[ab].mod})),
			...grants.classes.filter(({ent}) => ent).mergeMap(({ent, level}) => ({[`classes.${ent.name.toLowerCase()}.levels`]: level})),
			"prof": this._proficiencyBonus,
			"attributes.prof": this._proficiencyBonus,
			"details.level": this._level,
		};
	}

	/* -------------------------------------------- */

	_getEffectChanges (...keys) {
		return this._grants.effects
			.flatMap(({id, source, changes}) => changes
				.filter(it => keys.includes(it.key))
				.map(({mode, value}) => ({
					effectId: id,
					source,
					label: source.name,
					mode,
					valueRaw: value,
					value: CharacterSheetFoundry.getEvaluated({formula: value, vars: this._varsEffects}),
					isDisabled: !!this._state.effectsDisabled[id],
				})));
	}

	_getPartsRollMode (...keys) {
		return this._getEffectChanges(...keys)
			.filter(({value}) => value)
			.map(({mode, valueRaw, value, ...part}) => ({...part, value: 0, rollMode: Math.sign(value), text: value > 0 ? "Advantage" : "Disadvantage"}));
	}

	static _getRollMode (parts) {
		const rollModes = parts.filter(it => it && !it.isDisabled && it.rollMode).map(it => it.rollMode);
		return rollModes.includes(1) === rollModes.includes(-1) ? 0 : rollModes[0];
	}

	_getRollModeMeta (...keys) {
		const parts = this._getPartsRollMode(...keys);
		return {rollMode: this.constructor._getRollMode(parts), parts};
	}

	_getPartsEffect (...keys) {
		return this._getEffectChanges(...keys)
			.filter(({mode, value}) => mode === "ADD" && value)
			.map(({mode, valueRaw, ...part}) => part);
	}

	_getWeaponEffects ({category, properties}) {
		return this._grants.effects
			.filter(it => it.weaponEffects)
			.map(({id, source, weaponEffects}) => {
				const effect = weaponEffects.find(it => (!it.categories.length || it.categories.includes(category))
					&& it.properties.every(property => properties.includes(property)));
				if (!effect) return null;
				return {
					isFinesse: effect.isFinesse,
					dice: effect.formulaDamage ? CharacterSheetFoundry.getDice({formula: effect.formulaDamage, vars: this._varsEffects}) : null,
					part: {effectId: id, source, label: source.name, value: 0, isDisabled: !!this._state.effectsDisabled[id]},
				};
			})
			.filter(Boolean);
	}

	static _getDiceAverage (dice) {
		const [, number, faces] = /^(\d*)d(\d+)$/.exec(dice || "") || [];
		return faces ? Number(number || 1) * (Number(faces) + 1) / 2 : 0;
	}

	_getWeaponEffectMeta (opts) {
		const effects = this._getWeaponEffects(opts);
		const effectsActive = effects.filter(({part}) => !part.isDisabled);
		return {
			isFinesse: effectsActive.some(it => it.isFinesse),
			dice: effectsActive
				.map(it => it.dice)
				.filter(Boolean)
				.sort((a, b) => this.constructor._getDiceAverage(b) - this.constructor._getDiceAverage(a))[0] ?? null,
			partsAttack: effects.filter(it => it.isFinesse).map(({part}) => ({...part, text: "Finesse"})),
			partsDamage: effects.filter(it => it.dice).map(({part, dice}) => ({...part, text: dice})),
		};
	}

	static _RES_KEYS_EFFECT = [
		/^system\.attributes\.movement\.(?:walk|bonus|climb|swim|fly|burrow|speeds\.[a-z]+)$/,
		/^system\.attributes\.hp\.bonuses\.(?:overall|level)$/,
		/^system\.attributes\.ac\.(?:bonus|formula)$/,
		/^system\.attributes\.init\.(?:bonus|roll\.bonus|roll\.mode|total)$/,
		/^system\.attributes\.(?:death|concentration)\.roll\.mode$/,
		/^system\.abilities\.[a-z]{3}\.(?:save|check)\.roll\.mode$/,
		/^system\.skills\.[a-z]{3}\.roll\.mode$/,
		/^system\.attributes\.senses\.(?:ranges\.)?(?:darkvision|blindsight|tremorsense|truesight)$/,
		/^system\.attributes\.attunement\.max$/,
		/^system\.bonuses\.abilities\.(?:check|skill|save)$/,
		/^system\.abilities\.[a-z]{3}\.(?:bonuses\.(?:check|save)|save\.roll\.bonus)$/,
		/^system\.skills\.[a-z]{3}\.bonuses\.check$/,
		/^system\.bonuses\.[mr]wak\.(?:attack|damage)$/,
		/^system\.bonuses\.(?:[mr]sak\.attack|spell\.dc)$/,
		/^system\.traits\.(?:dr|di|ci)\.value$/,
		/^system\.traits\.languages\.value$/,
		/^system\.traits\.dm\.amount\.[a-z]+$/,
	];

	_getEffectsListed () {
		return this._grants.effects
			.filter(({changes, weaponEffects}) => weaponEffects || changes.some(({key}) => this.constructor._RES_KEYS_EFFECT.some(re => re.test(key))))
			.map(({id, source}) => ({id, source, isDisabled: !!this._state.effectsDisabled[id]}));
	}

	_getPartsEffectCheck (ab, skill = null) {
		return this._getPartsEffect(
			"system.bonuses.abilities.check",
			`system.abilities.${ab}.bonuses.check`,
			...skill ? ["system.bonuses.abilities.skill", `system.skills.${SKILL_TO_FOUNDRY[skill]}.bonuses.check`] : [],
		);
	}

	/* -------------------------------------------- */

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
			...this._getPartsAbilityScoreItems({ab, fnGetTotal: () => total, fnAdd: value => total += value}),
		];
	}

	_getPartsAbilityScoreItems ({ab, fnGetTotal, fnAdd}) {
		const getParts = fnGetValue => this._itemsActive
			.map(({id, ent}) => {
				const value = fnGetValue(ent.ability || {}, this._grants.itemIdToAbilityMax[id]?.[ab] ?? MAX_ABILITY_SCORE);
				fnAdd(value);
				return {label: ent.name, value};
			})
			.filter(it => it.value);

		return [
			...getParts((ability, max) => {
				const amount = Number(ability[ab]) || 0;
				return amount > 0 ? Math.min(amount, Math.max(0, max - fnGetTotal())) : amount;
			}),
			...getParts(ability => Math.max(0, (ability.static?.[ab] || 0) - fnGetTotal())),
		];
	}

	/* -------------------------------------------- */

	_getValue ({parts, group, key = null, isGrouped = false}) {
		const targets = [
			CharacterSheetUtil.getTarget({group, key}),
			...isGrouped ? [group] : [],
		];
		const modifiers = this._modifiers.filter(it => targets.includes(it.target));

		const partsApplied = parts.filter(it => it && !it.isDisabled);
		const base = partsApplied.map(it => it.value).sum();
		const valuesSet = modifiers.filter(it => it.mode === MODIFIER_MODE__SET).map(it => Number(it.value) || 0);
		const bonus = modifiers.filter(it => it.mode === MODIFIER_MODE__BONUS).map(it => Number(it.value) || 0).sum();

		return {
			base,
			total: (valuesSet.length ? Math.max(...valuesSet) : base) + bonus,
			rollMode: this.constructor._getRollMode(parts),
			parts: partsApplied,
			partsDisabled: parts.filter(it => it?.isDisabled),
			modifiers,
			isModified: !!modifiers.length,
			target: targets[0],
		};
	}

	_getPartAbility (ab) { return {label: Parser.attAbvToFull(ab), value: this._abilities[ab].mod}; }

	_getPartProficiency (profLevel, {isProfOverridden = false, profSources = []} = {}) {
		if (!profLevel) return null;
		const ptSource = isProfOverridden ? "set by hand" : profSources.join(", ");
		const name = profLevel > PROF_LEVEL__PROFICIENT ? "Expertise" : "Proficiency";
		return {label: `${name}${ptSource ? ` (${ptSource})` : ""}`, value: this._proficiencyBonus * profLevel};
	}

	_getPartsItemBonus (prop) {
		return this._itemsActive
			.map(({ent}) => ({label: ent.name, value: Number(ent[prop])}))
			.filter(it => it.value);
	}

	_getProfMeta ({group, key, profLevelBase, profSources = []}) {
		const override = this._state.proficiencyOverrides[CharacterSheetUtil.getTarget({group, key})];
		return {
			profLevel: override ?? profLevelBase,
			profLevelBase,
			profSources,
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
		const resources = CharacterSheetClassResources.getResources({classes: this._grants.classes, state: this._state, defs: this._grants.resources, vars: this._varsEffects});

		return {
			level: this._level,
			proficiencyBonus: this._proficiencyBonus,
			abilities: this._abilities,
			saves,
			skills,
			initiative: this._getValue({
				parts: [
					this._getPartAbility("dex"),
					...this._getPartsEffectCheck("dex"),
					...this._getPartsEffect("system.attributes.init.bonus", "system.attributes.init.roll.bonus", "system.attributes.init.total"),
					...this._getPartsItemBonus("bonusAbilityCheck"),
					...this._getPartsRollMode("system.attributes.init.roll.mode", "system.abilities.dex.check.roll.mode"),
				],
				group: "initiative",
			}),
			deathSave: this._getRollModeMeta("system.attributes.death.roll.mode"),
			concentration: this._getRollModeMeta("system.attributes.concentration.roll.mode"),
			passivePerception: this._getValue({
				parts: [{label: "Base", value: 10}, {label: "Perception", value: skills.perception.total}],
				group: "passivePerception",
			}),
			...this._getSpeedMeta(),
			hpMax,
			hpCurrent: CharacterSheetUtil.getHpCurrent({state: this._state, hpMax: hpMax.total}),
			hitDice: this._getHitDice(),
			ac: this._getAc(),
			...this._getDefenseMeta(),
			damageReductions: this._getDamageReductions(),
			effects: this._getEffectsListed(),
			senses: this._getSenses(),
			weapons: this._getWeapons(),
			unarmedStrike: this._getUnarmedStrike(),
			resources,
			activities: this._getActivities({resources}),
			...this._getSpellcastingMeta(),
			weight: this._getWeight(),
			attunement: {
				current: this._items.filter(it => it.entity.isAttuned).length,
				max: MAX_ATTUNED + this._getPartsEffect("system.attributes.attunement.max").filter(it => !it.isDisabled).map(it => it.value).sum(),
			},
		};
	}

	/* -------------------------------------------- */

	_getSave (ab) {
		const profMeta = this._getProfMeta({group: "save", key: ab, profLevelBase: this._getProfLevelBase({type: "save", value: ab}), profSources: CharacterSheetUtil.getProficiencySources({grants: this._grants, type: "save", values: [ab]})});
		return {
			...this._getValue({
				parts: [
					this._getPartAbility(ab),
					this._getPartProficiency(profMeta.profLevel, profMeta),
					...this._getPartsEffect("system.bonuses.abilities.save", `system.abilities.${ab}.bonuses.save`, `system.abilities.${ab}.save.roll.bonus`),
					...this._getPartsItemBonus("bonusSavingThrow"),
					...this._getPartsRollMode(`system.abilities.${ab}.save.roll.mode`),
				],
				group: "save",
				key: ab,
				isGrouped: true,
			}),
			...profMeta,
		};
	}

	_getSkill ({skill, ab}) {
		const profMeta = this._getProfMeta({group: "skill", key: skill, profLevelBase: this._getProfLevelBase({type: "skill", value: skill}), profSources: CharacterSheetUtil.getProficiencySources({grants: this._grants, type: "skill", values: [skill]})});
		return {
			...this._getValue({
				parts: [
					this._getPartAbility(ab),
					this._getPartProficiency(profMeta.profLevel, profMeta),
					...this._getPartsEffectCheck(ab, skill),
					...this._getPartsItemBonus("bonusAbilityCheck"),
					...this._getPartsRollMode(`system.skills.${SKILL_TO_FOUNDRY[skill]}.roll.mode`, `system.abilities.${ab}.check.roll.mode`),
				],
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
		const base = {label: species && walk != null ? species.name : "Default", value: walk ?? this.constructor._DEFAULT_SPEED};

		const speed = this._getValue({
			parts: [
				base,
				...this._itemsActive.map(({ent}) => ({label: ent.name, value: Math.max(0, (ent.modifySpeed?.static?.walk || 0) - base.value)})).filter(it => it.value),
				...this._getPartsEffect("system.attributes.movement.walk", "system.attributes.movement.bonus"),
				...this._itemsActive.map(({ent}) => ({label: ent.name, value: ent.modifySpeed?.bonus?.walk ?? ent.modifySpeed?.bonus?.["*"]})).filter(it => it.value),
				...this._getPartsSpeedArmor(),
			],
			group: "speed",
		});

		const modeToSources = {};
		const add = (mode, value, source) => (modeToSources[mode] ||= []).push({...source, value, text: `${value} ft.`});

		const sourceSpecies = this._getSourceSpecies();
		if (typeof species?.speed === "object") {
			Object.entries(species.speed)
				.filter(([mode, value]) => mode !== "walk" && (value === true || typeof value === "number"))
				.forEach(([mode, value]) => add(mode, value === true ? speed.total : value, sourceSpecies));
		}
		this._varsEffects["attributes.movement.speed"] = speed.total;
		["climb", "swim", "fly", "burrow"]
			.forEach(mode => this._getEffectChanges(`system.attributes.movement.${mode}`, `system.attributes.movement.speeds.${mode}`)
				.filter(({value}) => value >= this.constructor._SPEED_MIN)
				.forEach(change => add(mode, change.value, this._getSourceEffect(change))));
		this._itemsActive.forEach(item => {
			Object.entries(item.ent.modifySpeed?.equal || {}).filter(([, to]) => to === "walk").forEach(([mode]) => add(mode, speed.total, this._getSourceItem(item)));
			Object.entries(item.ent.modifySpeed?.static || {}).filter(([mode]) => mode !== "walk").forEach(([mode, value]) => add(mode, value, this._getSourceItem(item)));
		});

		return {
			speed,
			speedsOther: Object.entries(modeToSources)
				.map(([mode, sources]) => ({mode, value: Math.max(0, ...sources.filter(it => !it.isDisabled).map(it => it.value)), sources}))
				.filter(({value}) => value)
				.map(meta => ({...meta, text: `${meta.mode.toTitleCase()} ${meta.value} ft.`})),
		};
	}

	_getPartsSpeedArmor () {
		const armor = this._itemsEquipped
			.find(({ent}) => this.constructor._ITM_TYP_ABVS__ARMOR.has(this.constructor._getItemTypeAbv(ent)) && Number(ent.strength) > this._abilities.str.score.total);
		return armor ? [{label: `${armor.ent.name} (Strength ${armor.ent.strength})`, value: -10}] : [];
	}

	_getHpMax () {
		const parts = CharacterSheetLevels.getHpMetas({state: this._state, classes: this._resolved.classes, modCon: this._abilities.con.mod})
			.filter(({faces}) => faces)
			.map(({hash, characterLevel, total}) => ({
				label: `Level ${characterLevel}${this._grants.classes.length > 1 ? ` (${this._resolved.classes[hash].name})` : ""}`,
				value: total,
			}));
		return this._getValue({
			parts: [
				...parts,
				...this._getPartsEffect("system.attributes.hp.bonuses.overall"),
				...this._getPartsEffect("system.attributes.hp.bonuses.level").map(part => ({...part, value: part.value * this._level})),
			],
			group: "hpMax",
		});
	}

	_getHitDice () {
		return this._grants.classes
			.filter(({ent}) => ent?.hd?.faces)
			.map(({hash, level, ent}) => {
				const spent = Math.min(level, this._state.hitDiceSpent[hash] || 0);
				return {classHash: hash, name: ent.name, faces: ent.hd.faces, total: level, spent, remaining: level - spent};
			});
	}

	static _ACTIVATION_TO_DISPLAY = {
		"action": "Action",
		"bonus": "Bonus Action",
		"reaction": "Reaction",
		"special": "Special",
		"minute": "Minute",
		"hour": "Hour",
		"shortRest": "Short Rest",
		"longRest": "Long Rest",
		"encounter": "Encounter",
		"turnStart": "Start of Turn",
		"day": "Day",
	};

	_getActivationText ({type, value}) {
		const name = this.constructor._ACTIVATION_TO_DISPLAY[type] || type.toTitleCase();
		return value > 1 ? `${value} ${name}s` : name;
	}

	_getActivityAbility ({activity, ability}) {
		if (Parser.ABIL_ABVS.includes(ability)) return ability;
		if (ability === "spellcasting" || activity.attack?.classification === "spell") {
			return (this._casters.find(it => it.classHash === activity.classHash) || this._casters[0])?.ability ?? null;
		}
		if (activity.attack) return activity.attack.value === "ranged" ? "dex" : "str";
		return null;
	}

	/** e.g. "(1 + 2)d8" to "3d8" */
	static _getWithDiceCountsEvaluated (formula) {
		for (let ixEnd = formula.search(/\)d\d/); ~ixEnd; ixEnd = formula.search(/\)d\d/)) {
			let ixStart = ixEnd;
			for (let depth = 1; depth && ixStart > 0;) {
				const char = formula[--ixStart];
				if (char === ")") ++depth;
				else if (char === "(") --depth;
			}
			// Include a function name, as in "floor(5 / 2)d8"
			while (/[a-z]/i.test(formula[ixStart - 1] || "")) --ixStart;

			const count = CharacterSheetFoundry.getEvaluated({formula: formula.slice(ixStart, ixEnd + 1), vars: {}});
			if (count == null) return formula;
			formula = `${formula.slice(0, ixStart)}${count}${formula.slice(ixEnd + 1)}`;
		}
		return formula;
	}

	_getActivityFormula ({formula, vars}) {
		const withDice = `${formula}`.replace(/(\d)@([a-z]+(?:[-.][a-z]+)*)/gi, (m, number, path) => {
			const [, faces] = /^\d*d(\d+)$/.exec(`${vars[path] ?? ""}`) || [];
			return faces ? `${number}d${faces}` : m;
		});
		const resolved = this.constructor._getWithDiceCountsEvaluated(
			withDice.replace(/@([a-z]+(?:[-.][a-z]+)*)/gi, (m, path) => vars[path] ?? m)
				.replace(/\[[^\]]*\]/g, "")
				.replace(/\s+/g, " ")
				.trim(),
		);
		if (!resolved || /[@\]]/.test(resolved)) return null;
		try {
			if (!Renderer.dice.lang.getTree3(resolved)) return null;
		} catch (e) {
			return null;
		}
		const total = /d\d/.test(resolved) ? null : CharacterSheetFoundry.getEvaluated({formula: resolved, vars: {}});
		return total != null ? `${total}` : resolved.replace(/\+\s*-/g, "- ").replace(/ [+-] 0(?![\d.d])/g, "");
	}

	_isActivityVisible ({visibility, level, className}) {
		if (!visibility) return true;
		const levelClass = visibility.identifier
			? this._grants.classes.find(it => it.ent?.name?.toLowerCase() === visibility.identifier.toLowerCase())?.level ?? level
			: level;
		return (visibility.min == null || levelClass >= visibility.min) && (visibility.max == null || levelClass <= visibility.max);
	}

	_getActivityResource ({consume, resources}) {
		return resources.find(it => consume.idsResource.includes(it.idDef))
			|| (consume.name ? resources.find(it => [it.nameConsumed, it.name].some(nameOther => nameOther?.startsWith(consume.name))) : null)
			|| null;
	}

	_getActivities ({resources}) {
		return this._grants.activities
			.filter(activity => this._isActivityVisible(activity))
			.map(activity => {
				const ability = this._getActivityAbility({activity, ability: activity.attack?.ability ?? activity.check?.ability ?? null});
				const mod = ability ? this._abilities[ability].mod : 0;
				const vars = {...this._varsEffects, "mod": mod, "level": activity.level, "item.level": activity.level};

				const attackBonus = activity.attack?.bonus ? CharacterSheetFoundry.getEvaluated({formula: activity.attack.bonus, vars}) : 0;
				const attack = activity.attack && ability && attackBonus != null
					? mod + this._proficiencyBonus + attackBonus
					: null;

				const getDc = () => {
					const {calculation, formula} = activity.save;
					if (Parser.ABIL_ABVS.includes(calculation)) return 8 + this._proficiencyBonus + this._abilities[calculation].mod;
					if (calculation === "spellcasting") {
						const abilityCasting = this._getActivityAbility({activity, ability: "spellcasting"});
						return abilityCasting ? 8 + this._proficiencyBonus + this._abilities[abilityCasting].mod : null;
					}
					return formula ? CharacterSheetFoundry.getEvaluated({formula, vars}) : null;
				};

				const getRolls = parts => parts
					.map(({formula, types}) => ({formula: this._getActivityFormula({formula, vars}), formulaRaw: formula, types}))
					.filter(it => it.formulaRaw);

				return {
					id: activity.id,
					name: activity.name && activity.name.toLowerCase() !== activity.source.name.toLowerCase() ? `${activity.source.name}: ${activity.name}` : activity.source.name,
					source: activity.source,
					type: activity.type,
					activationText: this._getActivationText(activity.activation),
					condition: activity.activation.condition,
					rangeText: activity.rangeText,
					ability,
					attack,
					save: activity.save ? {abilities: activity.save.abilities, dc: getDc()} : null,
					damage: getRolls(activity.damage),
					healing: activity.healing ? getRolls([activity.healing]) : [],
					consumes: activity.consumes
						.map(consume => ({resource: this._getActivityResource({consume, resources}), amount: CharacterSheetFoundry.getEvaluated({formula: consume.formula, vars})}))
						.filter(({resource, amount}) => resource && amount)
						.map(({resource, amount}) => ({resourceKey: resource.key, amount})),
					effectsSwitchable: activity.idsEffect
						.map(id => this._grants.effectsSwitchable.find(it => it.id === id))
						.filter(Boolean),
				};
			});
	}

	_getSourceSpecies () {
		return {name: this._resolved.species?.name || "Species", ref: this._grants.originToRef[ORIGIN__SPECIES] || null};
	}

	_getSourceItem ({entity, ent}) { return {name: ent.name, ref: entity.ref || null}; }

	_getSourceEffect ({label, source, effectId, isDisabled}) { return {name: label, ref: source?.ref || null, effectId, isDisabled}; }

	static _getSourcesUnique (sources) {
		return sources.filter((it, i, arr) => arr.findIndex(other => other.name === it.name && other.effectId === it.effectId) === i);
	}

	_getDefenseMeta () {
		const metas = [
			...this._grants.defenses
				.map(({type, value}) => ({type, value, sources: CharacterSheetUtil.getDefenseSourceMetas({grants: this._grants, type, values: [value]})})),
			...this._itemsActive
				.flatMap(item => DEFENSE_PROPS
					.flatMap(type => (item.ent[type] || [])
						.filter(it => typeof it === "string")
						.map(value => ({type, value, sources: [this._getSourceItem(item)]})))),
			...[
				{type: "resist", key: "system.traits.dr.value", values: Parser.DMG_TYPES},
				{type: "immune", key: "system.traits.di.value", values: Parser.DMG_TYPES},
				{type: "conditionImmune", key: "system.traits.ci.value", values: Parser.CONDITIONS},
			]
				.flatMap(({type, key, values}) => this._getEffectChanges(key)
					.filter(({valueRaw}) => values.includes(valueRaw))
					.map(change => ({type, value: change.valueRaw, sources: [this._getSourceEffect(change)]}))),
		];
		const getMetas = type => metas.filter(it => it.type === type);
		const getSources = (type, value) => this.constructor._getSourcesUnique(getMetas(type).filter(it => it.value === value).flatMap(it => it.sources));
		const getValues = type => getMetas(type)
			.map(it => it.value)
			.unique()
			.filter(value => getSources(type, value).some(it => !it.isDisabled))
			.sort(SortUtil.ascSortLower);

		return {
			defenses: DEFENSE_PROPS.mergeMap(type => ({[type]: getValues(type)})),
			defenseSources: DEFENSE_PROPS.mergeMap(type => ({[type]: getValues(type).mergeMap(value => ({[value]: getSources(type, value)}))})),
		};
	}

	_getDamageReductions () {
		const out = [];
		Parser.DMG_TYPES
			.forEach(type => this._getEffectChanges(`system.traits.dm.amount.${type}`)
				.filter(({mode, value}) => mode === "ADD" && value < 0)
				.forEach(change => {
					const meta = out.find(it => it.value === -change.value && it.source.effectId === change.effectId);
					if (meta) meta.types.push(type);
					else out.push({value: -change.value, source: this._getSourceEffect(change), types: [type]});
				}));
		return out
			.map(meta => ({...meta, text: `${meta.types.joinConjunct(", ", " and ").uppercaseFirst()} ${meta.value}`}));
	}

	_getSenses () {
		const sourcesFixed = [
			{source: this._getSourceSpecies(), obj: this._resolved.species},
			...this._grants.feats
				.filter(({ent}) => ent?.senses)
				.flatMap(({ent}) => ent.senses.map(obj => ({source: {name: ent.name, ref: CharacterSheetUtil.getRef({page: UrlUtil.PG_FEATS, ent})}, obj}))),
		];
		return this.constructor._SENSES
			.map(sense => {
				const changes = this._getEffectChanges(`system.attributes.senses.${sense}`, `system.attributes.senses.ranges.${sense}`)
					.filter(({value}) => value);
				const changesActive = changes.filter(it => !it.isDisabled);
				const range = Math.max(
					0,
					...sourcesFixed.map(({obj}) => obj?.[sense] || 0),
					...changesActive.filter(({mode}) => mode !== "ADD").map(it => it.value),
				)
					+ changesActive.filter(({mode}) => mode === "ADD").map(it => it.value).sum();
				const sources = [
					...sourcesFixed
						.filter(({obj}) => obj?.[sense])
						.map(({source, obj}) => ({...source, text: `${obj[sense]} ft.`})),
					...changes.map(change => ({...this._getSourceEffect(change), text: `${change.mode === "ADD" ? "+" : ""}${change.value} ft.`})),
				];
				return {sense, range, sources, text: `${sense.toTitleCase()} ${range} ft.`};
			})
			.filter(({range}) => range);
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
				...this._getPartsEffect("system.attributes.ac.bonus"),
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
		const parts = [
			{label: "Unarmored", value: base},
			...abilities.map(ab => this._getPartAbility(ab)),
		];
		if (this._state.acFormula !== AC_FORMULA__STANDARD) return parts;

		const partsFormula = this._getEffectChanges("system.attributes.ac.formula")
			.filter(({value}) => value)
			.map(({mode, valueRaw, ...part}) => part);
		const partBest = partsFormula
			.filter(it => !it.isDisabled)
			.sort((a, b) => SortUtil.ascSort(b.value, a.value))[0];
		return [
			...partBest?.value > parts.map(it => it.value).sum() ? [partBest] : parts,
			...partsFormula.filter(it => it.isDisabled),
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

	_getAbilityHighest (...abs) {
		return abs.reduce((a, b) => this._abilities[b].mod > this._abilities[a].mod ? b : a);
	}

	/**
	 * Conditions which the rules put on a damage bonus, but which the Foundry data does not contain.
	 * `ent` is null for Unarmed Strikes.
	 */
	static _EFFECT_NAME_TO_FN_IS_DAMAGE = {
		"rage": ({ability}) => ability === "str",
		// ponytail: ignores other wielded weapons, and also adds to two-handed Versatile damage; can be unticked
		"dueling": ({ent, propertyAbvs}) => !!ent && !propertyAbvs.includes(Parser.ITM_PROP_ABV__TWO_HANDED),
		"bracers of archery": ({ent}) => !!ent && ["longbow", "shortbow"].includes(this._getBaseItemName(ent)),
	};

	/** @return Flat bonuses as `parts`, and extra dice, which cannot be summed, as `dice`. */
	_getDamageBonusMeta ({ability, isRanged = false, ent = null, propertyAbvs = []}) {
		const metas = this._getEffectChanges(isRanged ? "system.bonuses.rwak.damage" : "system.bonuses.mwak.damage")
			.filter(({mode}) => mode === "ADD")
			// Item bonuses are for attacks made with items
			.filter(({source}) => ent || source.ref?.page !== UrlUtil.PG_ITEMS)
			.filter(({source}) => this.constructor._EFFECT_NAME_TO_FN_IS_DAMAGE[source.name.toLowerCase()]?.({ability, ent, propertyAbvs}) ?? true)
			.map(({mode, valueRaw, value, ...part}) => {
				const [, formula, type = null] = /^([^[]*)(?:\[([^\]]*)\])?$/.exec(valueRaw) || [];
				const dice = formula ? CharacterSheetFoundry.getDice({formula, vars: this._varsEffects}) : null;
				return {part: {...part, value: value ?? 0, ...dice ? {text: dice} : {}}, dice, type};
			})
			.filter(({part, dice}) => part.value || dice);

		return {
			parts: metas.map(it => it.part),
			dice: metas.filter(({part, dice}) => dice && !part.isDisabled).map(({dice, type}) => ({dice, type})),
		};
	}

	_getUnarmedStrike () {
		const {isFinesse, dice, partsAttack, partsDamage} = this._getWeaponEffectMeta({category: "simpleM", properties: []});
		const ability = isFinesse ? this._getAbilityHighest("str", "dex") : "str";
		const damageBonusMeta = this._getDamageBonusMeta({ability});

		return {
			id: KEY__UNARMED_STRIKE,
			name: "Unarmed Strike",
			profLevel: PROF_LEVEL__PROFICIENT,
			attack: this._getValue({
				parts: [this._getPartAbility(ability), this._getPartProficiency(PROF_LEVEL__PROFICIENT), ...partsAttack],
				group: "weaponAttack",
				key: KEY__UNARMED_STRIKE,
				isGrouped: true,
			}),
			damage: this._getValue({
				parts: [this._getPartAbility(ability), dice ? null : {label: "Unarmed Strike", value: 1}, ...partsDamage, ...damageBonusMeta.parts],
				group: "weaponDamage",
				key: KEY__UNARMED_STRIKE,
				isGrouped: true,
			}),
			damageDice: dice,
			damageDiceVersatile: null,
			damageDiceBonus: damageBonusMeta.dice,
			damageType: "B",
			range: "5 ft.",
			mastery: null,
			isMasteryActive: false,
		};
	}

	_getWeapons () {
		const masteryNames = this._grants.masteries.map(it => it.split("|")[0].toLowerCase());

		return this._itemsEquipped
			.filter(({ent}) => ent.weaponCategory && ent.dmg1)
			.map(({id, entity, ent}) => {
				const propertyAbvs = this.constructor._getItemPropertyAbvs(ent);
				const isRanged = this.constructor._getItemTypeAbv(ent) === Parser.ITM_TYP_ABV__RANGED_WEAPON;
				const weaponEffectMeta = this._getWeaponEffectMeta({
					category: `${ent.weaponCategory}${isRanged ? "R" : "M"}`,
					properties: propertyAbvs.map(it => this.constructor._PROPERTY_TO_FOUNDRY[it]),
				});
				const isFinesse = weaponEffectMeta.isFinesse || propertyAbvs.includes(Parser.ITM_PROP_ABV__FINESSE);

				const ability = isFinesse
					? this._getAbilityHighest("str", "dex")
					: isRanged ? "dex" : "str";
				const damageBonusMeta = this._getDamageBonusMeta({ability, isRanged, ent, propertyAbvs});
				const {_getDiceAverage: getAverage} = this.constructor;
				const isDiceReplaced = !!weaponEffectMeta.dice && getAverage(weaponEffectMeta.dice) >= getAverage(ent.dmg1);
				const isVersatileBetter = ent.dmg2 && (!isDiceReplaced || getAverage(ent.dmg2) > getAverage(weaponEffectMeta.dice));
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
						parts: [this._getPartAbility(ability), this._getPartProficiency(profMeta.profLevel, profMeta), ...getPartsBonus(["bonusWeapon", "bonusWeaponAttack"]), ...this._getPartsEffect(isRanged ? "system.bonuses.rwak.attack" : "system.bonuses.mwak.attack"), ...weaponEffectMeta.partsAttack],
						group: "weaponAttack",
						key: id,
						isGrouped: true,
					}),
					damage: this._getValue({
						parts: [this._getPartAbility(ability), ...getPartsBonus(["bonusWeapon", "bonusWeaponDamage"]), ...weaponEffectMeta.partsDamage.filter(it => isDiceReplaced || it.isDisabled), ...damageBonusMeta.parts],
						group: "weaponDamage",
						key: id,
						isGrouped: true,
					}),
					damageDice: isDiceReplaced ? weaponEffectMeta.dice : ent.dmg1,
					damageDiceVersatile: isVersatileBetter ? ent.dmg2 : null,
					damageDiceBonus: damageBonusMeta.dice,
					damageType: ent.dmgType ?? null,
					range: ent.range ? `${ent.range} ft.` : propertyAbvs.includes(Parser.ITM_PROP_ABV__REACH) ? "10 ft." : "5 ft.",
					mastery: ent.mastery?.length ? (ent.mastery[0].uid || ent.mastery[0]).split("|")[0] : null,
					isMasteryActive: masteryNames.includes(this.constructor._getBaseItemName(ent)),
				};
			});
	}

	/* -------------------------------------------- */

	_getPartsEffectSpellAttack () {
		return this._getPartsEffect("system.bonuses.msak.attack", "system.bonuses.rsak.attack")
			.filter((part, i, arr) => arr.findIndex(it => it.effectId === part.effectId) === i);
	}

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
						dc: this._getValue({parts: [{label: "Base", value: 8}, ...getParts("bonusSpellSaveDc"), ...this._getPartsEffect("system.bonuses.spell.dc")], group: "spellDc", key: sourceKey, isGrouped: true}),
						attack: this._getValue({parts: [...getParts("bonusSpellAttack"), ...this._getPartsEffectSpellAttack()], group: "spellAttack", key: sourceKey, isGrouped: true}),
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
		const row = this._resolved.tableSlots?.rows[Math.min(MAX_LEVEL, level) - 1];
		return row ? row.slice(1).map(it => Number(it) || 0) : casters[0].slots;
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

	static isEffectUsed ({changes}) {
		return changes.some(({key}) => _CharacterSheetCalculatorRun._RES_KEYS_EFFECT.some(re => re.test(key)));
	}
}
