import {CharacterSheetStartingEquipment} from "./charactersheet-startingequipment.js";
import {CharacterSheetUiModuleBase, CharacterSheetUiUtil} from "./charactersheet-ui-util.js";

export class CharacterSheetBuilderEquipment extends CharacterSheetUiModuleBase {
	static _KEY_ALWAYS = "_";

	constructor ({ui, origin, fnGetRef, fnGetStartingEquipment}) {
		super({ui});
		this._origin = origin;
		this._fnGetRef = fnGetRef;
		this._fnGetStartingEquipment = fnGetStartingEquipment;

		this._options = [];
		this._ixBlockToKey = {};
		this._choices = {};
		this._isAdding = false;
	}

	render (parent) {
		this._wrp = veT`<div></div>`.vee.appendTo(parent);
	}

	update ({resolved, state}) {
		const startingEquipment = this._fnGetStartingEquipment(resolved);
		const hash = this._fnGetRef(state)?.hash;
		const record = CharacterSheetStartingEquipment.getRecord({state, origin: this._origin});

		this._doIfChanged({
			ident: "options",
			data: [startingEquipment, hash, record],
			fn: () => {
				const isCurrent = !!record && record.hash === hash;
				this._options = CharacterSheetStartingEquipment.getOptions(startingEquipment);
				this._ixBlockToKey = {
					...this._options.mergeMap(({ixBlock, groups}) => ({[ixBlock]: groups[0]?.key})),
					...isCurrent ? record.options : {},
				};
				this._choices = isCurrent ? {...record.choices} : {};
				this._doRender({record, isCurrent});
			},
		});
	}

	_doRender ({record, isCurrent}) {
		this._wrp.vee.empty();
		if (!this._options.length && !record) return;

		const btnAdd = this._options.length
			? veT`<button class="ve-btn ve-btn-xs ve-btn-primary ve-mr-2">${record ? "Replace" : "Add"} Starting Equipment</button>`
				.vee.onn("click", () => this._pHandleClick_add())
			: null;
		const btnRemove = record
			? veT`<button class="ve-btn ve-btn-xs ve-btn-danger ve-mr-2" title="Remove this starting equipment and its coins from the inventory">Remove</button>`
				.vee.onn("click", () => CharacterSheetStartingEquipment.doRemove({comp: this._comp, origin: this._origin}))
			: null;
		const ptStatus = record
			? CharacterSheetUiUtil.getMuted(isCurrent ? "In the inventory" : "The inventory contains the equipment of your previous choice")
			: null;

		const eles = this._options.map(option => this._getEleBlock(option));
		CharacterSheetUiUtil.getField({
			title: "Starting Equipment",
			clazz: "ve-mb-3",
			body: veT`<div>${eles}<div class="ve-flex-v-center ve-flex-wrap ve-mt-2">${btnAdd}${btnRemove}${ptStatus}</div></div>`,
		})
			.vee.appendTo(this._wrp);
	}

	_getEleBlock ({ixBlock, groups}) {
		const name = `charsheet-equipment-${this._origin}-${ixBlock}`;
		const rows = groups
			.map(({key, items}) => {
				const dispItems = veT`<div class="ve-flex-v-center ve-flex-wrap ve-min-w-0"></div>`;
				items.forEach((item, ixItem) => {
					veT`<span class="ve-flex-v-center ve-min-w-0 ve-mr-1">${this._getEleItem({item, ident: `${ixBlock}:${key}:${ixItem}`})}${ixItem < items.length - 1 ? "," : ""}</span>`
						.vee.appendTo(dispItems);
				});
				if (key === this.constructor._KEY_ALWAYS) return dispItems;

				const ipt = veT`<input type="radio" name="${name}" class="ve-no-shrink ve-mr-2" aria-label="Option ${key.toUpperCase()}">`
					.vee.onn("change", () => this._ixBlockToKey[ixBlock] = key);
				ipt.checked = this._ixBlockToKey[ixBlock] === key;
				return veT`<label class="ve-flex-v-center ve-mb-1">${ipt}<b class="ve-mr-2">${key.toUpperCase()}</b>${dispItems}</label>`;
			});
		return veT`<div class="ve-mb-1">${rows}</div>`;
	}

	_getEleItem ({item, ident}) {
		const equipmentTypes = CharacterSheetStartingEquipment.getEquipmentTypes(item);
		if (!equipmentTypes) return this._getItemDisplay(item).qq();

		const items = equipmentTypes.flatMap(it => this._ui.dataManager.getItemsByEquipmentType(it));
		const display = CharacterSheetStartingEquipment.getEquipmentTypesDisplay(equipmentTypes);
		const sel = veT`<select class="ve-form-control ve-input-xs ve-w-initial ve-max-w-100 ve-min-w-0" aria-label="${display.qq()}">
			<option value="">${display.qq()}</option>
			${items.map(it => `<option value="${`${it.name}|${it.source}`.toLowerCase().qq()}">${it.name.qq()}</option>`)}
		</select>`
			.vee.val(this._choices[ident] || "")
			.vee.onn("change", () => this._choices[ident] = sel.vee.val());
		return sel;
	}

	_getItemDisplay (item) {
		if (typeof item === "string") return item.split("|")[0].toTitleCase();

		const coins = (item.value || 0) + (item.containsValue || 0);
		const ptCoins = coins ? Parser.getDisplayCurrency(CurrencyUtil.doSimplifyCoins({cp: coins})) : "";
		const name = item.displayName || item.special || item.item?.split("|")[0].toTitleCase();
		if (!name) return ptCoins;
		return `${item.quantity > 1 ? `${item.quantity} x ` : ""}${name}${ptCoins ? ` (${ptCoins})` : ""}`;
	}

	async _pHandleClick_add () {
		if (this._isAdding) return;
		this._isAdding = true;

		try {
			await this._pDoAdd();
		} finally {
			this._isAdding = false;
		}
	}

	async _pDoAdd () {
		const comp = this._comp;
		const origin = this._origin;

		if (
			comp.state.startingEquipmentAdded[origin]
			&& !CharacterSheetStartingEquipment.getRecord({state: comp.state, origin})
			&& !await InputUiUtil.pGetUserBoolean({
				title: "Add Starting Equipment",
				htmlDescription: "This character's starting equipment was added before it could be replaced automatically. Those items and coins will stay, so remove them by hand. Add the new equipment?",
				textYes: "Add",
				textNo: "Cancel",
			})
		) return;

		const record = {
			hash: this._fnGetRef(comp.state)?.hash,
			options: {...this._ixBlockToKey},
			choices: {...this._choices},
		};
		const itemMetas = this._options
			.flatMap(({ixBlock, groups}) => groups
				.filter(({key}) => key === this.constructor._KEY_ALWAYS || key === record.options[ixBlock])
				.map(({key, items}) => items.map((item, ixItem) => ({item, choice: record.choices[`${ixBlock}:${key}:${ixItem}`]}))))
			.flat();

		const {inventory, cp} = await CharacterSheetStartingEquipment.pGetItems({
			items: itemMetas.map(it => it.item),
			fnGetItem: uid => this._ui.dataManager.pGetByUid(UrlUtil.PG_ITEMS, uid),
			choices: itemMetas.map(it => it.choice),
		});

		CharacterSheetStartingEquipment.doReplace({comp, origin, inventory, cp, record});
	}
}
