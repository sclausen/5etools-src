import {getCharacter, getFeatByUid, getItem, pLoadTestData} from "./charactersheet-test-util.js";
import {CharacterSheetModifierSources} from "../../../js/charactersheet/charactersheet-modifiersources.js";
import {CharacterSheetUtil} from "../../../js/charactersheet/charactersheet-util.js";

beforeAll(async () => pLoadTestData());

const getGroups = (char, opts = {}) => CharacterSheetModifierSources
	.getGroups({state: char.comp.state, resolved: char.resolved, grants: char.getGrants(), spells: [], optionalfeatures: {}, ...opts})
	.mergeMap(({name, sources}) => ({[name]: sources}));
const getNames = sources => sources.map(it => it.name);

describe("Sources of modifiers", () => {
	it("Is empty without any choices", () => {
		expect(getGroups(getCharacter())).toEqual({});
	});

	it("Offers feats, including those chosen by hand", () => {
		const char = getCharacter({cls: "Fighter"});
		char.comp.addCollectionItem("feats", {ref: {name: "Mobile", source: "PHB"}});
		char.resolved.feats[char.comp.state.feats[0].id] = getFeatByUid("mobile|phb");
		expect(getGroups(char)["Feats"]).toEqual([{name: "Mobile", ref: {page: "feats.html", source: "PHB", hash: "mobile_phb", name: "Mobile"}}]);
	});

	it("Offers items, including custom ones", () => {
		const char = getCharacter({items: {a: {ent: getItem("Shield")}}});
		char.comp.state.inventory = char.comp.state.inventory.map(({id, entity}) => ({id, entity: {...entity, ref: CharacterSheetUtil.getRef({page: UrlUtil.PG_ITEMS, ent: getItem("Shield")})}}));
		char.comp.addCollectionItem("inventory", {ref: null, name: "Odd Charm", quantity: 1});
		expect(getGroups(char)["Items"]).toEqual([
			{name: "Odd Charm", ref: null},
			{name: "Shield", ref: {page: "items.html", source: "XPHB", hash: "shield_xphb", name: "Shield"}},
		]);
	});

	it("Offers each spell once", () => {
		const ref = {page: "spells.html", source: "XPHB", hash: "longstrider_xphb", name: "Longstrider"};
		const spells = [{ref, ent: {name: "Longstrider"}}, {ref, ent: {name: "Longstrider"}}];
		expect(getGroups(getCharacter(), {spells})["Spells"]).toEqual([{name: "Longstrider", ref}]);
	});

	it("Offers class features up to the current level", () => {
		const groups = getGroups(getCharacter({cls: "Monk", level: 2}));
		expect(getNames(groups["Monk"])).toEqual(["Martial Arts", "Unarmored Defense", "Monk's Focus", "Unarmored Movement", "Uncanny Metabolism"]);
		expect(groups["Monk"][1].ref).toEqual({page: "classfeature", source: "XPHB", hash: "unarmored%20defense_monk_xphb_1_xphb", name: "Unarmored Defense"});
	});

	it("Offers subclass features", () => {
		const char = getCharacter({cls: "Monk", level: 6});
		char.doChoose(it => it.type === "subclass", ["shadow|xphb"]);
		const sources = getGroups(char)["Warrior of Shadow"];
		expect(getNames(sources)).toEqual(expect.arrayContaining(["Shadow Arts", "Shadow Step"]));
		expect(sources.every(it => it.ref.page === "subclassfeature")).toBe(true);
	});

	it("Offers the species, background, and custom features", () => {
		const char = getCharacter({species: "Dwarf", background: "Acolyte", state: {customFeatures: [{id: "a", entity: {name: "Blessing", text: ""}}]}});
		expect(getNames(getGroups(char)["Origin"])).toEqual(["Dwarf", "Acolyte"]);
		expect(getGroups(char)["Custom Features"]).toEqual([{name: "Blessing", ref: null}]);
	});
});

describe("Reasons of modifiers", () => {
	it.each([
		[{note: ""}, ""],
		[{note: "From Bob"}, "From Bob"],
		[{note: "", source: {name: "Mobile"}}, "Mobile"],
		[{note: "From Bob", source: {name: "Longstrider"}}, "Longstrider, From Bob"],
	])("Displays %j as %p", (entity, expected) => {
		expect(CharacterSheetUtil.getModifierReason(entity)).toBe(expected);
	});
});
