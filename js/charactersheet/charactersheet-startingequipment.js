import {CharacterSheetUtil} from "./charactersheet-util.js";

export class CharacterSheetStartingEquipment {
	static _EQUIPMENT_TYPE_TO_DISPLAY = {
		"instrumentMusical": "Musical Instrument",
		"setGaming": "Gaming Set",
		"toolArtisan": "Artisan's Tools",
		"weaponSimple": "Simple Weapon",
		"weaponSimpleMelee": "Simple Melee Weapon",
		"weaponMartial": "Martial Weapon",
		"weaponMartialMelee": "Martial Melee Weapon",
		"focusSpellcastingArcane": "Arcane Focus",
		"focusSpellcastingDruidic": "Druidic Focus",
		"focusSpellcastingHoly": "Holy Symbol",
	};

	static getOptions (startingEquipment) {
		const blocks = startingEquipment instanceof Array
			? startingEquipment
			: startingEquipment?.defaultData || [];

		return blocks
			.map((block, ixBlock) => ({
				ixBlock,
				groups: Object.entries(block).map(([key, items]) => ({key, items})),
			}));
	}

	static getEquipmentTypes (item) {
		return item?.equipmentTypes || (item?.equipmentType ? [item.equipmentType] : null);
	}

	static getEquipmentTypesDisplay (equipmentTypes) {
		return equipmentTypes
			.map(it => this._EQUIPMENT_TYPE_TO_DISPLAY[it] || it.toTitleCase())
			.joinConjunct(", ", " or ");
	}

	static getCoins (cp) {
		return {gp: Math.floor(cp / 100), sp: Math.floor((cp % 100) / 10), cp: cp % 10};
	}

	/* -------------------------------------------- */

	static getRecord ({state, origin}) {
		const record = state.startingEquipmentAdded[origin];
		return typeof record === "object" ? record : null;
	}

	static doReplace ({comp, origin, inventory, cp, record}) {
		const coins = this.getCoins(cp);
		this._doReplaceItems({comp, origin, inventory});
		this._doReplaceCoins({comp, origin, coins});
		comp.setObjectValue("startingEquipmentAdded", origin, {...record, coins});
	}

	static doRemove ({comp, origin}) {
		this._doReplaceItems({comp, origin, inventory: []});
		this._doReplaceCoins({comp, origin, coins: this.getCoins(0)});
		comp.setObjectValue("startingEquipmentAdded", origin, null);
	}

	static _doReplaceItems ({comp, origin, inventory}) {
		const isSame = (a, b) => a.name === b.name && a.ref?.hash === b.ref?.hash;
		const itemsPrev = comp.state.inventory.filter(({entity}) => entity.startingOrigin === origin);

		itemsPrev
			.filter(({entity}) => !inventory.some(it => isSame(it, entity)))
			.forEach(({id}) => comp.removeCollectionItem("inventory", id));

		inventory
			.forEach(entity => {
				const prev = itemsPrev.find(it => isSame(it.entity, entity));
				if (prev) comp.updateCollectionItem("inventory", prev.id, {quantity: entity.quantity});
				else comp.addCollectionItem("inventory", {...entity, startingOrigin: origin});
			});
	}

	static _doReplaceCoins ({comp, origin, coins}) {
		const coinsPrev = this.getRecord({state: comp.state, origin})?.coins || {};
		comp.assign(
			Object.entries(coins)
				.mergeMap(([coin, count]) => ({[coin]: Math.max(0, comp.state[coin] - (coinsPrev[coin] || 0) + count)})),
		);
	}

	/* -------------------------------------------- */

	static async pGetItems ({items, fnGetItem, choices}) {
		const inventory = [];
		let cp = 0;

		const doAdd = entity => {
			const existing = inventory.find(it => it.name === entity.name && it.ref?.hash === entity.ref?.hash);
			if (existing) return existing.quantity += entity.quantity;
			inventory.push(entity);
		};

		for (let i = 0; i < items.length; ++i) {
			const item = typeof items[i] === "string" ? {item: items[i]} : items[i];
			cp += (item.value || 0) + (item.containsValue || 0);

			const equipmentTypes = this.getEquipmentTypes(item);
			const uid = equipmentTypes ? choices[i] : item.item;

			(await this.pGetEntities({
				uid,
				name: item.special || (equipmentTypes ? this.getEquipmentTypesDisplay(equipmentTypes) : null),
				quantity: item.quantity || 1,
				isEquipArms: true,
				fnGetItem,
			}))
				.forEach(doAdd);
		}

		return {inventory, cp};
	}

	static async pGetEntities ({uid, name = null, quantity = 1, isEquipArms = false, fnGetItem}) {
		if (!uid) return name ? [this.getEntityCustom({name: name.toTitleCase(), quantity})] : [];

		const ent = await fnGetItem(uid);
		if (!ent) return [this.getEntityCustom({name: uid.split("|")[0].toTitleCase(), quantity})];
		return this.pGetEntitiesFromItem({ent, quantity, isEquipArms, fnGetItem});
	}

	static async pGetEntitiesFromItem ({ent, quantity = 1, isEquipArms = false, fnGetItem}) {
		if (!ent.packContents?.length) return [this._getEntity({ent, quantity, isEquipArms})];

		return (await ent.packContents
			.pSerialAwaitMap(content => this.pGetEntities({
				uid: typeof content === "string" ? content : content.item,
				name: content.special,
				quantity: (content.quantity || 1) * quantity,
				fnGetItem,
			})))
			.flat();
	}

	static _isArms (ent) {
		return !!ent.weaponCategory
			|| !!ent.armor
			|| (!!ent.type && DataUtil.itemType.unpackUid(ent.type).abbreviation === Parser.ITM_TYP_ABV__SHIELD);
	}

	static _getEntity ({ent, quantity, isEquipArms}) {
		return {
			ref: CharacterSheetUtil.getRef({page: UrlUtil.PG_ITEMS, ent}),
			name: ent.name,
			text: "",
			quantity,
			isEquipped: isEquipArms && this._isArms(ent),
			isAttuned: false,
		};
	}

	static getEntityCustom ({name, text = "", quantity = 1}) {
		return {ref: null, name, text, quantity, isEquipped: false, isAttuned: false};
	}
}
