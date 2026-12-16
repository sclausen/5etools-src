import {CharacterSheetPlay} from "./charactersheet-play.js";
import {CharacterSheetUiModuleBase, CharacterSheetUiUtil} from "./charactersheet-ui-util.js";

export class CharacterSheetBuilderChoices extends CharacterSheetUiModuleBase {
	static _MAX_BUTTONS = 30;

	static _FILTER_WEAPONS = "type=simple weapon;martial weapon|category=basic";

	static _TYPES_SPELL = new Set(["spell", "ability"]);

	constructor ({ui, fnFilter}) {
		super({ui});
		this._fnFilter = fnFilter;
	}

	static isSpellChoice (choice) { return this._TYPES_SPELL.has(choice.type); }

	_getChoices (ctx) { return ctx.grants.choices.filter(choice => this._fnFilter(choice)); }

	isEmpty (ctx) { return !this._getChoices(ctx).length; }

	getCntOpen (ctx) { return this._getChoices(ctx).filter(it => !it.isComplete).length; }

	/* -------------------------------------------- */

	render (parent) {
		this._wrp = veT`<div class="ve-flex-col"></div>`.vee.appendTo(parent);
	}

	update (ctx) {
		const choices = this._getChoices(ctx);
		const known = ctx.grants.proficiencies.map(it => [it.type, it.value, it.origin]);

		this._doIfChanged({
			ident: "choices",
			data: [choices, known],
			fn: () => {
				this._wrp.vee.empty();
				choices.forEach(choice => this._getEleChoice({ctx, choice}).vee.appendTo(this._wrp));
			},
		});
	}

	_getEleChoice ({ctx, choice}) {
		return veT`<div class="ve-charsheet__choice ve-mb-2 ${choice.isComplete ? "" : "ve-charsheet__choice--open"}">
			<div class="ve-flex-v-center ve-mb-1">
				<div class="ve-bold ve-mr-2">${choice.ownerName ? `${choice.ownerName.qq()}: ` : ""}${choice.label.qq()}</div>
				<div class="ve-muted ve-small">${choice.selected.length} / ${choice.count}${choice.isComplete ? "" : ` (choose ${choice.count - choice.selected.length} more)`}</div>
			</div>
			${this._getEleControls({ctx, choice})}
		</div>`;
	}

	_getEleControls ({ctx, choice}) {
		if (choice.isFreeText) return this._getEleControls_freeText({choice});
		if (choice.from == null) return this._getEleControls_picker({choice});
		if (choice.from.length > this.constructor._MAX_BUTTONS) return this._getEleControls_select({ctx, choice});
		return this._getEleControls_buttons({ctx, choice});
	}

	/* -------------------------------------------- */

	_getDisplay ({choice, value}) { return choice.displays?.[value] ?? value.split("|")[0].toTitleCase(); }

	_isKnown ({ctx, choice, value}) {
		return ctx.grants.proficiencies
			.some(it => it.value === value && it.origin !== choice.origin && choice.type.toLowerCase().includes(it.type));
	}

	_getSelectedCurrent ({choice}) {
		return (this._comp.state.choices[choice.key] || [])
			.filter(it => choice.from == null || choice.from.includes(it));
	}

	_setChoice (key, values) {
		this._comp.pruneMeta = CharacterSheetPlay.getPruneMeta(this._ui.ctx);
		this._comp.setChoice(key, values);
	}

	_doToggle ({choice, value}) {
		const selected = this._getSelectedCurrent({choice});
		if (selected.includes(value)) return this._setChoice(choice.key, selected.filter(it => it !== value));
		if (choice.count === 1) return this._setChoice(choice.key, [value]);
		if (selected.length >= choice.count) {
			return JqueryUtil.doToast({type: "warning", content: `You can choose ${choice.count}. Remove a selection first.`});
		}
		this._setChoice(choice.key, [...selected, value]);
	}

	_getEleControls_buttons ({ctx, choice}) {
		const btns = choice.from
			.map(value => {
				const isActive = choice.selected.includes(value);
				const isKnown = this._isKnown({ctx, choice, value});
				const display = this._getDisplay({choice, value}).qq();
				return veT`<button class="ve-btn ve-btn-xs ve-btn-default ve-mr-1 ve-mb-1 ${isActive ? "ve-active" : ""}" aria-pressed="${isActive}" ${isKnown ? `title="Already known from another source"` : ""}>${display}${isKnown ? " (known)" : ""}</button>`
					.vee.onn("click", () => this._doToggle({choice, value}));
			});
		return veT`<div class="ve-flex ve-flex-wrap">${btns}</div>`;
	}

	_getEleChips ({choice}) {
		const chips = choice.selected
			.map(value => {
				const display = this._getDisplay({choice, value}).qq();
				return veT`<button class="ve-btn ve-btn-xs ve-btn-default ve-active ve-mr-1 ve-mb-1" title="Remove ${display}">${display} <span class="glyphicon glyphicon-remove"></span></button>`
					.vee.onn("click", () => this._doToggle({choice, value}));
			});
		return veT`<div class="ve-flex ve-flex-wrap">${chips}</div>`;
	}

	_getEleControls_select ({ctx, choice}) {
		const options = choice.from
			.filter(value => !choice.selected.includes(value))
			.map(value => `<option value="${value.qq()}">${this._getDisplay({choice, value}).qq()}${this._isKnown({ctx, choice, value}) ? " (known)" : ""}</option>`);

		const sel = veT`<select class="ve-form-control ve-input-xs ve-w-200p ve-mb-1" aria-label="${choice.label.qq()}"><option value="">Choose...</option>${options}</select>`
			.vee.onn("change", () => {
				const value = sel.vee.val();
				if (value) this._doToggle({choice, value});
			});

		return veT`<div class="ve-flex ve-flex-wrap">${this._getEleChips({choice})}${choice.isComplete && choice.count > 1 ? null : sel}</div>`;
	}

	_getEleControls_freeText ({choice}) {
		const ipt = veT`<input class="ve-form-control ve-input-xs" placeholder="Separate with commas" aria-label="${choice.label.qq()}">`
			.vee.val(choice.selected.join(", "))
			.vee.onn("change", () => this._setChoice(choice.key, ipt.vee.val().split(",").map(it => it.trim().toLowerCase()).filter(Boolean)));
		return ipt;
	}

	_getEleControls_picker ({choice}) {
		const btn = veT`<button class="ve-btn ve-btn-xs ve-btn-primary ve-mb-1">Choose...</button>`
			.vee.onn("click", async () => {
				const values = (await this._pGetUserRefs({choice})).map(({name, source}) => `${name}|${source}`.toLowerCase());
				if (!values.length) return;

				if (choice.count === 1) return this._setChoice(choice.key, values.slice(0, 1));

				const nxt = [...this._getSelectedCurrent({choice}), ...values].unique();
				if (nxt.length > choice.count) JqueryUtil.doToast({type: "warning", content: `You can choose ${choice.count}. Additional selections were ignored.`});
				this._setChoice(choice.key, nxt.slice(0, choice.count));
			});

		const btnsSuggestion = (choice.suggestions || [])
			.filter(value => !choice.selected.includes(value))
			.map(value => veT`<button class="ve-btn ve-btn-xs ve-btn-default ve-mr-1 ve-mb-1">${this._getDisplay({choice, value}).qq()}</button>`
				.vee.onn("click", () => this._doToggle({choice, value})));

		return veT`<div class="ve-flex ve-flex-wrap">${this._getEleChips({choice})}${btnsSuggestion}${btn}</div>`;
	}

	async _pGetUserRefs ({choice}) {
		const {pickers} = this._ui;
		switch (choice.type) {
			case "spell": return pickers.pGetUserSpells({filterExpression: choice.filterExpression});
			case "feat": return pickers.pGetUserFeats({categories: choice.categories});
			case "optionalfeature": return pickers.pGetUserOptionalfeatures({featureTypes: choice.featureTypes});
			case "mastery": return pickers.pGetUserItems({filterExpression: this.constructor._FILTER_WEAPONS});
			case "weapon": return pickers.pGetUserItems({filterExpression: choice.filterExpression});
			default: throw new Error(`Unhandled choice type "${choice.type}"!`);
		}
	}
}

export class CharacterSheetBuilderStepBase extends CharacterSheetUiModuleBase {
	static NAME;

	getCntOpen (ctx) { return 0; }

	_getWrpStep (parent) {
		return veT`<div class="ve-flex-col ve-h-100 ve-overflow-y-auto ve-px-2 ve-py-3"></div>`.vee.appendTo(parent);
	}

	static getEntrySummary ({ref, ent, textEmpty}) {
		return ref ? CharacterSheetUiUtil.getLink({ref, ent}) : CharacterSheetUiUtil.getMuted(textEmpty);
	}
}
