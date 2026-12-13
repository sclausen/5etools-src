import {ORIGIN__BACKGROUND, ORIGIN__CLASS, ORIGIN__SPECIES} from "./charactersheet-consts.js";
import {CharacterSheetBuilderChoices, CharacterSheetBuilderStepBase} from "./charactersheet-builder-choices.js";
import {CharacterSheetBuilderEquipment} from "./charactersheet-builder-equipment.js";
import {CharacterSheetUiTabFeatures} from "./charactersheet-ui-tab-features.js";
import {CharacterSheetUiUtil} from "./charactersheet-ui-util.js";

/** @abstract */
class _CharacterSheetBuilderStepOrigin extends CharacterSheetBuilderStepBase {
	_origin;
	_isEquipment = false;

	constructor (...args) {
		super(...args);

		this._choices = new CharacterSheetBuilderChoices({
			ui: this._ui,
			fnFilter: choice => !CharacterSheetBuilderChoices.isSpellChoice(choice) && choice.owner === this._origin,
		});
	}

	/** @abstract */
	_getRef (state) { throw new Error("Unimplemented!"); }

	/** @abstract */
	_getEnt (resolved) { throw new Error("Unimplemented!"); }

	/** @abstract */
	async _pGetUserRef () { throw new Error("Unimplemented!"); }

	/** @abstract */
	_setRef (ref) { throw new Error("Unimplemented!"); }

	_getElesDescription ({ent}) {
		return [CharacterSheetUiUtil.getDispRendered({type: "entries", entries: ent.entries || []})];
	}

	/* -------------------------------------------- */

	getCntOpen (ctx) {
		return (this._getRef(ctx.state) ? 0 : 1) + this._choices.getCntOpen(ctx);
	}

	render (parent) {
		const wrp = this._getWrpStep(parent);

		this._dispSelected = veT`<div class="ve-large ve-mr-3"></div>`;
		const btnChoose = veT`<button class="ve-btn ve-btn-xs ve-btn-primary">Choose ${this.constructor.NAME}...</button>`
			.vee.onn("click", async () => {
				const ref = await this._pGetUserRef();
				if (ref) this._setRef(ref);
			});
		veT`<div class="ve-flex-v-center ve-mb-3">${this._dispSelected}${btnChoose}</div>`.vee.appendTo(wrp);

		this._choices.render(wrp);

		if (this._isEquipment) {
			this._equipment = new CharacterSheetBuilderEquipment({
				ui: this._ui,
				origin: this._origin,
				fnGetStartingEquipment: resolved => this._getEnt(resolved)?.startingEquipment,
			});
			this._equipment.render(wrp);
		}

		this._dispDescription = veT`<div></div>`.vee.appendTo(wrp);
	}

	update (ctx) {
		const ref = this._getRef(ctx.state);
		const ent = this._getEnt(ctx.resolved);

		this._doIfChanged({
			ident: "selected",
			data: [ref, !!ent],
			fn: () => {
				this._dispSelected
					.vee.empty()
					.vee.appends(this.constructor.getEntrySummary({ref, ent, textEmpty: `No ${this.constructor.NAME.toLowerCase()} selected`}));

				this._dispDescription.vee.empty();
				if (ent) this._getElesDescription({ent}).forEach(ele => ele.vee.appendTo(this._dispDescription));
			},
		});

		this._choices.update(ctx);
		this._equipment?.update(ctx);
	}
}

export class CharacterSheetBuilderStepClass extends _CharacterSheetBuilderStepOrigin {
	static NAME = "Class";

	static _CLASS_EXPERTISE = "Rogue";

	_origin = ORIGIN__CLASS;
	_isEquipment = true;

	_getRef (state) { return state.levels[0]?.entity.ref; }
	_getEnt (resolved) { return resolved.cls; }
	async _pGetUserRef () { return this._ui.pickers.pGetUserClass(); }
	_setRef (ref) { this._comp.state.levels = [{id: CryptUtil.uid(), entity: {ref}}]; }

	_getElesDescription ({ent}) {
		return [
			ent.name === this.constructor._CLASS_EXPERTISE
				? CharacterSheetUiUtil.getMuted("Set Expertise on the sheet by clicking the proficiency marker of a skill until it shows Expertise.")
				: null,
			...CharacterSheetUiTabFeatures.getClassFeatures({cls: ent, level: 1})
				.map(feature => CharacterSheetUiUtil.getDispRendered(feature)),
		]
			.filter(Boolean);
	}
}

export class CharacterSheetBuilderStepBackground extends _CharacterSheetBuilderStepOrigin {
	static NAME = "Background";

	_origin = ORIGIN__BACKGROUND;
	_isEquipment = true;

	_getRef (state) { return state.refBackground; }
	_getEnt (resolved) { return resolved.background; }
	async _pGetUserRef () { return this._ui.pickers.pGetUserBackground(); }
	_setRef (ref) { this._comp.state.refBackground = ref; }
}

export class CharacterSheetBuilderStepSpecies extends _CharacterSheetBuilderStepOrigin {
	static NAME = "Species";

	_origin = ORIGIN__SPECIES;

	_getRef (state) { return state.refSpecies; }
	_getEnt (resolved) { return resolved.species; }
	async _pGetUserRef () { return this._ui.pickers.pGetUserSpecies(); }
	_setRef (ref) { this._comp.state.refSpecies = ref; }
}
