import {
	ORIGIN__BACKGROUND,
	ORIGIN__CLASS,
	ORIGIN__SPECIES,
	ORIGIN_PREFIX__FEAT,
	PROF_LEVEL__EXPERTISE,
	PROF_LEVEL__PROFICIENT,
} from "./charactersheet-consts.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

class _CharacterSheetGrantsResolver {
	static _SKILLS = Object.keys(Parser.SKILL_TO_ATB_ABV);
	static _LANGUAGES_STANDARD = [...Parser.LANGUAGES_STANDARD, "Draconic"]
		.map(it => it.toLowerCase())
		.filter(it => it !== "common")
		.sort(SortUtil.ascSortLower);
	static _LANGUAGES_EXOTIC = Parser.LANGUAGES_EXOTIC.map(it => it.toLowerCase());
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

	static _DEFENSE_PROPS = ["resist", "immune", "vulnerable", "conditionImmune"];

	constructor ({state, resolved, fnGetFeat, fnGetToolNames}) {
		this._state = state;
		this._resolved = resolved;
		this._fnGetFeat = fnGetFeat;
		this._fnGetToolNames = fnGetToolNames;

		this._level = state.levels.length;

		this._proficiencies = [];
		this._feats = [];
		this._optionalfeatures = [];
		this._spells = [];
		this._masteries = [];
		this._featureOptions = [];
		this._defenses = this.constructor._DEFENSE_PROPS.mergeMap(prop => ({[prop]: []}));
		this._size = null;
		this._choices = [];
	}

	getGrants () {
		this._doApplyClass();
		this._doApplyBackground();
		this._doApplySpecies();
		this._doApplyManualFeats();

		this._feats.forEach(meta => this._doApplyFeat(meta));

		return {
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

	_getKeyBase ({origin, page, ent}) {
		return `${origin}:${UrlUtil.URL_TO_HASH_BUILDER[page](ent)}`;
	}

	_addChoice ({key, type, label, origin, count = 1, from = null, ...rest}) {
		const feat = this._feats.find(it => it.key === origin);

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
			ownerName: feat ? feat.ent?.name ?? null : null,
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

	_getGroupValues ({type, group}) {
		if (group === "anyProficientSkill") {
			return this._proficiencies
				.filter(it => it.type === "skill")
				.map(it => it.value)
				.unique();
		}

		const isAny = group === "any";
		const out = [
			...(group === "anySkill" || (isAny && type === "skill")) ? this.constructor._SKILLS : [],
			...(group === "anyTool" || (isAny && type === "tool")) ? this._fnGetToolNames("any") || [] : [],
			...["anyArtisansTool", "anyMusicalInstrument", "anyGamingSet"].includes(group) ? this._fnGetToolNames(group) || [] : [],
			...group === "anyStandard" ? this.constructor._LANGUAGES_STANDARD : [],
			...["anyExotic", "anyRare"].includes(group) ? this.constructor._LANGUAGES_EXOTIC : [],
			...(group === "anyLanguage" || (isAny && type === "language")) ? this.constructor._LANGUAGES_ALL : [],
			...(isAny && type === "save") ? Parser.ABIL_ABVS : [],
		];
		return out.length ? out : null;
	}

	_addProficiency ({type, value, origin}) {
		if (type === "expertise") {
			this._proficiencies.push({type: "skill", value, level: PROF_LEVEL__EXPERTISE, origin});
			return;
		}

		const typeValue = ["skillTool", "skillToolLanguage"].includes(type)
			? this.constructor._SKILLS.includes(value)
				? "skill"
				: this.constructor._LANGUAGES_ALL.includes(value) ? "language" : "tool"
			: type;
		this._proficiencies.push({type: typeValue, value, level: PROF_LEVEL__PROFICIENT, origin});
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

	_doApplyProficiencies ({type, sets, origin, keyBase}) {
		const label = this.constructor._TYPE_TO_LABEL[type];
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
			.flatMap(it => it === "other" ? this.constructor._LANGUAGES_ALL : it.startsWith("any") ? this._getGroupValues({type, group: it}) || [] : [it.toLowerCase()])
			.unique();
		this._addChoice({key, type, label, origin, count, from})
			.forEach(value => this._addProficiency({type, value, origin}));
	}

	_doApplyEntityProficiencies ({ent, origin, keyBase}) {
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
			.forEach(([type, sets]) => this._doApplyProficiencies({type, sets, origin, keyBase}));
	}

	/* -------------------------------------------- */

	_doApplyDefenses ({ent, origin, keyBase}) {
		this.constructor._DEFENSE_PROPS
			.forEach(prop => {
				(ent[prop] || [])
					.forEach((it, ix) => {
						if (typeof it === "string") return this._defenses[prop].push(it);
						if (!it.choose?.from) return;
						this._addChoice({
							key: `${keyBase}:${prop}:${ix}`,
							type: prop,
							label: {resist: "Resistance", immune: "Immunity", vulnerable: "Vulnerability", conditionImmune: "Condition Immunity"}[prop],
							origin,
							count: it.choose.count ?? 1,
							from: it.choose.from,
						})
							.forEach(value => this._defenses[prop].push(value));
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

	_doApplyProgressionFeats ({progressions, origin, keyBase}) {
		(progressions || [])
			.forEach((progression, ix) => {
				const count = this.constructor._getProgressionCount({progression: progression.progression, level: this._level});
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

	_doApplyProgressionOptionalfeatures ({progressions, origin, keyBase}) {
		(progressions || [])
			.forEach((progression, ix) => {
				const count = this.constructor._getProgressionCount({progression: progression.progression, level: this._level});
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

	_addFeat ({uid, ent = null, origin, idManual = null}) {
		this._feats.push({
			key: `${ORIGIN_PREFIX__FEAT}${[origin, idManual].filter(Boolean).join("-")}:${uid}`,
			uid,
			ent: ent || this._fnGetFeat(uid) || null,
			origin,
			idManual,
		});
	}

	_addChoiceFeats ({key, label, origin, count, categories = null}) {
		this._addChoice({key, type: "feat", label, origin, count, ...categories ? {categories} : {}})
			.forEach(uid => this._addFeat({uid, origin}));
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
				this._addFeat({uid: CharacterSheetUtil.getNormalizedUid(k), origin});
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

		this._doApplyEntityProficiencies({ent, origin: key, keyBase: key});
		this._doApplyDefenses({ent, origin: key, keyBase: key});
		this._doApplySpells({ent, origin: key, keyBase: key});
		this._doApplyProgressionOptionalfeatures({progressions: ent.optionalfeatureProgression, origin: key, keyBase: key});
	}

	/* -------------------------------------------- */

	_doApplySpells ({ent, origin, keyBase, abilityDefault = null}) {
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
				.filter(([lvl]) => lvl === "_" || Number(lvl) <= this._level)
				.flatMap(([lvl, meta]) => this._getSpellMetas({meta, key: `${keySet}:${prop}:${lvl}`})));
		if (!spellMetas.length) return;

		const ability = this._getSpellAbility({set, keySet, origin, abilityDefault});

		spellMetas
			.forEach(({key, spell, freeCasts}) => {
				const add = ({uid, isCantrip}) => this._spells.push({uid, origin, sourceKey: origin, ability, isCantrip, freeCasts: isCantrip ? null : freeCasts});

				if (typeof spell === "string") {
					const [uid, flag] = spell.split("#");
					return add({uid: CharacterSheetUtil.getNormalizedUid(uid), isCantrip: flag === "c"});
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
						: {from: (spell.choose.from || []).map(uid => CharacterSheetUtil.getNormalizedUid(uid.split("#")[0]))},
				})
					.forEach(uid => add({uid, isCantrip}));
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

		const count = uses === "pb" ? CharacterSheetUtil.getProficiencyBonus(this._level) : parseInt(uses);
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

	_doApplyClass () {
		const {cls} = this._resolved;
		if (!cls || !this._level) return;

		const origin = ORIGIN__CLASS;
		const keyBase = this._getKeyBase({origin, page: UrlUtil.PG_CLASSES, ent: cls});
		const prof = cls.startingProficiencies || {};

		(cls.proficiency || []).forEach(value => this._addProficiency({type: "save", value, origin}));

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

		this._doApplyClass_features({cls, origin, keyBase});
		this._doApplyProgressionFeats({progressions: cls.featProgression, origin, keyBase});
		this._doApplyProgressionOptionalfeatures({progressions: cls.optionalfeatureProgression, origin, keyBase});

		const cntMasteries = cls.itemMasteriesProgression
			? this.constructor._getProgressionCount({progression: cls.itemMasteriesProgression, level: this._level})
			: 0;
		if (cntMasteries) {
			this._masteries.push(...this._addChoice({key: `${keyBase}:mastery`, type: "mastery", label: "Weapon Mastery", origin, count: cntMasteries}));
		}

		this._doApplySpells({ent: cls, origin, keyBase, abilityDefault: cls.spellcastingAbility});
	}

	_doApplyClass_features ({cls, origin, keyBase}) {
		(cls.classFeatures || [])
			.slice(0, this._level)
			.forEach((features, ixLevel) => {
				features
					.forEach(feature => {
						let ixOptions = 0;
						MiscUtil.getWalker({isNoModification: true})
							.walk(feature, {
								object: obj => {
									if (obj.type !== "options") return;

									const entries = (obj.entries || []).filter(it => it?.name);
									if (!entries.length || CharacterSheetUtil.isOptionalfeatureOptions({cls, options: obj})) return;

									this._addChoice({
										key: `${keyBase}:option:${ixLevel + 1}:${feature.name}:${ixOptions++}`.toLowerCase(),
										type: "option",
										label: feature.name,
										origin,
										count: obj.count ?? 1,
										from: entries.map(it => it.name),
									})
										.forEach(name => this._featureOptions.push({name, featureName: feature.name, entry: entries.find(it => it.name === name), origin}));
								},
							});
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
	static getGrants ({state, resolved, fnGetFeat, fnGetToolNames}) {
		return new _CharacterSheetGrantsResolver({state, resolved, fnGetFeat, fnGetToolNames}).getGrants();
	}
}
