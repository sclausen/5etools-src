import {CharacterSheetBuilderChoices, CharacterSheetBuilderStepBase} from "./charactersheet-builder-choices.js";
import {CharacterSheetBuilderClassSpells} from "./charactersheet-builder-classspells.js";
import {CharacterSheetUiUtil} from "./charactersheet-ui-util.js";

export class CharacterSheetBuilderStepSpells extends CharacterSheetBuilderStepBase {
	static NAME = "Spells";

	constructor (...args) {
		super(...args);

		this._classSpells = new CharacterSheetBuilderClassSpells({ui: this._ui});
		this._choices = new CharacterSheetBuilderChoices({
			ui: this._ui,
			fnFilter: choice => CharacterSheetBuilderChoices.isSpellChoice(choice),
		});
	}

	getCntOpen (ctx) { return this._classSpells.getCntOpen(ctx) + this._choices.getCntOpen(ctx); }

	render (parent) {
		const wrp = this._getWrpStep(parent);
		this._dispNone = CharacterSheetUiUtil.getMuted("Your choices so far do not grant any spells.").vee.appendTo(wrp);
		this._classSpells.render(wrp);
		this._choices.render(wrp);
	}

	update (ctx) {
		this._dispNone.vee.toggle(this._classSpells.isEmpty(ctx) && this._choices.isEmpty(ctx));
		this._classSpells.update(ctx);
		this._choices.update(ctx);
	}
}
