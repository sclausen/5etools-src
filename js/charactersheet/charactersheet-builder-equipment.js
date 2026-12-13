import {CharacterSheetStartingEquipment} from "./charactersheet-startingequipment.js";
import {CharacterSheetUiModuleBase, CharacterSheetUiUtil} from "./charactersheet-ui-util.js";
import {CharacterSheetUiTabInventory} from "./charactersheet-ui-tab-inventory.js";

export class CharacterSheetBuilderEquipment extends CharacterSheetUiModuleBase {
	static _KEY_ALWAYS = "_";

	constructor ({ui, origin, fnGetStartingEquipment}) {
		super({ui});
		this._origin = origin;
		this._fnGetStartingEquipment = fnGetStartingEquipment;

		this._options = [];
		this._ixBlockToKey = {};
		this._choices = {};
	}

	render (parent) {
		this._wrp = veT`<div></div>`.vee.appendTo(parent);
	}

	update ({resolved, state}) {
		const startingEquipment = this._fnGetStartingEquipment(resolved);

		this._doIfChanged({
			ident: "options",
			data: startingEquipment,
			fn: () => {
				this._options = CharacterSheetStartingEquipment.getOptions(startingEquipment);
				this._ixBlockToKey = this._options.mergeMap(({ixBlock, groups}) => ({[ixBlock]: groups[0]?.key}));
				this._choices = {};
				this._doRender();
			},
		});

		this._dispAdded?.vee.toggle(!!state.startingEquipmentAdded[this._origin]);
	}

	_doRender () {
		this._wrp.vee.empty();
		this._dispAdded = null;
		if (!this._options.length) return;

		const btnAdd = veT`<button class="ve-btn ve-btn-xs ve-btn-primary ve-mr-2">Add Starting Equipment</button>`
			.vee.onn("click", () => this._pHandleClick_add());
		this._dispAdded = veT`<span class="ve-muted ve-italic">Already added to the inventory</span>`;

		const eles = this._options.map(option => this._getEleBlock(option));
		CharacterSheetUiUtil.getField({
			title: "Starting Equipment",
			clazz: "ve-mb-3",
			body: veT`<div>${eles}<div class="ve-flex-v-center ve-mt-2">${btnAdd}${this._dispAdded}</div></div>`,
		})
			.vee.appendTo(this._wrp);
	}

	_getEleBlock ({ixBlock, groups}) {
		const name = `charsheet-equipment-${this._origin}-${ixBlock}`;
		const rows = groups
			.map(({key, items}) => {
				const dispItems = veT`<div class="ve-flex-v-center ve-flex-wrap"></div>`;
				items.forEach((item, ixItem) => {
					veT`<span class="ve-mr-1">${this._getEleItem({item, ident: `${ixBlock}:${key}:${ixItem}`})}${ixItem < items.length - 1 ? "," : ""}</span>`
						.vee.appendTo(dispItems);
				});
				if (key === this.constructor._KEY_ALWAYS) return dispItems;

				const ipt = veT`<input type="radio" name="${name}" class="ve-mr-2" aria-label="Option ${key.toUpperCase()}">`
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
		const sel = veT`<select class="ve-form-control ve-input-xs ve-w-200p" aria-label="${display.qq()}">
			<option value="">${display.qq()}</option>
			${items.map(it => `<option value="${`${it.name}|${it.source}`.toLowerCase().qq()}">${it.name.qq()}</option>`)}
		</select>`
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
		const comp = this._comp;

		if (
			comp.state.startingEquipmentAdded[this._origin]
			&& !await InputUiUtil.pGetUserBoolean({
				title: "Add Starting Equipment",
				htmlDescription: "Starting equipment has already been added. Add it again?",
				textYes: "Add",
				textNo: "Cancel",
			})
		) return;

		for (const {ixBlock, groups} of this._options) {
			for (const {key, items} of groups) {
				if (key !== this.constructor._KEY_ALWAYS && key !== this._ixBlockToKey[ixBlock]) continue;

				const {inventory, cp} = await CharacterSheetStartingEquipment.pGetItems({
					items,
					fnGetItem: uid => this._ui.dataManager.pGetByUid(UrlUtil.PG_ITEMS, uid),
					choices: items.mergeMap((_, ixItem) => ({[ixItem]: this._choices[`${ixBlock}:${key}:${ixItem}`]})),
				});

				inventory.forEach(entity => CharacterSheetUiTabInventory.doAddItem({comp, entity}));
				Object.entries(CharacterSheetStartingEquipment.getCoins(cp))
					.filter(([, count]) => count)
					.forEach(([coin, count]) => comp.state[coin] += count);
			}
		}

		comp.setObjectValue("startingEquipmentAdded", this._origin, true);
	}
}
