import {CharacterSheetStartingEquipment} from "../../../js/charactersheet/charactersheet-startingequipment.js";
import {getBackground, getClass, getItemByUid, pLoadTestData} from "./charactersheet-test-util.js";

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
