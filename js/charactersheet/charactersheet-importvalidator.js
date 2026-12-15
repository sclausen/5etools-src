import {
	AC_FORMULAS,
	DICE_MODES,
	MAX_EXHAUSTION,
	MAX_LEVEL,
	MODIFIER_MODE__BONUS,
	MODIFIER_MODE__SET,
	PROF_LEVEL__EXPERTISE,
	PROF_LEVEL__NONE,
	PROF_LEVEL__PROFICIENT,
	RECHARGES,
} from "./charactersheet-consts.js";
import {CharacterSheetModifierSources} from "./charactersheet-modifiersources.js";

export class CharacterSheetImportValidator {
	static _isString = val => typeof val === "string";
	static _isBoolean = val => typeof val === "boolean";
	static _isNumber = val => Number.isFinite(val);
	static _isCount = val => Number.isFinite(val) && val >= 0;
	static _isPositiveInteger = val => Number.isInteger(val) && val > 0;
	static _isObject = val => val != null && typeof val === "object" && !(val instanceof Array);

	static _getOptional (fn) { return val => val == null || fn(val); }
	static _getEnum (values) { return val => values.includes(val); }
	static _getArray (fn) { return val => val instanceof Array && val.every(it => fn(it)); }
	static _getDict (fn) { return val => this._isObject(val) && Object.values(val).every(it => fn(it)); }
	static _getShape (shape) { return val => this._isObject(val) && Object.entries(shape).every(([prop, fn]) => fn(val[prop])); }
	static _getCollection (shape) { return this._getArray(this._getShape({id: this._isString, entity: this._getShape(shape)})); }

	static _getRef (...pages) {
		return this._getShape({
			page: this._getEnum(pages),
			source: this._isString,
			hash: this._isString,
			name: this._isString,
		});
	}

	static _isState = this._getShape({
		name: this._isString,
		xp: this._getOptional(this._isCount),

		levels: val => val?.length <= MAX_LEVEL && this._getCollection({ref: this._getRef(UrlUtil.PG_CLASSES), hp: this._getOptional(this._isPositiveInteger)})(val),
		refBackground: this._getOptional(this._getRef(UrlUtil.PG_BACKGROUNDS)),
		refSpecies: this._getOptional(this._getRef(UrlUtil.PG_RACES)),

		statgen: this._getOptional(this._getShape({
			mode: this._getEnum(["rolled", "array", "pointbuy", "manual"]),
			state: this._isObject,
			picks: this._getOptional(this._getDict(this._isObject)),
		})),
		abilityScores: this._getOptional(this._getDict(this._isNumber)),

		choices: this._getOptional(this._getDict(this._getArray(this._isString))),

		feats: this._getOptional(this._getCollection({ref: this._getRef(UrlUtil.PG_FEATS)})),
		optionalfeatures: this._getOptional(this._getCollection({ref: this._getRef(UrlUtil.PG_OPT_FEATURES)})),
		spells: this._getOptional(this._getCollection({
			ref: this._getRef(UrlUtil.PG_SPELLS),
			sourceKey: this._isString,
			classHash: this._getOptional(this._isString),
			isPrepared: this._isBoolean,
		})),
		inventory: this._getOptional(this._getCollection({
			ref: this._getOptional(this._getRef(UrlUtil.PG_ITEMS)),
			name: this._isString,
			text: this._getOptional(this._isString),
			quantity: this._isCount,
			isEquipped: this._getOptional(this._isBoolean),
			isAttuned: this._getOptional(this._isBoolean),
			startingOrigin: this._getOptional(this._isString),
		})),
		customFeatures: this._getOptional(this._getCollection({name: this._isString, text: this._isString})),

		modifiers: this._getOptional(this._getCollection({
			target: this._isString,
			mode: this._getEnum([MODIFIER_MODE__BONUS, MODIFIER_MODE__SET]),
			value: this._isNumber,
			note: this._isString,
			isActive: this._isBoolean,
			source: this._getOptional(this._getShape({
				name: this._isString,
				ref: this._getOptional(this._getRef(...CharacterSheetModifierSources.PAGES)),
			})),
		})),
		proficiencyOverrides: this._getOptional(this._getDict(this._getEnum([PROF_LEVEL__NONE, PROF_LEVEL__PROFICIENT, PROF_LEVEL__EXPERTISE]))),
		effectsDisabled: this._getOptional(this._getDict(this._isBoolean)),
		effectsActive: this._getOptional(this._getDict(this._getShape({
			key: this._isString,
			durationSeconds: this._getOptional(this._isCount),
			isConcentration: this._getOptional(this._isBoolean),
			nameConcentration: this._getOptional(this._isString),
		}))),
		acFormula: this._getOptional(this._getEnum(Object.keys(AC_FORMULAS))),

		hpCurrent: this._getOptional(this._isCount),
		hpTemp: this._getOptional(this._isCount),
		hitDiceSpent: this._getOptional(val => this._isCount(val) || this._getDict(this._isCount)(val)),
		slotsSpent: this._getOptional(this._getDict(this._isCount)),
		pactSlotsSpent: this._getOptional(this._isCount),
		freeCastsSpent: this._getOptional(this._getDict(this._isCount)),
		classResourcesSpent: this._getOptional(this._getDict(this._isCount)),
		spellsPrepared: this._getOptional(this._getDict(this._isBoolean)),
		deathSavesSuccess: this._getOptional(this._isCount),
		deathSavesFailure: this._getOptional(this._isCount),
		hasInspiration: this._getOptional(this._isBoolean),
		exhaustion: this._getOptional(val => this._isCount(val) && val <= MAX_EXHAUSTION),
		conditions: this._getOptional(this._getArray(this._getEnum(Parser.CONDITIONS))),
		concentration: this._getOptional(this._isString),
		resources: this._getOptional(this._getCollection({
			name: this._isString,
			max: this._isCount,
			spent: this._isCount,
			recharge: this._getEnum(RECHARGES),
		})),
		diceMode: this._getOptional(this._getEnum(DICE_MODES)),

		...Parser.COIN_ABVS.mergeMap(coin => ({[coin]: this._getOptional(this._isCount)})),

		startingEquipmentAdded: this._getOptional(this._getDict(val => this._isBoolean(val) || this._getShape({
			hash: this._getOptional(this._isString),
			options: this._getOptional(this._getDict(this._isString)),
			choices: this._getOptional(this._getDict(this._getOptional(this._isString))),
			coins: this._getDict(this._isCount),
		})(val))),

		details: this._getOptional(this._getDict(this._isString)),
		notes: this._getOptional(this._isString),
	});

	static isValid (json) {
		return this._isNumber(json?.schemaVersion)
			&& this._isObject(json.character)
			&& this._isState(json.character.state);
	}
}
