import {CharacterSheetStartingEquipment} from "../../../js/charactersheet/charactersheet-startingequipment.js";
import {getBackground, getClass, getItemByUid, pLoadTestData} from "./charactersheet-test-util.js";
import {CharacterSheetComponent} from "../../../js/charactersheet/charactersheet-component.js";
import {CharacterSheetManager} from "../../../js/charactersheet/charactersheet-manager.js";

beforeAll(async () => pLoadTestData());

const pGetItems = opts => CharacterSheetStartingEquipment.pGetItems({fnGetItem: getItemByUid, choices: {}, ...opts});

const getQuantities = inventory => inventory.mergeMap(it => ({[it.name]: it.quantity}));

describe("Options", () => {
	it("Lists class groups", () => {
		const options = CharacterSheetStartingEquipment.getOptions(getClass("Cleric").startingEquipment);
		expect(options.map(it => it.groups.map(it => it.key))).toEqual([["A", "B"]]);
	});

	it("Lists background groups", () => {
		const options = CharacterSheetStartingEquipment.getOptions(getBackground("Acolyte").startingEquipment);
		expect(options.map(it => it.groups.map(it => it.key))).toEqual([["A", "B"]]);
	});

	it("Includes always-granted items in every option", () => {
		const options = CharacterSheetStartingEquipment.getOptions([{"_": ["dagger|phb"]}, {"a": ["mace|phb"], "b": ["club|phb"]}]);
		expect(options).toEqual([
			{ixBlock: 0, groups: [{key: "_", items: ["dagger|phb"]}]},
			{ixBlock: 1, groups: [{key: "a", items: ["mace|phb"]}, {key: "b", items: ["club|phb"]}]},
		]);
	});

	it("Handles missing starting equipment", () => {
		expect(CharacterSheetStartingEquipment.getOptions(undefined)).toEqual([]);
	});
});

describe("Items", () => {
	it("Expands packs and keeps coins", async () => {
		const [{groups}] = CharacterSheetStartingEquipment.getOptions(getClass("Cleric").startingEquipment);
		const {inventory, cp} = await pGetItems({items: groups[0].items});
		expect(getQuantities(inventory)).toMatchObject({"Chain Shirt": 1, "Shield": 1, "Mace": 1, "Rations": 7, "Robe": 1});
		expect(inventory.some(it => it.name === "Priest's Pack")).toBe(false);
		expect(inventory.find(it => it.name === "Mace").ref).toEqual({page: "items.html", source: "XPHB", hash: "mace_xphb", name: "Mace"});
		expect(cp).toBe(700);
	});

	it("Equips weapons, armor, and shields", async () => {
		const [{groups}] = CharacterSheetStartingEquipment.getOptions(getClass("Cleric").startingEquipment);
		const {inventory} = await pGetItems({items: groups[0].items});
		expect(inventory.filter(it => it.isEquipped).map(it => it.name)).toEqual(["Chain Shirt", "Shield", "Mace"]);
	});

	it("Handles each item format", async () => {
		const {inventory, cp} = await pGetItems({items: [
			"dagger|xphb",
			{item: "parchment|xphb", quantity: 10},
			{item: "book|xphb", displayName: "Book (Prayers)"},
			{item: "pouch|phb", containsValue: 1500},
			{special: "sticks of incense", quantity: 5},
			{special: "purse", containsValue: 200},
			{value: 50},
		]});
		expect(getQuantities(inventory)).toEqual({"Dagger": 1, "Parchment": 10, "Book": 1, "Pouch": 1, "Sticks of Incense": 5, "Purse": 1});
		expect(inventory.find(it => it.name === "Purse").ref).toBe(null);
		expect(cp).toBe(1750);
	});

	it("Merges repeated items", async () => {
		const {inventory} = await pGetItems({items: ["dagger|xphb", {item: "dagger|xphb", quantity: 2}]});
		expect(getQuantities(inventory)).toEqual({"Dagger": 3});
	});

	it("Uses choices for equipment types", async () => {
		const items = [{equipmentType: "toolArtisan"}, {equipmentTypes: ["instrumentMusical", "toolArtisan"]}];
		expect(getQuantities((await pGetItems({items, choices: {0: "smith's tools|xphb"}})).inventory)).toEqual({"Smith's Tools": 1, "Musical Instrument or Artisan's Tools": 1});
	});

	it("Keeps the name of items which cannot be found", async () => {
		const {inventory} = await pGetItems({items: [{item: "odd blade|mybrew"}]});
		expect(inventory).toEqual([expect.objectContaining({ref: null, name: "Odd Blade", quantity: 1})]);
	});

	it("Converts copper to coins", () => {
		expect(CharacterSheetStartingEquipment.getCoins(1753)).toEqual({gp: 17, sp: 5, cp: 3});
	});
});

describe("Replacing starting equipment", () => {
	const getEntity = (name, rest = {}) => ({ref: {hash: name.toLowerCase()}, name, text: "", quantity: 1, isEquipped: false, isAttuned: false, ...rest});
	const origin = "background";

	const doReplace = (comp, {names = [], cp = 0, ...record} = {}) => CharacterSheetStartingEquipment.doReplace({
		comp,
		origin,
		inventory: names.map(name => typeof name === "string" ? getEntity(name) : name),
		cp,
		record,
	});
	const getItems = comp => comp.state.inventory.map(({entity}) => [entity.name, entity.quantity]);

	it("Replaces the previous items and coins", () => {
		const comp = new CharacterSheetComponent();
		doReplace(comp, {names: ["Book", "Robe"], cp: 800});
		expect([getItems(comp), comp.state.gp]).toEqual([[["Book", 1], ["Robe", 1]], 8]);
		doReplace(comp, {cp: 5000});
		expect([getItems(comp), comp.state.gp]).toEqual([[], 50]);
	});

	it("Does not add anything twice", () => {
		const comp = new CharacterSheetComponent();
		[1, 2, 3].forEach(() => doReplace(comp, {names: ["Book"], cp: 1253}));
		expect([getItems(comp), comp.state.gp, comp.state.sp, comp.state.cp]).toEqual([[["Book", 1]], 12, 5, 3]);
	});

	it("Keeps other items, and those of other origins", () => {
		const comp = new CharacterSheetComponent();
		comp.addCollectionItem("inventory", getEntity("Book", {quantity: 4}));
		CharacterSheetStartingEquipment.doReplace({comp, origin: "class", inventory: [getEntity("Mace")], cp: 700, record: {}});
		doReplace(comp, {names: ["Book"], cp: 800});
		doReplace(comp, {names: ["Robe"], cp: 100});
		expect([getItems(comp), comp.state.gp]).toEqual([[["Book", 4], ["Mace", 1], ["Robe", 1]], 8]);
	});

	it("Accounts for coins which have been spent", () => {
		const comp = new CharacterSheetComponent();
		doReplace(comp, {cp: 1500});
		comp.state.gp = 10;
		doReplace(comp, {cp: 5000});
		expect(comp.state.gp).toBe(45);
		comp.state.gp = 2;
		doReplace(comp, {cp: 0});
		expect(comp.state.gp).toBe(0);
	});

	it("Keeps the state of items which stay, and removes modifiers of those which do not", () => {
		const comp = new CharacterSheetComponent();
		doReplace(comp, {names: ["Mace", "Spear"]});
		const [mace, spear] = comp.state.inventory.map(it => it.id);
		comp.updateCollectionItem("inventory", mace, {isEquipped: true});
		[mace, spear].forEach(id => comp.addCollectionItem("modifiers", {target: `weaponAttack:${id}`, mode: "bonus", value: 1, note: "", isActive: true}));
		doReplace(comp, {names: ["Mace"]});
		expect(comp.state.inventory.map(it => [it.id, it.entity.isEquipped])).toEqual([[mace, true]]);
		expect(comp.state.modifiers.map(it => it.entity.target)).toEqual([`weaponAttack:${mace}`]);
	});

	it("Remembers the options, and removes everything", () => {
		const comp = new CharacterSheetComponent();
		doReplace(comp, {names: ["Book"], cp: 800, hash: "acolyte_xphb", options: {0: "A"}, choices: {}});
		expect(CharacterSheetStartingEquipment.getRecord({state: comp.state, origin})).toMatchObject({hash: "acolyte_xphb", options: {0: "A"}});
		CharacterSheetStartingEquipment.doRemove({comp, origin});
		expect([getItems(comp), comp.state.gp, comp.state.startingEquipmentAdded]).toEqual([[], 0, {}]);
	});

	it("Has no record for equipment added by earlier versions", () => {
		const comp = new CharacterSheetComponent();
		comp.state.startingEquipmentAdded = {background: true};
		expect(CharacterSheetStartingEquipment.getRecord({state: comp.state, origin})).toBe(null);
		doReplace(comp, {names: ["Book"]});
		expect(getItems(comp)).toEqual([["Book", 1]]);
		expect(CharacterSheetStartingEquipment.getRecord({state: comp.state, origin})).not.toBe(null);
	});

	it("Survives an export", async () => {
		const manager = new CharacterSheetManager({storage: {pGet: async () => null, pSet: async () => {}}});
		await manager.pInit();
		const id = await manager.pCreate();
		const ref = {page: "items.html", source: "XPHB", hash: "book_xphb", name: "Book"};
		doReplace(manager.activeComponent, {names: [getEntity("Book", {ref})], cp: 800, hash: "acolyte_xphb", options: {0: "A"}, choices: {"0:A:1": "x|y"}});
		await manager.pImport(manager.getExport(id));
		doReplace(manager.activeComponent, {cp: 5000});
		expect([getItems(manager.activeComponent), manager.activeComponent.state.gp]).toEqual([[], 50]);
	});
});
