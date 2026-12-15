import {
	DEFENSE_PROPS,
	FOUNDRY_ITEM_KEY_TO_PROPS,
	MAX_ABILITY_SCORE,
	ORIGIN__BACKGROUND,
	ORIGIN__ITEM,
	ORIGIN__SPECIES,
	ORIGIN_PREFIX__FEAT,
	ORIGIN_PREFIX__SUBCLASS,
	PAGE__CLASS_FEATURE,
	PAGE__SUBCLASS_FEATURE,
	PROF_LEVEL__EXPERTISE,
	PROF_LEVEL__NONE,
	PROF_LEVEL__PROFICIENT,
} from "./charactersheet-consts.js";
import {CharacterSheetClassResources} from "./charactersheet-classresources.js";
import {CharacterSheetFoundry} from "./charactersheet-foundry.js";
import {CharacterSheetLevels} from "./charactersheet-levels.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

class _CharacterSheetGrantsResolver {
	static _SKILLS = Object.keys(Parser.SKILL_TO_ATB_ABV);
	static _TYPE_TO_ANY = {
		"skill": "anySkill",
		"tool": "anyTool",
		"language": "anyLanguage",
		"save": "anySavingThrow",
	};

	static _LANGUAGE_GROUP_TO_ANY = {
		"anyStandard": "anyStandardLanguage",
		"anyExotic": "anyExoticLanguage",
		"anyRare": "anyRareLanguage",
	};

	static _LANGUAGES_ALL = Parser.LANGUAGES_ALL.map(it => it.toLowerCase()).filter(it => it !== "common");

	static _ABILITIES_SPELLCASTING = ["int", "wis", "cha"];

	static _TYPE_TO_LABEL = {
		"skill": "Skills",
		"tool": "Tools",
		"language": "Languages",
		"weapon": "Weapons",
		"armor": "Armor",
		"save": "Saving Throws",
		"skillTool": "Skills or Tools",
		"skillToolLanguage": "Skills, Tools, or Languages",
		"expertise": "Expertise",
	};

	static _KEY_TO_DISPLAY = {
		"any": "Any",
		"anySkill": "Any Skill",
		"anyTool": "Any Tool",
		"anyArtisansTool": "Any Artisan's Tools",
		"anyMusicalInstrument": "Any Musical Instrument",
		"anyGamingSet": "Any Gaming Set",
		"anyLanguage": "Any Language",
		"anyStandard": "Any Standard Language",
		"anyExotic": "Any Exotic Language",
		"anyRare": "Any Rare Language",
	};

	static _UID_FEAT_ABILITY_SCORE_IMPROVEMENT = "ability score improvement|xphb";

	constructor ({state, resolved, fnGetFeat, fnGetSubclasses, fnGetFoundryData}) {
		this._state = state;
		this._resolved = resolved;
		this._fnGetFeat = fnGetFeat;
		this._fnGetSubclasses = fnGetSubclasses;
		this._fnGetFoundryData = fnGetFoundryData;

		this._level = state.levels.length;
		this._classes = CharacterSheetLevels.getClassMetas(state)
			.map(meta => ({
				...meta,
				ent: resolved.classes[meta.hash] || null,
				subclass: null,
				subclassName: null,
				originSubclass: `${ORIGIN_PREFIX__SUBCLASS}${meta.hash}`,
				namesConsumed: [],
			}));

		this._proficiencies = [];
		this._feats = [];
		this._optionalfeatures = [];
		this._spells = [];
		this._masteries = [];
		this._featureOptions = [];
		this._defenses = [];
		this._size = null;
		this._abilityIncreases = [];
		this._idToEffect = {};
		this._idToResource = {};
		this._idToEffectSwitchable = {};
		this._idToActivity = {};
		this._varsEffects = {};
		this._fnsExpertise = [];
		this._featureName = null;
		this._featureRef = null;
		this._choices = [];
	}

	getGrants () {
		this._classes.forEach(meta => this._doApplyClass(meta));
		this._doApplyBackground();
		this._doApplySpecies();
		this._doApplyManualFeats();

		this._feats.forEach(meta => this._doApplyFeat(meta));
		this._fnsExpertise.forEach(fn => fn());

		const {species} = this._resolved;
		if (species) this._doApplyEffects(CharacterSheetUtil.getEntityKey({prop: "race", ent: species}));
		this._optionalfeatures.forEach(({uid}) => this._doApplyEffects(`optionalfeature:${DataUtil.proxy.getNormalizedUid("optionalfeature", uid, "optfeature")}`));
		this._doApplyItemEffects();
		this._doApplyEffectsActive();

		return {
			classes: this._classes,
			abilityIncreases: this._abilityIncreases,
			effects: Object.values(this._idToEffect),
			varsEffects: this._varsEffects,
			resources: Object.values(this._idToResource),
			effectsSwitchable: Object.values(this._idToEffectSwitchable),
			activities: Object.values(this._idToActivity),
			itemIdToAbilityMax: this._getItemIdToAbilityMax(),
			originToName: this._getOriginToName(),
			originToRef: this._getOriginToRef(),
			proficiencies: this._proficiencies,
			feats: this._feats,
			optionalfeatures: this._optionalfeatures,
			spells: this._spells,
			masteries: this._masteries,
			featureOptions: this._featureOptions,
			defenses: this._defenses,
			size: this._size,
			choices: this._choices,
		};
	}

	/* -------------------------------------------- */

	_doApplyEffects (key, {classMeta = null, isResourceSkipped = false} = {}) {
		const data = this._fnGetFoundryData(key);
		(data?.effects || []).forEach(effect => this._idToEffect[effect.id] = effect);
		this._doApplySwitchablesAndActivities({data, classMeta});
		if (isResourceSkipped) return;
		(data?.resources || []).forEach(resource => this._idToResource[resource.id] = {
			...resource,
			classHash: classMeta?.hash ?? null,
			className: classMeta?.ent?.name ?? null,
			level: classMeta?.level ?? this._level,
		});
	}

	_doApplyScales ({key, level}) {
		Object.assign(this._varsEffects, CharacterSheetFoundry.getScaleVars({scales: this._fnGetFoundryData(key)?.scales || [], level}));
	}

	_doApplySwitchablesAndActivities ({data, classMeta = null, source = null}) {
		(data?.effectsSwitchable || []).forEach(effect => this._idToEffectSwitchable[effect.id] = source ? {...effect, source} : effect);
		(data?.activities || []).forEach(activity => this._idToActivity[activity.id] = {
			...activity,
			...source ? {source} : {},
			classHash: classMeta?.hash ?? null,
			className: classMeta?.ent?.name ?? null,
			level: classMeta?.level ?? this._level,
		});
	}

	_doApplyEffectsActive () {
		Object.entries(this._state.effectsActive || {})
			.forEach(([id, {key}]) => {
				const effect = this._idToEffectSwitchable[id]
					|| (key?.startsWith("spell:") ? (this._fnGetFoundryData(key)?.effectsSwitchable || []).find(it => it.id === id) : null);
				if (!effect) return;
				this._idToEffect[id] = {id, source: {...effect.source, name: this.constructor.getEffectSwitchableName(effect)}, changes: effect.changes};
			});
	}

	static getEffectSwitchableName ({name, source}) {
		return name && name.toLowerCase() !== source.name.toLowerCase() ? `${source.name}: ${name}` : source.name;
	}

	_getFoundryDataItem (ent) {
		return this._fnGetFoundryData(CharacterSheetUtil.getEntityKey({prop: "item", ent}))
			|| (ent.genericVariant ? this._fnGetFoundryData(CharacterSheetUtil.getEntityKey({prop: "magicvariant", ent: ent.genericVariant})) : null);
	}

	_doApplyItemEffects () {
		this._state.inventory
			.filter(({id, entity}) => entity.isEquipped && this._resolved.items[id] && (!this._resolved.items[id].reqAttune || entity.isAttuned))
			.forEach(({id, entity}) => {
				const ent = this._resolved.items[id];
				this._doApplySwitchablesAndActivities({data: this._getFoundryDataItem(ent), source: entity.ref ? {name: ent.name, ref: entity.ref} : null});
				(this._getFoundryDataItem(ent)?.effects || [])
					.map(effect => ({
						...effect,
						source: {name: ent.name, ref: entity.ref || effect.source.ref},
						changes: effect.changes.filter(({key}) => !FOUNDRY_ITEM_KEY_TO_PROPS.some(({re, props}) => re.test(key) && props.some(prop => ent[prop] != null))),
					}))
					.filter(({changes}) => changes.length)
					.forEach(effect => {
						this._idToEffect[effect.id] = effect;
						if (this._state.effectsDisabled[effect.id]) return;
						effect.changes
							.filter(({key, mode}) => key === "system.traits.languages.value" && mode === "ADD")
							.forEach(({value}) => this._proficiencies.push({type: "language", value: value.toLowerCase(), level: PROF_LEVEL__PROFICIENT, origin: ORIGIN__ITEM, feature: ent.name, featureRef: effect.source.ref}));
					});
			});
	}

	_getItemIdToAbilityMax () {
		return this._state.inventory
			.map(({id}) => [id, this._resolved.items[id]])
			.filter(([, ent]) => ent)
			.mergeMap(([id, ent]) => ({[id]: this._getFoundryDataItem(ent)?.abilityMax || {}}));
	}

	_getOriginToRef () {
		const {background, species} = this._resolved;
		return {
			...this._classes.filter(({ent}) => ent).mergeMap(({origin, ent}) => ({[origin]: CharacterSheetUtil.getRef({page: UrlUtil.PG_CLASSES, ent})})),
			...background ? {[ORIGIN__BACKGROUND]: CharacterSheetUtil.getRef({page: UrlUtil.PG_BACKGROUNDS, ent: background})} : {},
			...species ? {[ORIGIN__SPECIES]: CharacterSheetUtil.getRef({page: UrlUtil.PG_RACES, ent: species})} : {},
			...this._feats.filter(({ent}) => ent).mergeMap(({key, ent}) => ({[key]: CharacterSheetUtil.getRef({page: UrlUtil.PG_FEATS, ent})})),
		};
	}

	_getOriginToName () {
		const {background, species} = this._resolved;
		const originToName = {
			...this._classes.mergeMap(({origin, ent}) => ({[origin]: ent?.name})),
			[ORIGIN__BACKGROUND]: background?.name,
			[ORIGIN__SPECIES]: species?.name,
		};
		return {
			...originToName,
			...this._feats
				.filter(({ent}) => ent)
				.mergeMap(({key, ent, origin}) => ({[key]: originToName[origin] ? `${ent.name} (${originToName[origin]})` : ent.name})),
		};
	}

	_getKeyBase ({origin, page, ent}) {
		return `${origin}:${UrlUtil.URL_TO_HASH_BUILDER[page](ent)}`;
	}

	_addChoice ({key, type, label, origin, count = 1, from = null, ...rest}) {
		const feat = this._feats.find(it => it.key === origin);
		const clsSecondary = this._classes.find(it => it.origin === (feat ? feat.origin : origin) && !it.isPrimary);

		const selected = (this._state.choices[key] || [])
			.unique()
			.filter(it => from == null || from.includes(it))
			.slice(0, count);

		this._choices.push({
			key,
			type,
			label,
			origin,
			owner: feat ? feat.origin : origin,
			ownerName: feat?.ent?.name ?? clsSecondary?.ent?.name ?? null,
			count,
			from,
			...rest,
			selected,
			isComplete: selected.length >= (from == null ? count : Math.min(count, from.length)),
		});

		return selected;
	}

	_getSelectedSet ({sets, keyBase, prop, origin, label, fnDisplay}) {
		if (!sets?.length) return null;
		if (sets.length === 1) return {set: sets[0], ixSet: 0};

		const [ixSet] = this._addChoice({
			key: `${keyBase}:${prop}:set`,
			type: "set",
			label,
			origin,
			from: sets.map((_, ix) => `${ix}`),
			displays: sets.mergeMap((set, ix) => ({[ix]: fnDisplay(set, ix)})),
		});
		if (ixSet == null) return null;
		return {set: sets[Number(ixSet)], ixSet: Number(ixSet)};
	}

	/* -------------------------------------------- */

	_isExpertiseAvailable (skill) {
		return Math.max(
			PROF_LEVEL__NONE,
			...this._proficiencies.filter(it => it.type === "skill" && it.value === skill).map(it => it.level),
		) === PROF_LEVEL__PROFICIENT;
	}

	_getGroupValues ({type, group}) {
		if (group === "anyProficientSkill") {
			return this.constructor._SKILLS
				.filter(skill => this._isExpertiseAvailable(skill))
				.sort(SortUtil.ascSortLower);
		}

		const keyAny = group === "any" ? this.constructor._TYPE_TO_ANY[type] : this.constructor._LANGUAGE_GROUP_TO_ANY[group] || group;
		if (!keyAny || ["anyWeapon", "anyArmor"].includes(keyAny)) return null;

		return Renderer.generic.getMappedAnyProficiency({keyAny, countRaw: 1})?.from
			.map(it => it.name)
			.filter(it => !["common", "other"].includes(it)) ?? null;
	}

	_getPtFeature () { return this._featureName ? {feature: this._featureName, featureRef: this._featureRef} : {}; }

	_addProficiency ({type, value, origin}) {
		if (type === "expertise") {
			this._proficiencies.push({type: "skill", value, level: PROF_LEVEL__EXPERTISE, origin, ...this._getPtFeature()});
			return;
		}

		const typeValue = ["skillTool", "skillToolLanguage"].includes(type)
			? this.constructor._SKILLS.includes(value)
				? "skill"
				: this.constructor._LANGUAGES_ALL.includes(value) ? "language" : "tool"
			: type;
		this._proficiencies.push({type: typeValue, value, level: PROF_LEVEL__PROFICIENT, origin, ...this._getPtFeature()});
	}

	_getBlockDisplay (block) {
		return Object.entries(block)
			.map(([k, v]) => {
				if (k === "choose") return "Choose";
				const display = this.constructor._KEY_TO_DISPLAY[k] || k.toTitleCase();
				return typeof v === "number" && v > 1 ? `${display} (x${v})` : display;
			})
			.join(", ");
	}

	_doApplyProficiencies ({type, sets, origin, keyBase, labelPrefix = null}) {
		const label = [labelPrefix, type === "expertise" && labelPrefix ? null : this.constructor._TYPE_TO_LABEL[type]].filter(Boolean).join(": ");
		const setMeta = this._getSelectedSet({
			sets,
			keyBase,
			prop: type,
			origin,
			label,
			fnDisplay: set => this._getBlockDisplay(set),
		});
		if (!setMeta) return;

		const {set, ixSet} = setMeta;
		const keySet = `${keyBase}:${type}:${ixSet}`;

		Object.entries(set)
			.forEach(([k, v]) => {
				if (!v) return;

				if (k === "choose") {
					[v].flat().forEach((choose, ix) => this._doApplyProficiencies_choose({type, label, choose, origin, key: `${keySet}:choose:${ix}`}));
					return;
				}

				if (k === "all" && v.fromFilter) {
					this._addProficiency({type, value: `filter:${v.fromFilter}`, origin});
					return;
				}

				if (type === "language" && k === "other") {
					this._doApplyProficiencies_group({type, label, group: "anyLanguage", count: 1, origin, key: `${keySet}:${k}`});
					return;
				}

				if (k.startsWith("any")) {
					this._doApplyProficiencies_group({type, label, group: k, count: Number(v), origin, key: `${keySet}:${k}`});
					return;
				}

				this._addProficiency({type, value: k.toLowerCase(), origin});
			});
	}

	_doApplyProficiencies_group ({type, label, group, count, origin, key}) {
		const from = this._getGroupValues({type, group});
		this._addChoice({key, type, label, origin, count, from, isFreeText: from == null})
			.forEach(value => this._addProficiency({type, value, origin}));
	}

	_doApplyProficiencies_choose ({type, label, choose, origin, key}) {
		const count = choose.count ?? choose.amount ?? 1;

		if (choose.fromFilter) {
			this._addChoice({key, type, label, origin, count, filterExpression: choose.fromFilter})
				.forEach(value => this._addProficiency({type, value, origin}));
			return;
		}

		const from = (choose.from || [])
			.filter(it => type !== "expertise" || this._isExpertiseAvailable(it))
			.flatMap(it => it === "other" ? this.constructor._LANGUAGES_ALL : it.startsWith("any") ? this._getGroupValues({type, group: it}) || [] : [it.toLowerCase()])
			.unique();
		this._addChoice({key, type, label, origin, count, from})
			.forEach(value => this._addProficiency({type, value, origin}));
	}

	_doApplyEntityProficiencies ({ent, origin, keyBase, labelPrefix = null}) {
		[
			["skill", ent.skillProficiencies],
			["tool", ent.toolProficiencies],
			["language", ent.languageProficiencies],
			["weapon", ent.weaponProficiencies],
			["armor", ent.armorProficiencies],
			["save", ent.savingThrowProficiencies],
			[
				ent.skillToolLanguageProficiencies && JSON.stringify(ent.skillToolLanguageProficiencies).includes("anyLanguage") ? "skillToolLanguage" : "skillTool",
				ent.skillToolLanguageProficiencies,
			],
			["expertise", ent.expertise],
		]
			.forEach(([type, sets]) => this._doApplyProficiencies({type, sets, origin, keyBase, labelPrefix}));
	}

	/* -------------------------------------------- */

	_addDefense ({type, value, origin}) { this._defenses.push({type, value, origin, ...this._getPtFeature()}); }

	_doApplyDefenses ({ent, origin, keyBase, labelPrefix = null}) {
		DEFENSE_PROPS
			.forEach(prop => {
				(ent[prop] || [])
					.forEach((it, ix) => {
						if (typeof it === "string") return this._addDefense({type: prop, value: it, origin});
						if (!it.choose?.from) return;
						this._addChoice({
							key: `${keyBase}:${prop}:${ix}`,
							type: prop,
							label: [labelPrefix, {resist: "Resistance", immune: "Immunity", vulnerable: "Vulnerability", conditionImmune: "Condition Immunity"}[prop]].filter(Boolean).join(": "),
							origin,
							count: it.choose.count ?? 1,
							from: it.choose.from,
						})
							.forEach(value => this._addDefense({type: prop, value, origin}));
					});
			});
	}

	/* -------------------------------------------- */

	static _getProgressionCount ({progression, level}) {
		if (progression instanceof Array) return progression[level - 1] || 0;
		return Math.max(
			0,
			...Object.entries(progression)
				.filter(([k]) => k === "*" || Number(k) <= level)
				.map(([, v]) => v),
		);
	}

	_doApplyProgressionFeats ({progressions, origin, keyBase, level = this._level}) {
		(progressions || [])
			.forEach((progression, ix) => {
				const count = this.constructor._getProgressionCount({progression: progression.progression, level});
				if (!count) return;
				this._addChoiceFeats({
					key: `${keyBase}:featProgression:${ix}`,
					label: progression.name,
					origin,
					count,
					categories: progression.category,
				});
			});
	}

	_doApplyProgressionOptionalfeatures ({progressions, origin, keyBase, level = this._level}) {
		(progressions || [])
			.forEach((progression, ix) => {
				const count = this.constructor._getProgressionCount({progression: progression.progression, level});
				if (!count) return;
				this._addChoice({
					key: `${keyBase}:optionalfeatureProgression:${ix}`,
					type: "optionalfeature",
					label: progression.name,
					origin,
					count,
					featureTypes: progression.featureType,
				})
					.forEach(uid => this._optionalfeatures.push({uid, origin}));
			});
	}

	/* -------------------------------------------- */

	_addFeat ({uid, ent = null, origin, idManual = null, idInstance = null}) {
		const cls = this._classes.find(it => it.origin === origin);
		const originKey = cls ? `class:${cls.hash}` : origin;

		this._feats.push({
			key: `${ORIGIN_PREFIX__FEAT}${[originKey, idManual, idInstance].filter(Boolean).join("-")}:${uid}`,
			uid,
			ent: ent || this._fnGetFeat(uid) || null,
			origin,
			idManual,
		});
	}

	_addChoiceFeats ({key, label, origin, count, categories = null, suggestions = null, idInstance = null}) {
		this._addChoice({key, type: "feat", label, origin, count, ...categories ? {categories} : {}, ...suggestions ? {suggestions} : {}})
			.forEach(uid => this._addFeat({uid, origin, idInstance}));
	}

	_doApplyEntityFeats ({ent, origin, keyBase}) {
		const setMeta = this._getSelectedSet({
			sets: ent.feats,
			keyBase,
			prop: "feat",
			origin,
			label: "Feats",
			fnDisplay: set => Object.keys(set)
				.map(k => k === "any" || k === "anyFromCategory" ? "Any" : k.split("|")[0].toTitleCase())
				.join(", "),
		});
		if (!setMeta) return;

		const {set, ixSet} = setMeta;
		Object.entries(set)
			.forEach(([k, v]) => {
				if (!v) return;
				const key = `${keyBase}:feat:${ixSet}:${k}`;
				if (k === "any") return this._addChoiceFeats({key, label: "Feat", origin, count: Number(v)});
				if (k === "anyFromCategory") return this._addChoiceFeats({key, label: "Feat", origin, count: v.count || 1, categories: [v.category].flat()});
				this._addFeat({uid: DataUtil.proxy.getNormalizedUid("feat", k, "feat"), origin});
			});
	}

	_doApplyManualFeats () {
		this._state.feats
			.forEach(({id, entity: {ref}}) => {
				this._addFeat({
					uid: `${ref.name}|${ref.source}`.toLowerCase(),
					ent: this._resolved.feats[id],
					origin: "custom",
					idManual: id,
				});
			});
	}

	_doApplyFeat ({key, ent}) {
		if (!ent) return;

		this._doApplyEffects(CharacterSheetUtil.getEntityKey({prop: "feat", ent}));
		this._doApplyAbilityIncreases({ent, origin: key, keyBase: key});
		const {expertise, ...entOther} = ent;
		this._doApplyEntityProficiencies({ent: entOther, origin: key, keyBase: key});
		if (expertise) this._fnsExpertise.push(() => this._doApplyEntityProficiencies({ent: {expertise}, origin: key, keyBase: key}));
		this._doApplyDefenses({ent, origin: key, keyBase: key});
		this._doApplySpells({ent, origin: key, keyBase: key});
		this._doApplyProgressionOptionalfeatures({progressions: ent.optionalfeatureProgression, origin: key, keyBase: key});
	}

	/* -------------------------------------------- */

	static _getAbilitySetDisplay (set) {
		const {amount = 1, count = 1} = set.choose || {};
		if (set.choose) return `+${amount} to ${count === 1 ? "one ability" : `${Parser.numberToText(count)} abilities`}`;
		return Parser.ABIL_ABVS
			.filter(ab => set[ab])
			.map(ab => `${Parser.attAbvToFull(ab)} ${UiUtil.intToBonus(set[ab])}`)
			.join(", ");
	}

	_doApplyAbilityIncreases ({ent, origin, keyBase}) {
		const setMeta = this._getSelectedSet({
			sets: ent.ability,
			keyBase,
			prop: "abilityScore",
			origin,
			label: "Type of Increase",
			fnDisplay: set => this.constructor._getAbilitySetDisplay(set),
		});
		if (!setMeta) return;

		const {set, ixSet} = setMeta;
		const max = set.max ?? MAX_ABILITY_SCORE;
		const add = ({ability, amount}) => this._abilityIncreases.push({ability, amount, max, label: ent.name});

		Parser.ABIL_ABVS
			.filter(ab => typeof set[ab] === "number")
			.forEach(ab => add({ability: ab, amount: set[ab]}));

		if (!set.choose?.from) return;
		this._addChoice({
			key: `${keyBase}:abilityScore:${ixSet}`,
			type: "abilityScore",
			label: "Ability Score Increase",
			origin,
			count: set.choose.count ?? 1,
			from: set.choose.from,
			displays: Parser.ABIL_ABVS.mergeMap(ab => ({[ab]: Parser.attAbvToFull(ab)})),
		})
			.forEach(ability => add({ability, amount: set.choose.amount ?? 1}));
	}

	/* -------------------------------------------- */

	_doApplySpells ({ent, origin, keyBase, abilityDefault = null, level = this._level, fnGetSourceKey = null}) {
		const setMeta = this._getSelectedSet({
			sets: ent.additionalSpells,
			keyBase,
			prop: "spell",
			origin,
			label: "Spells",
			fnDisplay: (set, ix) => set.name || `Option ${ix + 1}`,
		});
		if (!setMeta) return;

		const {set, ixSet} = setMeta;
		const keySet = `${keyBase}:spell:${ixSet}`;

		const spellMetas = ["known", "innate", "prepared"]
			.flatMap(prop => Object.entries(set[prop] || {})
				.filter(([lvl]) => lvl === "_" || Number(lvl) <= level)
				.flatMap(([lvl, meta]) => this._getSpellMetas({meta, key: `${keySet}:${prop}:${lvl}`}))
				.map(it => ({...it, prop})));
		if (!spellMetas.length) return;

		const ability = this._getSpellAbility({set, keySet, origin, abilityDefault});
		const sourceKey = fnGetSourceKey ? fnGetSourceKey(ability) : origin;

		spellMetas
			.forEach(({key, spell, freeCasts, prop}) => {
				const add = ({uid, isCantrip, isPreparable = false}) => this._spells.push({
					uid,
					origin,
					sourceKey,
					ability,
					isCantrip,
					freeCasts: isCantrip ? null : freeCasts,
					...isPreparable ? {isPreparable} : {},
				});

				if (typeof spell === "string") {
					const [uid, flag] = spell.split("#");
					return add({uid: DataUtil.proxy.getNormalizedUid("spell", uid, "spell"), isCantrip: flag === "c"});
				}

				if (!spell.choose) return;

				const isFilter = typeof spell.choose === "string";
				const filterExpression = isFilter ? spell.choose : null;
				const isCantrip = isFilter && /(?:^|\|)level=0(?:$|\|)/.test(filterExpression);
				this._addChoice({
					key,
					type: "spell",
					label: isCantrip ? "Cantrips" : "Spells",
					origin,
					count: spell.count ?? spell.choose.count ?? 1,
					...isFilter
						? {filterExpression}
						: {from: (spell.choose.from || []).map(uid => DataUtil.proxy.getNormalizedUid("spell", uid.split("#")[0], "spell"))},
				})
					.forEach(uid => add({uid, isCantrip, isPreparable: prop === "known" && isFilter && !isCantrip && !!ent.className}));
			});
	}

	_getSpellMetas ({meta, key}) {
		if (meta instanceof Array) return meta.map((spell, ix) => ({key: `${key}:${ix}`, spell, freeCasts: null}));

		return Object.entries(meta)
			.flatMap(([rechargeType, inner]) => {
				const keyRecharge = `${key}:${rechargeType}`;
				if (inner instanceof Array) return inner.map((spell, ix) => ({key: `${keyRecharge}:${ix}`, spell, freeCasts: null}));

				return Object.entries(inner)
					.flatMap(([uses, spells]) => [spells].flat()
						.map((spell, ix) => ({
							key: `${keyRecharge}:${uses}:${ix}`,
							spell,
							freeCasts: this._getFreeCasts({rechargeType, uses}),
						})));
			});
	}

	_getFreeCasts ({rechargeType, uses}) {
		const recharge = {"daily": "restLong", "rest": "restShort"}[rechargeType];
		if (!recharge) return null;

		const count = uses === "pb" ? Parser.levelToPb(this._level) : parseInt(uses);
		if (isNaN(count)) return null;
		return {count, recharge};
	}

	_getSpellAbility ({set, keySet, origin, abilityDefault}) {
		if (typeof set.ability === "string" && Parser.ABIL_ABVS.includes(set.ability)) return set.ability;
		if (!set.ability && abilityDefault) return abilityDefault;

		const [ability] = this._addChoice({
			key: `${keySet}:ability`,
			type: "ability",
			label: "Spellcasting Ability",
			origin,
			from: set.ability?.choose || this.constructor._ABILITIES_SPELLCASTING,
			displays: Parser.ABIL_ABVS.mergeMap(ab => ({[ab]: Parser.attAbvToFull(ab)})),
		});
		return ability ?? null;
	}

	/* -------------------------------------------- */

	_doApplyClass (meta) {
		const {ent: cls, hash, origin, isPrimary, level} = meta;
		if (!cls) return;

		const keyBase = `class:${hash}`;

		if (isPrimary) (cls.proficiency || []).forEach(value => this._addProficiency({type: "save", value, origin}));

		this._doApplyClass_proficiencies({
			prof: (isPrimary ? cls.startingProficiencies : cls.multiclassing?.proficienciesGained) || {},
			origin,
			keyBase: isPrimary ? keyBase : `${keyBase}:multiclass`,
		});

		this._doApplyClass_subclass({meta, keyBase});
		const {subclass} = meta;
		const keyBaseSubclass = subclass ? `${keyBase}:subclass:${CharacterSheetUtil.getSubclassUid(subclass)}` : null;

		this._doApplyClass_features({ent: cls, featuresByLevel: cls.classFeatures, level, origin, keyBase});
		if (subclass) this._doApplyClass_features({ent: subclass, featuresByLevel: subclass.subclassFeatures, level, origin, keyBase: keyBaseSubclass});

		this._doApplyClass_featureData({meta, keyBase});

		meta.namesConsumed = CharacterSheetClassResources.getConsumedNames([cls, ...this._fnGetSubclasses(cls) || []]);

		this._doApplyProgressionFeats({progressions: cls.featProgression, origin, keyBase, level});
		if (subclass) this._doApplyProgressionFeats({progressions: subclass.featProgression, origin, keyBase: keyBaseSubclass, level});

		this._doApplyClass_abilityScoreImprovements({cls, origin, keyBase, level});

		this._doApplyProgressionOptionalfeatures({progressions: cls.optionalfeatureProgression, origin, keyBase, level});
		if (subclass) this._doApplyProgressionOptionalfeatures({progressions: subclass.optionalfeatureProgression, origin, keyBase: keyBaseSubclass, level});

		const cntMasteries = cls.itemMasteriesProgression
			? this.constructor._getProgressionCount({progression: cls.itemMasteriesProgression, level})
			: 0;
		if (cntMasteries) {
			this._masteries.push(...this._addChoice({key: `${keyBase}:mastery`, type: "mastery", label: "Weapon Mastery", origin, count: cntMasteries}));
		}

		this._doApplySpells({ent: cls, origin, keyBase, abilityDefault: cls.spellcastingAbility, level});
		if (!subclass) return;

		const abilityCaster = cls.spellcastingAbility || subclass.spellcastingAbility || null;
		this._doApplySpells({
			ent: subclass,
			origin,
			keyBase: keyBaseSubclass,
			abilityDefault: abilityCaster,
			level,
			fnGetSourceKey: ability => abilityCaster && ability === abilityCaster ? origin : meta.originSubclass,
		});
	}

	static _getFeaturesNested (obj) {
		if (obj instanceof Array) return obj.flatMap(it => this._getFeaturesNested(it));
		if (obj == null || typeof obj !== "object") return [];
		if (obj.type === "options" && obj.count != null) return [];
		if (obj.isClassFeatureVariant) return [];
		return [
			...CharacterSheetUtil.isFeature(obj) ? [obj] : [],
			...Object.values(obj).flatMap(it => this._getFeaturesNested(it)),
		];
	}

	static _getSetsFeature (sets) {
		const isSingles = sets?.length > 1 && sets.every(set => Object.values(set).length === 1 && Object.values(set)[0] === true);
		return isSingles ? [{choose: {from: sets.flatMap(set => Object.keys(set))}}] : sets;
	}

	_doApplyClass_featureData ({meta, keyBase}) {
		const {ent: cls, subclass, level, origin} = meta;
		this._doApplyScales({key: CharacterSheetUtil.getEntityKey({prop: "class", ent: cls}), level});
		if (subclass) this._doApplyScales({key: CharacterSheetUtil.getSubclassKey(subclass), level});

		this.constructor._getFeaturesNested([
			...cls.classFeatures || [],
			...subclass?.subclassFeatures || [],
			...this._featureOptions.filter(it => [cls, subclass].includes(it.ent)).map(it => it.entry),
		])
			.filter(feature => feature.level <= level)
			.forEach(feature => {
				const key = CharacterSheetUtil.getFeatureKey(feature);
				this._doApplyEffects(key, {classMeta: meta, isResourceSkipped: !!feature.consumes});
				this._doApplyScales({key, level});

				const data = this._fnGetFoundryData(key)?.entryData;
				if (!data) return;

				const {expertise, ...dataOther} = data;
				const opts = {
					origin,
					keyBase: `${keyBase}:effect:${feature.level}:${feature.name}`.toLowerCase(),
					labelPrefix: `${feature.name} (Level ${feature.level})`,
				};

				this._doWithFeature(feature, () => {
					this._doApplyEntityProficiencies({ent: dataOther, ...opts});
					this._doApplyDefenses({ent: dataOther, ...opts});
				});
				this._fnsExpertise.push(() => this._doWithFeature(
					feature,
					() => this._doApplyEntityProficiencies({ent: {expertise: this.constructor._getSetsFeature(expertise)}, ...opts}),
				));
			});
	}

	_doWithFeature (feature, fn) {
		this._featureName = feature.name;
		this._featureRef = CharacterSheetUtil.getRef({page: feature.subclassShortName ? PAGE__SUBCLASS_FEATURE : PAGE__CLASS_FEATURE, ent: feature});
		fn();
		this._featureName = null;
		this._featureRef = null;
	}

	_doApplyClass_proficiencies ({prof, origin, keyBase}) {
		const getSetsFallback = arr => {
			const values = (arr || [])
				.map(it => it.proficiency || it)
				.filter(it => typeof it === "string" && /^[a-z]+$/.test(it));
			return values.length ? [values.mergeMap(it => ({[it]: true}))] : null;
		};

		[
			["armor", prof.armorProficiencies || getSetsFallback(prof.armor)],
			["weapon", prof.weaponProficiencies || getSetsFallback(prof.weapons)],
			["skill", prof.skills],
			["tool", prof.toolProficiencies],
		]
			.forEach(([type, sets]) => this._doApplyProficiencies({type, sets, origin, keyBase}));
	}

	_doApplyClass_subclass ({meta, keyBase}) {
		const {ent: cls, level, origin} = meta;

		const ixLevel = (cls.classFeatures || []).findIndex(features => features.some(it => it.gainSubclassFeature));
		if (!~ixLevel || level <= ixLevel) return;

		const key = `${keyBase}:subclass`;
		const uidToEnt = this._fnGetSubclasses(cls).mergeMap(ent => ({[CharacterSheetUtil.getSubclassUid(ent)]: ent}));
		const uids = Object.keys(uidToEnt);

		const displays = Object.entries(uidToEnt)
			.filter(([uid, {reprintedAs}]) => !this._isSubclassReprinted({uid, reprintedAs, uids}))
			.sort(([, a], [, b]) => SortUtil.ascSort(Number(a.edition !== cls.edition), Number(b.edition !== cls.edition)) || SortUtil.ascSortLower(a.name, b.name))
			.mergeMap(([uid, ent]) => ({[uid]: this._getSubclassDisplay({cls, ent})}));

		(this._state.choices[key] || [])
			.filter(uid => displays[uid] == null)
			.forEach(uid => displays[uid] = uidToEnt[uid]?.name ?? CharacterSheetUtil.getRefDisplayName({ref: {name: uid.split("|")[0].toTitleCase()}, ent: null}));

		const [uid = null] = this._addChoice({
			key,
			type: "subclass",
			label: cls.subclassTitle || "Subclass",
			origin,
			from: Object.keys(displays),
			displays,
		});
		if (uid == null) return;

		meta.subclass = uidToEnt[uid] || null;
		meta.subclassName = meta.subclass?.name ?? displays[uid];
	}

	_getSubclassDisplay ({cls, ent}) {
		const ptSource = `(${Parser.sourceJsonToAbv(ent.source)})`;
		return ent.source === cls.source || ent.name.endsWith(ptSource) ? ent.name : `${ent.name} ${ptSource}`;
	}

	_isSubclassReprinted ({uid, reprintedAs, uids}) {
		return (reprintedAs || [])
			.map(it => (it.uid || it).toLowerCase().split("|"))
			.some(([shortName, , , source]) => source && `${shortName}|${source}` !== uid && uids.includes(`${shortName}|${source}`));
	}

	_doApplyClass_abilityScoreImprovements ({cls, origin, keyBase, level}) {
		(cls.classFeatures || [])
			.slice(0, level)
			.forEach((features, ixLevel) => {
				if (!features.some(it => CharacterSheetUtil.isAbilityScoreImprovement(it))) return;

				const id = `asi${ixLevel + 1}`;
				this._addChoiceFeats({
					key: `${keyBase}:${id}`,
					label: `Ability Score Improvement (Level ${ixLevel + 1})`,
					origin,
					count: 1,
					categories: ["G"],
					suggestions: [this.constructor._UID_FEAT_ABILITY_SCORE_IMPROVEMENT],
					idInstance: id,
				});
			});
	}

	_doApplyClass_features ({ent, featuresByLevel, level, origin, keyBase}) {
		(featuresByLevel || [])
			.flatMap((features, ix) => features.map(feature => ({feature, levelFeature: feature.level ?? ix + 1})))
			.filter(({levelFeature}) => levelFeature <= level)
			.forEach(({feature, levelFeature}) => {
				let ixOptions = 0;
				MiscUtil.getWalker({isNoModification: true})
					.walk(feature, {
						object: obj => {
							if (obj.type !== "options" || obj.count == null) return;

							const entries = (obj.entries || []).filter(it => it?.name);
							if (!entries.length || CharacterSheetUtil.isOptionalfeatureOptions({cls: ent, options: obj})) return;

							this._addChoice({
								key: `${keyBase}:option:${levelFeature}:${feature.name}:${ixOptions++}`.toLowerCase(),
								type: "option",
								label: feature.name || `${ent.name} (Level ${levelFeature})`,
								origin,
								count: obj.count,
								from: entries.map(it => it.name),
							})
								.forEach(name => this._featureOptions.push({name, featureName: feature.name, level: levelFeature, ent, entry: entries.find(it => it.name === name), origin}));
						},
					});
			});
	}

	_doApplyBackground () {
		const {background: ent} = this._resolved;
		if (!ent) return;

		const origin = ORIGIN__BACKGROUND;
		const keyBase = this._getKeyBase({origin, page: UrlUtil.PG_BACKGROUNDS, ent});

		this._doApplyEntityProficiencies({ent, origin, keyBase});
		this._doApplyEntityFeats({ent, origin, keyBase});
		this._doApplySpells({ent, origin, keyBase});
	}

	_doApplySpecies () {
		const {species: ent} = this._resolved;
		if (!ent) return;

		const origin = ORIGIN__SPECIES;
		const keyBase = this._getKeyBase({origin, page: UrlUtil.PG_RACES, ent});

		if (ent.size?.length > 1) {
			[this._size = null] = this._addChoice({
				key: `${keyBase}:size`,
				type: "size",
				label: "Size",
				origin,
				from: ent.size,
				displays: ent.size.mergeMap(it => ({[it]: Parser.sizeAbvToFull(it)})),
			});
		} else this._size = ent.size?.[0] ?? null;

		this._doApplyEntityProficiencies({ent, origin, keyBase});

		if (!ent.languageProficiencies) {
			this._addProficiency({type: "language", value: "common", origin});
			this._doApplyProficiencies_group({type: "language", label: "Languages", group: "anyStandard", count: 2, origin, key: `${keyBase}:language:default`});
		}

		this._doApplyDefenses({ent, origin, keyBase});
		this._doApplyEntityFeats({ent, origin, keyBase});
		this._doApplySpells({ent, origin, keyBase});
	}
}

export class CharacterSheetGrants {
	static getGrants ({state, resolved, fnGetFeat, fnGetSubclasses, fnGetFoundryData}) {
		return new _CharacterSheetGrantsResolver({state, resolved, fnGetFeat, fnGetSubclasses, fnGetFoundryData}).getGrants();
	}

	static getEffectSwitchableName (effect) { return _CharacterSheetGrantsResolver.getEffectSwitchableName(effect); }
}
