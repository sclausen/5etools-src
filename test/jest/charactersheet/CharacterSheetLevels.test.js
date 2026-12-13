import "../../../js/parser.js";
import "../../../js/utils.js";
import {CharacterSheetLevels} from "../../../js/charactersheet/charactersheet-levels.js";

const getRef = name => ({page: "classes.html", source: "XPHB", hash: `${name.toLowerCase()}_xphb`, name});
const getState = names => ({levels: names.map((name, i) => ({id: `${i}`, entity: {ref: getRef(name)}}))});
const getNames = ({levels}) => levels.map(it => it.entity.ref.name);

describe("CharacterSheetLevels", () => {
	it("Collects classes in the order they were taken", () => {
		expect(CharacterSheetLevels.getClassMetas(getState(["Fighter", "Wizard", "Fighter"]))).toEqual([
			{hash: "fighter_xphb", ref: getRef("Fighter"), origin: "class", isPrimary: true, level: 2},
			{hash: "wizard_xphb", ref: getRef("Wizard"), origin: "class:wizard_xphb", isPrimary: false, level: 1},
		]);
		expect(CharacterSheetLevels.getClassMetas({levels: []})).toEqual([]);
	});

	it("Counts levels per class", () => {
		expect(CharacterSheetLevels.getLevelMetas(getState(["Fighter", "Wizard", "Fighter"])).map(it => [it.characterLevel, it.hash, it.classLevel, it.hp]))
			.toEqual([[1, "fighter_xphb", 1, null], [2, "wizard_xphb", 1, null], [3, "fighter_xphb", 2, null]]);
	});

	it("Adds and removes levels", () => {
		const state = getState(["Fighter"]);
		const added = CharacterSheetLevels.getAdded({state, ref: getRef("Wizard"), hp: 4});
		expect(getNames(added)).toEqual(["Fighter", "Wizard"]);
		expect(added.levels[1].entity.hp).toBe(4);
		expect(getNames(CharacterSheetLevels.getRemovedLast({state: added}))).toEqual(["Fighter"]);
		expect(getNames(CharacterSheetLevels.getRemovedLast({state}))).toEqual(["Fighter"]);
		expect(getNames(state)).toEqual(["Fighter"]);
	});

	it("Does not exceed level 20", () => {
		const state = getState([...new Array(20)].map(() => "Fighter"));
		expect(CharacterSheetLevels.getAdded({state, ref: getRef("Fighter")}).levels.length).toBe(20);
	});

	it("Replaces the first class on all of its levels", () => {
		const state = CharacterSheetLevels.getWithHp({state: getState(["Fighter", "Wizard", "Fighter"]), id: "2", hp: 9});
		const out = CharacterSheetLevels.getWithPrimary({state, ref: getRef("Cleric")});
		expect(getNames(out)).toEqual(["Cleric", "Wizard", "Cleric"]);
		expect(out.levels.map(it => it.entity.hp ?? null)).toEqual([null, null, null]);
		expect(getNames(CharacterSheetLevels.getWithPrimary({state: {levels: []}, ref: getRef("Cleric")}))).toEqual(["Cleric"]);
	});

	it("Merges with an existing class when replacing the first class", () => {
		const out = CharacterSheetLevels.getWithPrimary({state: getState(["Fighter", "Wizard"]), ref: getRef("Wizard")});
		expect(CharacterSheetLevels.getClassMetas(out)).toEqual([expect.objectContaining({hash: "wizard_xphb", origin: "class", level: 2})]);
	});

	it("Moves state of a further class which becomes the first class", () => {
		const state = {
			...getState(["Fighter", "Wizard"]),
			modifiers: [
				{id: "a", entity: {target: "spellDc:class:wizard_xphb"}},
				{id: "b", entity: {target: "spellDc:feat:species:x"}},
			],
			spellsPrepared: {"class:wizard_xphb:shatter|xphb": true, "species:a": true},
			freeCastsSpent: {"class:wizard_xphb:mending|xphb": 1},
		};
		const out = CharacterSheetLevels.getWithPrimary({state, ref: getRef("Wizard")});
		expect(out.modifiers.map(it => it.entity.target)).toEqual(["spellDc:class", "spellDc:feat:species:x"]);
		expect(out.spellsPrepared).toEqual({"class:shatter|xphb": true, "species:a": true});
		expect(out.freeCastsSpent).toEqual({"class:mending|xphb": 1});
	});

	it("Keeps rolls if the same class is chosen again", () => {
		const state = CharacterSheetLevels.getWithHp({state: getState(["Fighter", "Fighter"]), id: "1", hp: 9});
		expect(CharacterSheetLevels.getWithPrimary({state, ref: getRef("Fighter")}).levels[1].entity.hp).toBe(9);
	});

	it.each([[6, 4], [8, 5], [10, 6], [12, 7]])("Has an average for a d%i of %i", (faces, expected) => {
		expect(CharacterSheetLevels.getHpAverage(faces)).toBe(expected);
	});

	describe("Hit points by level", () => {
		const classes = {fighter_xphb: {hd: {faces: 10}}, wizard_xphb: {hd: {faces: 6}}};
		const getMetas = ({state, modCon = 0, ...rest}) => CharacterSheetLevels.getHpMetas({state, classes, modCon, ...rest})
			.map(({die, con, total}) => [die, con, total]);

		it("Adds Constitution to each level, using averages where nothing was rolled", () => {
			let state = getState(["Fighter", "Fighter", "Wizard"]);
			expect(getMetas({state, modCon: 2})).toEqual([[10, 2, 12], [6, 2, 8], [4, 2, 6]]);
			state = CharacterSheetLevels.getWithHp({state, id: "1", hp: 3});
			state = CharacterSheetLevels.getWithHp({state, id: "2", hp: 99});
			expect(getMetas({state, modCon: 2})).toEqual([[10, 2, 12], [3, 2, 5], [6, 2, 8]]);
		});

		it("Gains at least one hit point per level", () => {
			const state = CharacterSheetLevels.getWithHp({state: getState(["Wizard", "Wizard"]), id: "1", hp: 2});
			expect(getMetas({state, modCon: -3})).toEqual([[6, -3, 3], [2, -1, 1]]);
		});

		it("Skips classes which are missing", () => {
			expect(getMetas({state: getState(["Fighter", "Wizard"]), classes: {wizard_xphb: classes.wizard_xphb}})).toEqual([[0, 0, 0], [4, 0, 4]]);
		});
	});

	it("Notes unmet multiclassing prerequisites", () => {
		const abilities = ["str", "dex", "con", "int", "wis", "cha"].mergeMap(ab => ({[ab]: {score: {total: 12}}}));
		abilities.dex.score.total = 13;
		const fighter = {name: "Fighter", primaryAbility: [{str: true}, {dex: true}]};
		const paladin = {name: "Paladin", primaryAbility: [{str: true, cha: true}]};
		expect(CharacterSheetLevels.getMulticlassNotes({ents: [fighter, paladin], abilities})).toEqual(["Paladin requires Strength 13 and Charisma 13."]);
		expect(CharacterSheetLevels.getMulticlassNotes({ents: [fighter, {name: "Odd"}], abilities})).toEqual([]);
	});
});
