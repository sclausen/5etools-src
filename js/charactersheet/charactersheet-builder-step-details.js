import {CharacterSheetBuilderStepBase} from "./charactersheet-builder-choices.js";
import {CharacterSheetUiTabCharacter} from "./charactersheet-ui-tab-character.js";

export class CharacterSheetBuilderStepDetails extends CharacterSheetBuilderStepBase {
	static NAME = "Details";

	constructor (...args) {
		super(...args);

		this._tabCharacter = new CharacterSheetUiTabCharacter({ui: this._ui, isIncludeName: false});
	}

	render (parent) { this._tabCharacter.render(this._getWrpStep(parent)); }

	update (ctx) { this._tabCharacter.update(ctx); }
}
