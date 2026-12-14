import "../../../js/parser.js";
import "../../../js/utils.js";
import "../../../js/utils-ui.js";
import {CharacterSheetComponent} from "../../../js/charactersheet/charactersheet-component.js";
import {CharacterSheetManager} from "../../../js/charactersheet/charactersheet-manager.js";
import {SCHEMA_VERSION} from "../../../js/charactersheet/charactersheet-consts.js";

const getStorage = () => ({
	data: null,
	async pGet () { return MiscUtil.copyFast(this.data); },
	async pSet (data) { this.data = MiscUtil.copyFast(data); },
});

let storage;
let manager;

beforeEach(async () => {
	storage = getStorage();
	manager = new CharacterSheetManager({storage});
	await manager.pInit();
});

describe("CharacterSheetManager", () => {
	it("Starts without a character", () => {
		expect(manager.activeId).toBe(null);
		expect(manager.activeComponent).toBe(null);
		expect(manager.getCharacterMetas()).toEqual([]);
	});

	it("Writes pending changes to the character they belong to", async () => {
		const idA = await manager.pCreate();
		manager.activeComponent.state.name = "A";
		const idB = await manager.pCreate();
		manager.activeComponent.state.name = "B";
		await manager.pSetActive(idA);
		await manager.pFlush();
		expect(storage.data.characters[idA].state.name).toBe("A");
		expect(storage.data.characters[idB].state.name).toBe("B");
		expect(storage.data.activeId).toBe(idA);
	});

	it("Restores characters from storage", async () => {
		const id = await manager.pCreate();
		manager.activeComponent.state.name = "A";
		manager.activeComponent.addCollectionItem("inventory", {ref: null, name: "Club", quantity: 1});
		await manager.pFlush();

		const managerNxt = new CharacterSheetManager({storage});
		await managerNxt.pInit();
		expect(managerNxt.activeId).toBe(id);
		expect(managerNxt.activeComponent.state.name).toBe("A");
		expect(managerNxt.activeComponent.state.inventory[0].entity.name).toBe("Club");
	});

	it.each([
		[null],
		[{schemaVersion: SCHEMA_VERSION, character: {state: {name: "A", levels: "x"}}}],
	])("Rejects invalid import %#", async json => {
		await manager.pCreate();
		const before = manager.getCharacterMetas();
		await expect(manager.pImport(json)).rejects.toThrow("Not a valid character sheet file!");
		expect(manager.getCharacterMetas()).toEqual(before);
	});

	it.each([
		["a feat without reference", {feats: [{id: "a", entity: {}}]}],
		["a reference to another page", {levels: [{id: "a", entity: {ref: {page: "evil.html", source: "XPHB", hash: "a", name: "A"}}}]}],
		["unknown conditions", {conditions: ["<img src=x>"]}],
		["markup in a resource", {resources: [{id: "a", entity: {name: "A", max: "<img src=x>", spent: 0, recharge: "none"}}]}],
		["markup in a modifier", {modifiers: [{id: "a", entity: {target: "ac", mode: "set", value: "<img src=x>", note: "", isActive: true}}]}],
		["a modifier source on an unknown page", {modifiers: [{id: "a", entity: {target: "ac", mode: "set", value: 1, note: "", isActive: true, source: {name: "A", ref: {page: "javascript:alert(1)", source: "XPHB", hash: "a", name: "A"}}}}]}],
		...[2.5].map(hp => [`a hit point roll of ${hp}`, {levels: [{id: "a", entity: {ref: {page: "classes.html", source: "XPHB", hash: "a", name: "A"}, hp}}]}]),
		["more than 20 levels", {levels: [...new Array(21)].map((_, i) => ({id: `${i}`, entity: {ref: {page: "classes.html", source: "XPHB", hash: "a", name: "A"}}}))}],
		["markup in starting equipment coins", {startingEquipmentAdded: {class: {coins: {gp: "<img src=x>"}, options: {}, choices: {}}}}],
	])("Rejects %s", async (_, state) => {
		await expect(manager.pImport({schemaVersion: SCHEMA_VERSION, character: {state: {name: "A", levels: [], ...state}}}))
			.rejects.toThrow("Not a valid character sheet file!");
	});

	it("Rejects characters from a newer version", async () => {
		await expect(manager.pImport({schemaVersion: SCHEMA_VERSION + 1, character: {state: {name: "A", levels: []}}}))
			.rejects.toThrow("This character was created with a newer version!");
	});

	it("Imports as a new character", async () => {
		const id = await manager.pCreate();
		manager.activeComponent.state.name = "A";
		const idImported = await manager.pImport(manager.getExport(id));
		expect(idImported).not.toBe(id);
		expect(manager.activeId).toBe(idImported);
		expect(manager.getCharacterMetas().map(it => it.name)).toEqual(["A", "A"]);
	});

	it.each([
		[null],
		[{name: "Unarmored Movement", ref: {page: "classfeature", source: "XPHB", hash: "unarmored%20movement_monk_xphb_2_xphb", name: "Unarmored Movement"}}],
	])("Imports modifiers with source %j", async source => {
		await manager.pImport({schemaVersion: SCHEMA_VERSION, character: {state: {name: "A", levels: [], modifiers: [{id: "a", entity: {target: "speed", mode: "bonus", value: 10, note: "", isActive: true, source}}]}}});
		expect(manager.activeComponent.state.modifiers[0].entity.source).toEqual(source);
	});

	it("Fills in state missing from an import", async () => {
		await manager.pImport({schemaVersion: SCHEMA_VERSION, character: {state: {name: "A", levels: []}}});
		expect(manager.activeComponent.state.acFormula).toBe("standard");
		expect(manager.activeComponent.state.diceMode).toBe("digital");
	});

	it("Duplicates independently", async () => {
		const id = await manager.pCreate();
		manager.activeComponent.state.name = "A";
		await manager.pDuplicate(id);
		manager.activeComponent.state.gp = 5;
		await manager.pFlush();
		expect(storage.data.characters[id].state.gp).toBe(0);
		expect(manager.activeComponent.state.name).toBe("A (Copy)");
	});

	it("Keeps characters which another tab has added", async () => {
		const idOld = await manager.pCreate();
		const managerOther = new CharacterSheetManager({storage});
		await managerOther.pInit();
		const idNew = await managerOther.pCreate();

		await manager.pFlush();
		expect(Object.keys(storage.data.characters)).toEqual([idOld, idNew]);

		manager.activeComponent.state.name = "Old";
		await manager.pFlush();
		expect(Object.keys(storage.data.characters)).toEqual([idOld, idNew]);
		expect(storage.data.characters[idOld].state.name).toBe("Old");
		expect(manager.getCharacterMetas().map(it => it.id)).toEqual([idOld, idNew]);
	});

	it("Does not restore characters which another tab has deleted", async () => {
		const idA = await manager.pCreate();
		const idB = await manager.pCreate();
		const managerOther = new CharacterSheetManager({storage});
		await managerOther.pInit();
		await managerOther.pDelete(idA);

		manager.activeComponent.state.name = "B";
		await manager.pFlush();
		expect(Object.keys(storage.data.characters)).toEqual([idB]);
	});

	it("Does not write if nothing has changed", async () => {
		await manager.pCreate();
		await manager.pFlush();
		storage.data = {activeId: "restored", characters: {restored: {state: {name: "Restored"}}}};
		await manager.pFlush();
		expect(Object.keys(storage.data.characters)).toEqual(["restored"]);
	});

	it("Deletes the active character and activates another", async () => {
		const idA = await manager.pCreate();
		const idB = await manager.pCreate();
		await manager.pDelete(idB);
		expect(manager.activeId).toBe(idA);
		await manager.pDelete(idA);
		expect(manager.activeId).toBe(null);
		expect(storage.data.characters).toEqual({});
	});
});

describe("CharacterSheetComponent", () => {
	it("Removes modifiers and overrides of a deleted inventory item", () => {
		const comp = new CharacterSheetComponent();
		const id = comp.addCollectionItem("inventory", {ref: null, name: "Club", quantity: 1});
		comp.addCollectionItem("modifiers", {target: `weaponAttack:${id}`, mode: "bonus", value: 1, note: "", isActive: true});
		comp.state.proficiencyOverrides = {[`weapon:${id}`]: 1, "skill:stealth": 1};
		comp.removeCollectionItem("inventory", id);
		expect(comp.state.modifiers).toEqual([]);
		expect(comp.state.proficiencyOverrides).toEqual({"skill:stealth": 1});
	});

	it("Migrates spent hit dice of the first version", () => {
		const comp = new CharacterSheetComponent();
		comp.setStateFrom({state: {schemaVersion: 1, levels: [{id: "a", entity: {ref: {hash: "cleric_xphb"}}}], hitDiceSpent: 2}}, true);
		expect(comp.state.hitDiceSpent).toEqual({cleric_xphb: 2});
		expect(comp.state.schemaVersion).toBe(SCHEMA_VERSION);
	});
});
