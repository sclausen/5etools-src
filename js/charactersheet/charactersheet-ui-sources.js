import {CharacterSheetUiUtil} from "./charactersheet-ui-util.js";

class _CharacterSheetUiSourcesModal {
	constructor ({ui, name, fnGetSources}) {
		this._ui = ui;
		this._name = name;
		this._fnGetSources = fnGetSources;

		this._wrpSources = null;
	}

	show () {
		const fnUpdate = ctx => this._update(ctx);

		const {eleModalInner} = UiUtil.getShowModal({
			title: this._name,
			zIndex: VeCt.Z_INDEX_BENEATH_HOVER,
			isMinHeight0: true,
			isMaxWidth640p: true,
			cbClose: () => this._ui.removeHookUpdate(fnUpdate),
		});

		this._wrpSources = veT`<div class="ve-flex-col ve-mb-2"></div>`;
		veT(eleModalInner)`
			<h5 class="ve-mt-0 ve-mb-1">Sources</h5>
			${this._wrpSources}
		`;

		this._ui.addHookUpdate(fnUpdate);
		this._update(this._ui.ctx);
	}

	_update (ctx) {
		const sources = this._fnGetSources(ctx) || [];

		this._wrpSources.vee.empty();
		if (!sources.length) return CharacterSheetUiUtil.getMuted("None").vee.appendTo(this._wrpSources);

		sources.forEach(source => this._getRowSource(source).vee.appendTo(this._wrpSources));
	}

	_getRowSource ({name, ref = null, text = null, effectId = null, isDisabled = false}) {
		const cbActive = effectId
			? veT`<input type="checkbox" class="ve-mr-2" title="Applied automatically. Untick if it does not apply." aria-label="${`Apply ${name}`.qq()}">`
				.vee.onn("change", () => this._ui.comp.setObjectValue("effectsDisabled", effectId, cbActive.checked ? null : true))
			: null;
		if (cbActive) cbActive.checked = !isDisabled;

		return veT`<div class="ve-charsheet__row ve-split-v-center ve-bb-1p ${isDisabled ? "ve-muted" : ""}">
			<label class="ve-flex-v-center ve-mb-0 ve-min-w-0">${cbActive}${CharacterSheetUiUtil.getLinkModifierSource({name, ref})}</label>
			<div>${(text || "").qq()}</div>
		</div>`;
	}
}

export class CharacterSheetUiSources {
	static getSourcesText (sources) {
		return sources.filter(it => !it.isDisabled).map(it => it.name).unique().join(", ");
	}

	static getBtn ({ui, ctx, name, text, fnGetSources}) {
		const sources = fnGetSources(ctx) || [];
		const ptSources = this.getSourcesText(sources);
		return veT`<button class="ve-charsheet__value" title="${`${ptSources ? `From: ${ptSources}. ` : ""}Click to see where this comes from.`.qq()}" aria-label="${`${text}${ptSources ? `, from ${ptSources}` : ""}`.qq()}">${text.qq()}</button>`
			.vee.onn("click", () => new _CharacterSheetUiSourcesModal({ui, name, fnGetSources}).show());
	}
}
