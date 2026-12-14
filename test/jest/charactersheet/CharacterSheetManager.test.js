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
		[{}],
		[{state: {}, meta: {}}],
		[{schemaVersion: SCHEMA_VERSION, character: {}}],
		[{schemaVersion: SCHEMA_VERSION, character: {state: {name: "A", levels: "x"}}}],
		[{schemaVersion: SCHEMA_VERSION, character: {state: {name: "A", levels: [], inventory: [{}]}}}],
	])("Rejects invalid import %#", async json => {
		await manager.pCreate();
		const before = manager.getCharacterMetas();
		await expect(manager.pImport(json)).rejects.toThrow("Not a valid character sheet file!");
		expect(manager.getCharacterMetas()).toEqual(before);
	});

	it.each([
		["a feat without reference", {feats: [{id: "a", entity: {}}]}],
		["a reference to another page", {levels: [{id: "a", entity: {ref: {page: "evil.html", source: "XPHB", hash: "a", name: "A"}}}]}],
		["choices which are not lists", {choices: {"a": "skill"}}],
		["unknown conditions", {conditions: ["<img src=x>"]}],
		["conditions which are not text", {conditions: [1]}],
		["details which are not text", {details: {portraitUrl: 1}}],
		["markup in a resource", {resources: [{id: "a", entity: {name: "A", max: "<img src=x>", spent: 0, recharge: "none"}}]}],
		["markup in a modifier", {modifiers: [{id: "a", entity: {target: "ac", mode: "set", value: "<img src=x>", note: "", isActive: true}}]}],
		["a modifier source on an unknown page", {modifiers: [{id: "a", entity: {target: "ac", mode: "set", value: 1, note: "", isActive: true, source: {name: "A", ref: {page: "javascript:alert(1)", source: "XPHB", hash: "a", name: "A"}}}}]}],
		["a modifier source without a name", {modifiers: [{id: "a", entity: {target: "ac", mode: "set", value: 1, note: "", isActive: true, source: {ref: null}}}]}],
		["ability scores which are not numbers", {abilityScores: {str: "x"}}],
		["a hit point roll which is not a number", {levels: [{id: "a", entity: {ref: {page: "classes.html", source: "XPHB", hash: "a", name: "A"}, hp: "x"}}]}],
		...[0, 2.5].map(hp => [`a hit point roll of ${hp}`, {levels: [{id: "a", entity: {ref: {page: "classes.html", source: "XPHB", hash: "a", name: "A"}, hp}}]}]),
		["more than 20 levels", {levels: [...new Array(21)].map((_, i) => ({id: `${i}`, entity: {ref: {page: "classes.html", source: "XPHB", hash: "a", name: "A"}}}))}],
		["spent class resources which are not numbers", {classResourcesSpent: {a: "x"}}],
		["markup in starting equipment coins", {startingEquipmentAdded: {class: {coins: {gp: "<img src=x>"}, options: {}, choices: {}}}}],
		["disabled effects which are not flags", {effectsDisabled: {a: "x"}}],
		["spent hit dice which are not numbers", {hitDiceSpent: {cleric_xphb: "x"}}],
		["an unknown dice mode", {diceMode: "loaded"}],
		["an invalid item quantity", {inventory: [{id: "a", entity: {ref: null, name: "A", quantity: "x"}}]}],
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
		[undefined],
		[null],
		[{name: "Odd Charm", ref: null}],
		[{name: "Mobile", ref: {page: "feats.html", source: "PHB", hash: "mobile_phb", name: "Mobile"}}],
		[{name: "Unarmored Movement", ref: {page: "classfeature", source: "XPHB", hash: "unarmored%20movement_monk_xphb_2_xphb", name: "Unarmored Movement"}}],
	])("Imports modifiers with source %j", async source => {
		await manager.pImport({schemaVersion: SCHEMA_VERSION, character: {state: {name: "A", levels: [], modifiers: [{id: "a", entity: {target: "speed", mode: "bonus", value: 10, note: "", isActive: true, source}}]}}});
		expect(manager.activeComponent.state.modifiers[0].entity.source).toEqual(source);
	});

	it("Fills in state missing from an import", async () => {
		await manager.pImport({schemaVersion: SCHEMA_VERSION, character: {state: {name: "A", levels: []}}});
		expect(manager.activeComponent.state.acFormula).toBe("standard");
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

	it("Updates a single collection item", () => {
		const comp = new CharacterSheetComponent();
		const id = comp.addCollectionItem("inventory", {ref: null, name: "Club", quantity: 1});
		comp.updateCollectionItem("inventory", id, {quantity: 3});
		expect(comp.state.inventory).toEqual([{id, entity: {ref: null, name: "Club", quantity: 3}}]);
	});

	it("Uses digital dice for characters saved without a dice mode", () => {
		const comp = new CharacterSheetComponent();
		comp.setStateFrom({state: {name: "A"}}, true);
		expect(comp.state.diceMode).toBe("digital");
	});

	it.each([
		[2, {cleric_xphb: 2}],
		[0, {}],
		[{wizard_xphb: 1}, {wizard_xphb: 1}],
	])("Migrates spent hit dice %j", (hitDiceSpent, expected) => {
		const comp = new CharacterSheetComponent();
		comp.setStateFrom({state: {schemaVersion: 1, levels: [{id: "a", entity: {ref: {hash: "cleric_xphb"}}}], hitDiceSpent}}, true);
		expect(comp.state.hitDiceSpent).toEqual(expected);
		expect(comp.state.schemaVersion).toBe(SCHEMA_VERSION);
	});

	it("Assigns a partial state", () => {
		const comp = new CharacterSheetComponent();
		comp.state.name = "A";
		comp.assign({hpTemp: 5, hpCurrent: 3});
		expect(comp.state.hpTemp).toBe(5);
		expect(comp.state.hpCurrent).toBe(3);
		expect(comp.state.name).toBe("A");
	});

	it("Sets and clears choices", () => {
		const comp = new CharacterSheetComponent();
		comp.setChoice("a", ["x"]);
		expect(comp.state.choices).toEqual({a: ["x"]});
		comp.setChoice("a", []);
		expect(comp.state.choices).toEqual({});
	});
});
