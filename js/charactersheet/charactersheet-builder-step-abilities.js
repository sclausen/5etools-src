import {StatGenUi} from "../statgen/statgen-ui.js";
import {CharacterSheetBuilderStepBase} from "./charactersheet-builder-choices.js";
import {CharacterSheetStatgen} from "./charactersheet-statgen.js";

export class CharacterSheetBuilderStepAbilities extends CharacterSheetBuilderStepBase {
	static NAME = "Abilities";

	static _MODE_DEFAULT = "array";

	constructor (...args) {
		super(...args);

		this._statGenUi = null;
		this._ctx = null;
		this._saved = null;

		this._picks = {};
		this._hashBackground = null;
		this._isBackgroundMissing = false;
	}

	getCntOpen ({state, resolved}) {
		return CharacterSheetStatgen.isComplete({saved: state.statgen, background: resolved.background}) ? 0 : 1;
	}

	render (parent) {
		const wrp = this._getWrpStep(parent);
		this._pRender(wrp).then(null);
	}

	async _pRender (wrp) {
		const comp = this._comp;
		const {dataManager} = this._ui;

		const statGenUi = new StatGenUi({
			races: dataManager.getSpecies(),
			backgrounds: dataManager.getBackgrounds(),
			feats: dataManager.getFeats(),
			isCharacterMode: true,
			isAbilityScoresOnly: true,
		});
		await statGenUi.pInit();

		const saved = comp.state.statgen;
		this._picks = MiscUtil.copyFast(saved?.picks || {});
		const hashBackground = comp.state.refBackground?.hash;
		if (saved && hashBackground) this._picks[hashBackground] ||= CharacterSheetStatgen.getPicks(saved.state);
		if (saved) statGenUi.setStateFrom(saved, true);
		statGenUi.ixActiveTab = statGenUi.MODES.indexOf(saved?.mode ?? this.constructor._MODE_DEFAULT);

		statGenUi.render(wrp);
		this._statGenUi = statGenUi;

		this._doSyncEntities();
		this._saved = this._getSaveable();

		const doSaveDebounced = MiscUtil.debounce(() => this._doSave(comp), 50);
		statGenUi.addHookAll("state", () => doSaveDebounced());
		statGenUi.addHookActiveTag(() => doSaveDebounced());
	}

	_getSaveable () { return {...this._statGenUi.getSaveableState(), mode: this._statGenUi.getTotals().mode}; }

	_doSave (comp) {
		const saved = this._getSaveable();
		if (CharacterSheetStatgen.isEqual(saved, this._saved)) return;
		this._saved = saved;

		if (this._hashBackground != null) this._picks[this._hashBackground] = CharacterSheetStatgen.getPicks(saved.state);

		comp.state.abilityScores = CharacterSheetStatgen.getAbilityScores({
			saved,
			totals: this._statGenUi.getTotals().totals[saved.mode],
			isBackgroundMissing: this._isBackgroundMissing,
		});
		comp.state.statgen = {...saved, picks: MiscUtil.copyFast(this._picks)};
	}

	_doSyncEntities () {
		if (!this._statGenUi || !this._ctx) return;
		const {resolved: {background, species}, state} = this._ctx;

		const ixBackground = background ? this._ui.dataManager.getBackgrounds().indexOf(background) : null;
		const ixSpecies = species ? this._ui.dataManager.getSpecies().indexOf(species) : null;
		const hashBackground = state.refBackground?.hash ?? null;

		this._isBackgroundMissing = !!state.refBackground && !background;

		if ((this._statGenUi.ixBackground ?? null) !== ixBackground || this._hashBackground !== hashBackground) {
			this._statGenUi.ixBackground = ixBackground;
			this._hashBackground = hashBackground;
			this._statGenUi.proxyAssignSimple("state", CharacterSheetStatgen.getPicks(this._picks[hashBackground] || {}));
		}
		if ((this._statGenUi.ixRace ?? null) !== ixSpecies) this._statGenUi.ixRace = ixSpecies;

		if (!state.statgen) this._saved = this._getSaveable();
	}

	update (ctx) {
		this._ctx = ctx;
		this._doSyncEntities();
	}
}
