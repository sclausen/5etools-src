import {CharacterSheetUiModuleBase, CharacterSheetUiUtil} from "./charactersheet-ui-util.js";

export class CharacterSheetUiTabNotes extends CharacterSheetUiModuleBase {
	static NAME = "Notes";

	render (parent) {
		const ipt = veT`<textarea class="ve-form-control form-control--minimal ve-resize-none ve-w-100 ve-h-100" aria-label="Notes"></textarea>`
			.vee.val(this._comp.state.notes);
		const comp = this._comp;
		UiUtil.bindTypingEnd({ipt, fnKeyup: () => comp.state.notes = ipt.vee.val()});

		CharacterSheetUiUtil.getField({title: "Notes", body: ipt, clazz: "ve-h-100", clazzBody: "ve-grow"})
			.vee.appendTo(parent);
	}

	update () { /* No-op */ }
}
