import {AC_FORMULA__STANDARD, DICE_MODE__DIGITAL, SCHEMA_VERSION} from "./charactersheet-consts.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

export class CharacterSheetComponent extends BaseComponent {
	static getDefaultState () { return new this()._getState(); }

	pruneMeta = null;

	get state () { return this._state; }

	assign (toAssign) { this._proxyAssignSimple("state", toAssign); }

	addHookBase (prop, hook) { return this._addHookBase(prop, hook); }
	removeHookBase (prop, hook) { return this._removeHookBase(prop, hook); }
	addHookAllBase (hook) { return this._addHookAllBase(hook); }

	/* -------------------------------------------- */

	addCollectionItem (prop, entity) {
		const id = CryptUtil.uid();
		this._state[prop] = [...this._state[prop], {id, entity}];
		return id;
	}

	updateCollectionItem (prop, id, toUpdate) {
		this._state[prop] = this._state[prop]
			.map(it => it.id === id ? {id, entity: {...it.entity, ...toUpdate}} : it);
	}

	removeCollectionItem (prop, id) {
		this._state[prop] = this._state[prop].filter(it => it.id !== id);

		if (prop !== "inventory") return;

		const modifiers = this._state.modifiers.filter(it => CharacterSheetUtil.unpackTarget(it.entity.target).key !== id);
		if (modifiers.length !== this._state.modifiers.length) this._state.modifiers = modifiers;

		const keyOverride = CharacterSheetUtil.getTarget({group: "weapon", key: id});
		if (this._state.proficiencyOverrides[keyOverride] != null) this.setObjectValue("proficiencyOverrides", keyOverride, null);
	}

	setObjectValue (prop, key, value) {
		const nxt = {...this._state[prop]};
		if (value == null) delete nxt[key];
		else nxt[key] = value;
		this._state[prop] = nxt;
	}

	setChoice (key, values) {
		this.setObjectValue("choices", key, values?.length ? [...values] : null);
	}

	/* -------------------------------------------- */

	setStateFrom (toLoad, isOverwrite = false) {
		const stateDefault = this._getDefaultState();

		const state = {
			...stateDefault,
			...Object.fromEntries(
				Object.entries(MiscUtil.copyFast(toLoad?.state || {}))
					.filter(([k]) => k in stateDefault),
			),
		};
		state.details = {...stateDefault.details, ...state.details};
		state.abilityScores = {...stateDefault.abilityScores, ...state.abilityScores};
		state.hitDiceSpent = this._getMigratedHitDiceSpent(state);
		state.schemaVersion = SCHEMA_VERSION;

		super.setStateFrom({state}, isOverwrite);
	}

	_getMigratedHitDiceSpent ({hitDiceSpent, levels}) {
		if (typeof hitDiceSpent !== "number") return hitDiceSpent || {};
		const hash = levels[0]?.entity.ref?.hash;
		return hitDiceSpent && hash ? {[hash]: hitDiceSpent} : {};
	}

	_getDefaultState () {
		return {
			schemaVersion: SCHEMA_VERSION,

			name: "",
			xp: 0,

			levels: [],
			refBackground: null,
			refSpecies: null,

			statgen: null,
			abilityScores: Parser.ABIL_ABVS.mergeMap(ab => ({[ab]: 10})),

			choices: {},

			feats: [],
			optionalfeatures: [],
			spells: [],
			inventory: [],
			customFeatures: [],

			modifiers: [],
			proficiencyOverrides: {},
			effectsDisabled: {},
			effectsActive: {},
			acFormula: AC_FORMULA__STANDARD,

			hpCurrent: null,
			hpTemp: 0,
			hitDiceSpent: {},
			slotsSpent: {},
			pactSlotsSpent: 0,
			freeCastsSpent: {},
			spellsPrepared: {},
			classResourcesSpent: {},
			deathSavesSuccess: 0,
			deathSavesFailure: 0,
			hasInspiration: false,
			exhaustion: 0,
			conditions: [],
			concentration: "",
			resources: [],
			diceMode: DICE_MODE__DIGITAL,

			cp: 0,
			sp: 0,
			ep: 0,
			gp: 0,
			pp: 0,

			startingEquipmentAdded: {},

			details: {
				alignment: "",
				deity: "",
				age: "",
				height: "",
				weight: "",
				portraitUrl: "",
				appearance: "",
				personality: "",
				backstory: "",
			},
			notes: "",
		};
	}
}
