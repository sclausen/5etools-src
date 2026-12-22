import {AC_FORMULAS, MODIFIER_MODE__BONUS, MODIFIER_MODE__SET} from "./charactersheet-consts.js";
import {CharacterSheetModifierSources} from "./charactersheet-modifiersources.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";
import {CharacterSheetUiUtil} from "./charactersheet-ui-util.js";

class _CharacterSheetUiValueModal {
	static _VALUE_PICK_SPELL = "pick";
	static _VALUE_PICKED = "picked";

	constructor ({ui, name, fnGetValue}) {
		this._ui = ui;
		this._name = name;
		this._fnGetValue = fnGetValue;

		this._wrpParts = null;
		this._wrpModifiers = null;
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

		const value = this._fnGetValue(this._ui.ctx);
		if (!value) return;

		this._wrpParts = veT`<div class="ve-flex-col ve-mb-2"></div>`;
		this._wrpModifiers = veT`<div class="ve-flex-col ve-mb-2"></div>`;

		eleModalInner.vee.addClass("ve-charsheet__modal-value");

		veT(eleModalInner)`
			${this._wrpParts}
			${value.target === "ac" ? this._getStgAcFormula() : null}
			<h5 class="ve-mt-2 ve-mb-1">Modifiers</h5>
			${this._wrpModifiers}
			${this._getStgAdd(value)}
		`;

		this._ui.addHookUpdate(fnUpdate);
		this._update(this._ui.ctx);
	}

	_getStgAcFormula () {
		const sel = veT`<select class="ve-form-control ve-input-xs ve-w-200p" aria-label="Armor Class without armor">
			${Object.entries(AC_FORMULAS).map(([k, {name}]) => `<option value="${k}">${name}</option>`)}
		</select>`
			.vee.val(this._ui.comp.state.acFormula)
			.vee.onn("change", () => this._ui.comp.state.acFormula = sel.vee.val());
		return veT`<label class="ve-split-v-center ve-mb-2"><div class="ve-mr-2">Without armor</div>${sel}</label>`;
	}

	_getSelSourceMeta () {
		const groups = CharacterSheetModifierSources.getGroups(this._ui.ctx);
		const sources = groups.flatMap(it => it.sources);
		let ixSource = 0;
		let sourcePicked = null;

		const optPicked = veT`<option value="${this.constructor._VALUE_PICKED}"></option>`;
		const sel = veT`<select class="ve-form-control ve-input-xs ve-mr-1" aria-label="Modifier source">
			<option value="">No source</option>
			${optPicked}
			<option value="${this.constructor._VALUE_PICK_SPELL}">Any Spell...</option>
			${groups.map(({name, sources}) => `<optgroup label="${name.qq()}">${sources.map(it => `<option value="${ixSource++}">${it.name.qq()}</option>`).join("")}</optgroup>`)}
		</select>`;

		const setPicked = source => {
			sourcePicked = source;
			optPicked
				.vee.txt(source?.name || "")
				.vee.toggle(!!source);
			sel.value = source ? this.constructor._VALUE_PICKED : "";
		};
		setPicked(null);

		sel.vee.onn("change", async () => {
			if (sel.value !== this.constructor._VALUE_PICK_SPELL) return;
			const [ref] = await this._ui.pickers.pGetUserSpells() || [];
			setPicked(ref ? CharacterSheetModifierSources.getSource({ref}) : null);
		});

		return {
			sel,
			getSource: () => sel.value === this.constructor._VALUE_PICKED ? sourcePicked : sources[sel.value || -1] || null,
			reset: () => setPicked(null),
		};
	}

	_getStgAdd (value) {
		const {group, key} = CharacterSheetUtil.unpackTarget(value.target);
		const displayAll = key != null ? CharacterSheetUtil.getGroupDisplayAll(group) : null;

		const selMode = veT`<select class="ve-form-control ve-input-xs ve-mr-1" aria-label="Modifier type">
			<option value="${MODIFIER_MODE__BONUS}">Bonus/Penalty</option>
			<option value="${MODIFIER_MODE__SET}">Set to</option>
		</select>`;
		const iptValue = veT`<input class="ve-form-control ve-input-xs ve-text-right ve-mr-1 ve-w-60p ve-no-shrink" placeholder="+1" aria-label="Modifier value">`;
		const iptNote = veT`<input class="ve-form-control ve-input-xs ve-mr-1" placeholder="Note" aria-label="Modifier note">`;
		const {sel: selSource, getSource, reset: resetSource} = this._getSelSourceMeta();
		const selScope = displayAll
			? veT`<select class="ve-form-control ve-input-xs ve-mr-1" aria-label="Applies to">
				<option value="${value.target.qq()}">This only</option>
				<option value="${group}">${displayAll}</option>
			</select>`
			: null;

		const doAdd = () => {
			const num = UiUtil.strToInt(iptValue.vee.val().trim(), NaN);
			iptValue.vee.toggleClass("form-control--error", isNaN(num));
			if (isNaN(num)) return;

			this._ui.comp.addCollectionItem(
				"modifiers",
				{
					target: selScope ? selScope.vee.val() : value.target,
					mode: selMode.vee.val(),
					value: num,
					note: iptNote.vee.val().trim(),
					isActive: true,
					source: getSource(),
				},
			);

			iptValue.vee.val("");
			iptNote.vee.val("");
			resetSource();
			iptValue.focus();
		};

		[iptValue, iptNote].forEach(ipt => ipt.vee.onn("keydown", evt => {
			if (evt.key === "Enter") doAdd();
		}));

		const btnAdd = veT`<button class="ve-btn ve-btn-xs ve-btn-primary ve-no-shrink">Add</button>`
			.vee.onn("click", () => doAdd());

		return veT`<div class="ve-charsheet__modifier-add ve-flex-v-center">${selMode}${iptValue}${selSource}${iptNote}${selScope}${btnAdd}</div>`;
	}

	_getRowPart ({label, value, text = null, effectId = null, source = null, isDisabled = false, isFirst = false}) {
		const cbActive = effectId
			? veT`<input type="checkbox" class="ve-mr-2" title="Applied automatically. Untick if it does not apply." aria-label="${`Apply ${label}`.qq()}">`
				.vee.onn("change", () => this._ui.comp.setObjectValue("effectsDisabled", effectId, cbActive.checked ? null : true))
			: null;
		if (cbActive) cbActive.checked = !isDisabled;

		return veT`<div class="ve-charsheet__row ve-split-v-center ve-bb-1p ${isDisabled ? "ve-muted" : ""}">
			<label class="ve-flex-v-center ve-mb-0 ve-min-w-0">${cbActive}${source ? CharacterSheetUiUtil.getLinkModifierSource(source) : `<div>${`${label}`.qq()}</div>`}</label>
			<div>${text ?? (isFirst ? value : UiUtil.intToBonus(value))}</div>
		</div>`;
	}

	_update (ctx) {
		const value = this._fnGetValue(ctx);
		if (!value) return;

		this._wrpParts.vee.empty();
		value.parts.forEach((part, i) => this._getRowPart({...part, isFirst: !i}).vee.appendTo(this._wrpParts));
		value.partsDisabled.forEach(part => this._getRowPart(part).vee.appendTo(this._wrpParts));
		veT`<div class="ve-charsheet__row ve-split-v-center ve-bb-1p ve-bold">
			<div>Total</div>
			<div>${`${value.total}`.qq()}</div>
		</div>`
			.vee.appendTo(this._wrpParts);

		const {group} = CharacterSheetUtil.unpackTarget(value.target);
		const modifiers = this._ui.comp.state.modifiers.filter(it => [value.target, group].includes(it.entity.target));

		this._wrpModifiers.vee.empty();
		if (!modifiers.length) veT`<div class="ve-muted ve-italic">None</div>`.vee.appendTo(this._wrpModifiers);

		modifiers
			.forEach(({id, entity}) => {
				const cbActive = veT`<input type="checkbox" class="ve-mr-2" title="Active" aria-label="Active">`
					.vee.onn("change", () => this._ui.comp.updateCollectionItem("modifiers", id, {isActive: cbActive.checked}));
				cbActive.checked = entity.isActive;

				const btnDelete = veT`<button class="ve-btn ve-btn-xxs ve-btn-danger ve-ml-2" title="Delete" aria-label="Delete"><span class="glyphicon glyphicon-trash"></span></button>`
					.vee.onn("click", () => this._ui.comp.removeCollectionItem("modifiers", id));

				const ptScope = entity.target === value.target ? "" : `<span class="ve-muted ve-ml-1">(${CharacterSheetUtil.getGroupDisplayAll(group)})</span>`;

				veT`<div class="ve-charsheet__row ve-split-v-center ve-bb-1p">
					<label class="ve-flex-v-center ve-mb-0 ve-min-w-0 ${entity.isActive ? "" : "ve-muted"}">
						${cbActive}
						<div class="ve-bold ve-mr-2 ve-no-shrink">${CharacterSheetUiValue.getModifierDisplay(entity).qq()}</div>
						${CharacterSheetUiUtil.getDispModifierReason(entity)}${ptScope}
					</label>
					${btnDelete}
				</div>`
					.vee.appendTo(this._wrpModifiers);
			});
	}
}

export class CharacterSheetUiValue {
	static getModifierDisplay ({mode, value}) {
		return mode === MODIFIER_MODE__SET ? `Set to ${value}` : UiUtil.intToBonus(value);
	}

	static getRollModeText ({rollMode, parts}) {
		if (!rollMode) return null;
		const sources = parts.filter(it => !it.isDisabled && it.rollMode === rollMode).map(it => it.label).unique();
		return `${rollMode > 0 ? "Advantage" : "Disadvantage"} (${sources.join(", ")})`;
	}

	static getTitle (value) {
		const ptBase = `Base: ${value.base}`;
		const ptRollMode = this.getRollModeText(value);
		if (!value.isModified) return [`${ptBase}. Click to modify.`, ptRollMode].filter(Boolean).join("\n");
		return [
			ptBase,
			ptRollMode,
			...value.modifiers.map(it => {
				const reason = CharacterSheetUtil.getModifierReason(it);
				return `${this.getModifierDisplay(it)}${reason ? ` (${reason})` : ""}`;
			}),
		]
			.filter(Boolean)
			.join("\n");
	}

	static getEle ({ui, name, fnGetValue, fnFormat = null, clazz = ""}) {
		const btn = veT`<button class="ve-charsheet__value ${clazz}"></button>`
			.vee.onn("click", () => new _CharacterSheetUiValueModal({ui, name, fnGetValue}).show());

		const update = ctx => {
			const value = fnGetValue(ctx);
			btn.vee.toggle(!!value);
			if (!value) return;

			const text = `${fnFormat ? fnFormat(value.total) : value.total}${value.isModified ? "*" : ""}`;
			const textRollMode = value.rollMode ? (value.rollMode > 0 ? "Adv" : "Dis") : null;
			const title = this.getTitle(value);
			btn
				.vee.txt(text)
				.vee.attr("title", title)
				.vee.attr("aria-label", `${text ? `${name}: ${text}` : `Modify ${name}, currently ${value.total}`}${textRollMode ? `, ${this.getRollModeText(value)}` : ""}`)
				.vee.toggleClass("ve-charsheet__value--modified", value.isModified);
			if (textRollMode) veT`<span class="ve-charsheet__roll-mode ve-ml-1">${textRollMode}</span>`.vee.appendTo(btn);
		};

		return {ele: btn, update};
	}
}
