import {CharacterSheetStartingEquipment} from "./charactersheet-startingequipment.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";
import {CharacterSheetUiModuleBase, CharacterSheetUiUtil} from "./charactersheet-ui-util.js";

export class CharacterSheetUiTabInventory extends CharacterSheetUiModuleBase {
	static NAME = "Inventory";

	render (parent) {
		this._dispItems = veT`<div></div>`;
		this._dispSummary = veT`<div></div>`;

		const iptsCoins = Parser.COIN_ABVS
			.map(coin => {
				const ipt = ComponentUiUtil.getIptInt(this._comp, coin, 0, {min: 0, fallbackOnNaN: 0})
					.vee.addClass("ve-text-center")
					.vee.removeClass("ve-text-right")
					.vee.attr("aria-label", Parser.coinAbvToFull(coin));
				return veT`<label class="ve-flex-col ve-text-center ve-grow ve-mb-0 ve-mx-1"><div class="ve-muted ve-small">${coin.toUpperCase()}</div>${ipt}</label>`;
			});

		const btnAddItem = CharacterSheetUiUtil.getBtnAdd({title: "Add Item", text: "Item", fnClick: () => this._pHandleClick_addItem()})
			.vee.addClass("ve-mr-1");
		const btnAddCustom = CharacterSheetUiUtil.getBtnAdd({title: "Add Custom Item", text: "Custom", fnClick: () => this._pHandleClick_addCustom()});

		const fieldEquipment = CharacterSheetUiUtil.getField({
			title: "Equipment",
			body: this._dispItems,
			clazz: "ve-charsheet__field--grow ve-mb-2",
			clazzBody: "ve-h-100 ve-overflow-y-auto",
			controls: veT`<div class="ve-flex-v-center">${btnAddItem}${btnAddCustom}</div>`,
		});

		veT`<div class="ve-flex-col ve-h-100 ve-min-h-0">
			${fieldEquipment}
			<div class="ve-charsheet__columns ve-no-shrink">
				${CharacterSheetUiUtil.getField({title: "Attunement & Weight", body: this._dispSummary})}
				${CharacterSheetUiUtil.getField({title: "Coins", body: veT`<div class="ve-flex">${iptsCoins}</div>`})}
			</div>
		</div>`
			.vee.appendTo(parent);
	}

	async _pHandleClick_addItem () {
		const refs = await this._ui.pickers.pGetUserItems();
		for (const ref of refs) {
			const ent = await this._ui.dataManager.pGetByRef(ref);
			if (!ent) continue;
			(await CharacterSheetStartingEquipment.pGetEntitiesFromItem({ent, fnGetItem: uid => this._ui.dataManager.pGetByUid(UrlUtil.PG_ITEMS, uid)}))
				.forEach(entity => this.constructor.doAddItem({comp: this._comp, entity}));
		}
	}

	static doAddItem ({comp, entity}) {
		const existing = comp.state.inventory
			.find(it => entity.ref && it.entity.ref?.hash === entity.ref.hash && !it.entity.isEquipped && !it.entity.isAttuned && !it.entity.startingOrigin);
		if (existing) return comp.updateCollectionItem("inventory", existing.id, {quantity: existing.entity.quantity + entity.quantity});
		comp.addCollectionItem("inventory", entity);
	}

	async _pHandleClick_addCustom () {
		const name = await InputUiUtil.pGetUserString({title: "Item Name"});
		if (!name?.trim()) return;
		const text = await InputUiUtil.pGetUserText({title: `Description of ${name.trim()}`});
		if (text == null) return;
		this._comp.addCollectionItem("inventory", CharacterSheetStartingEquipment.getEntityCustom({name: name.trim(), text}));
	}

	/* -------------------------------------------- */

	update (ctx) {
		const {state, derived} = ctx;

		this._doIfChanged({
			ident: "items",
			data: [state.inventory, Object.entries(ctx.resolved.items).map(([id, ent]) => [id, !!ent])],
			fn: () => this._update_items(ctx),
		});

		this._doIfChanged({
			ident: "summary",
			data: [derived.attunement, derived.weight],
			fn: () => this._update_summary(ctx),
		});
	}

	_update_items (ctx) {
		this._dispItems.vee.empty();

		if (!ctx.state.inventory.length) return CharacterSheetUiUtil.getMuted("Empty").vee.appendTo(this._dispItems);

		const rows = ctx.state.inventory
			.toSorted((a, b) => Number(b.entity.isEquipped) - Number(a.entity.isEquipped) || SortUtil.ascSortLower(a.entity.name, b.entity.name))
			.map(({id, entity}) => this._getRow({id, entity, ent: ctx.resolved.items[id]}));

		veT`<table class="ve-charsheet__table ve-w-100 stripe-even-table">
			<thead><tr><th class="ve-w-48p" title="Equipped">Eq.</th><th class="ve-w-48p" title="Attuned">Att.</th><th>Name</th><th>Qty.</th><th>Weight</th><th></th></tr></thead>
			<tbody>${rows}</tbody>
		</table>`
			.vee.appendTo(this._dispItems);
	}

	_getRow ({id, entity, ent}) {
		const name = entity.ref ? CharacterSheetUtil.getRefDisplayName({ref: entity.ref, ent}) : entity.name;
		const getPip = ({prop, title}) => CharacterSheetUiUtil.getPips({
			count: 1,
			spent: entity[prop] ? 1 : 0,
			title,
			fnSet: value => this._comp.updateCollectionItem("inventory", id, {[prop]: !!value}),
		});

		const eleName = entity.ref
			? CharacterSheetUiUtil.getLink({ref: entity.ref, ent})
			: veT`<div><div>${entity.name.qq()}</div><div class="ve-muted ve-small ve-rd__pre-wrap">${(entity.text || "").qq()}</div></div>`;

		const iptQuantity = CharacterSheetUiUtil.getIptInt({
			value: entity.quantity,
			min: 0,
			title: `Quantity of ${name}`,
			clazz: "ve-w-50p",
			fnSet: value => this._comp.updateCollectionItem("inventory", id, {quantity: value}),
		});

		const weight = ent?.weight ? `${Number((ent.weight * entity.quantity).toFixed(2))} lb.` : "-";

		return veT`<tr>
			<td>${getPip({prop: "isEquipped", title: `Equip ${name}`})}</td>
			<td>${ent?.reqAttune || entity.isAttuned ? getPip({prop: "isAttuned", title: `Attune to ${name}`}) : ""}</td>
			<td>${eleName}</td>
			<td>${iptQuantity}</td>
			<td class="ve-no-wrap">${weight}</td>
			<td class="ve-text-right">${CharacterSheetUiUtil.getBtnDelete({title: `Delete ${name}`, fnClick: () => this._comp.removeCollectionItem("inventory", id)})}</td>
		</tr>`;
	}

	_update_summary ({derived: {attunement, weight}}) {
		const getDisplay = ({current, max, unit = ""}) => {
			const text = `${current} / ${max}${unit}`;
			return current > max ? `<span class="ve-charsheet__value--modified" title="Exceeds the maximum">${text}!</span>` : text;
		};

		this._dispSummary
			.vee.empty()
			.vee.appends(CharacterSheetUiUtil.getRow({name: "Attuned", value: getDisplay(attunement)}))
			.vee.appends(CharacterSheetUiUtil.getRow({name: "Carried", value: getDisplay({current: weight.carried, max: weight.max, unit: " lb."})}));
	}
}
