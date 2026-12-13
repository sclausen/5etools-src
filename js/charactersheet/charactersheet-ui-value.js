import {AC_FORMULAS, MODIFIER_MODE__BONUS, MODIFIER_MODE__SET} from "./charactersheet-consts.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

class _CharacterSheetUiValueModal {
	static _GROUP_TO_DISPLAY_ALL = {
		"save": "All Saving Throws",
		"skill": "All Skills",
		"weaponAttack": "All Weapon Attacks",
		"weaponDamage": "All Weapon Damage",
		"spellDc": "All Spell Save DCs",
		"spellAttack": "All Spell Attacks",
	};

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

	_getStgAdd (value) {
		const {group, key} = CharacterSheetUtil.unpackTarget(value.target);
		const displayAll = key != null ? this.constructor._GROUP_TO_DISPLAY_ALL[group] : null;

		const selMode = veT`<select class="ve-form-control ve-input-xs ve-mr-1" aria-label="Modifier type">
			<option value="${MODIFIER_MODE__BONUS}">Bonus/Penalty</option>
			<option value="${MODIFIER_MODE__SET}">Set to</option>
		</select>`;
		const iptValue = veT`<input class="ve-form-control ve-input-xs ve-text-right ve-mr-1 ve-w-60p ve-no-shrink" placeholder="+1" aria-label="Modifier value">`;
		const iptNote = veT`<input class="ve-form-control ve-input-xs ve-mr-1" placeholder="Note, e.g. Longstrider" aria-label="Modifier note">`;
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
				},
			);

			iptValue.vee.val("");
			iptNote.vee.val("");
			iptValue.focus();
		};

		[iptValue, iptNote].forEach(ipt => ipt.vee.onn("keydown", evt => {
			if (evt.key === "Enter") doAdd();
		}));

		const btnAdd = veT`<button class="ve-btn ve-btn-xs ve-btn-primary ve-no-shrink">Add</button>`
			.vee.onn("click", () => doAdd());

		return veT`<div class="ve-charsheet__modifier-add ve-flex-v-center">${selMode}${iptValue}${iptNote}${selScope}${btnAdd}</div>`;
	}

	_update (ctx) {
		const value = this._fnGetValue(ctx);
		if (!value) return;

		this._wrpParts.vee.empty();
		value.parts.forEach(({label, value}, i) => {
			veT`<div class="ve-charsheet__row ve-split-v-center ve-bb-1p">
				<div>${`${label}`.qq()}</div>
				<div>${i ? UiUtil.intToBonus(value) : value}</div>
			</div>`
				.vee.appendTo(this._wrpParts);
		});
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

				const ptScope = entity.target === value.target ? "" : ` <span class="ve-muted">(${this.constructor._GROUP_TO_DISPLAY_ALL[group]})</span>`;

				veT`<div class="ve-charsheet__row ve-split-v-center ve-bb-1p">
					<label class="ve-flex-v-center ve-mb-0 ve-min-w-0 ${entity.isActive ? "" : "ve-muted"}">
						${cbActive}
						<div class="ve-bold ve-mr-2 ve-no-shrink">${CharacterSheetUiValue.getModifierDisplay(entity).qq()}</div>
						<div>${entity.note.qq()}${ptScope}</div>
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

	static getTitle (value) {
		const ptBase = `Base: ${value.base}`;
		if (!value.isModified) return `${ptBase}. Click to modify.`;
		return [
			ptBase,
			...value.modifiers.map(it => `${this.getModifierDisplay(it)}${it.note ? ` (${it.note})` : ""}`),
		]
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
			const title = this.getTitle(value);
			btn
				.vee.txt(text)
				.vee.attr("title", title)
				.vee.attr("aria-label", `${name}: ${text}`)
				.vee.toggleClass("ve-charsheet__value--modified", value.isModified);
		};

		return {ele: btn, update};
	}
}
